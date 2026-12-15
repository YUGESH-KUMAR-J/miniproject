# BuildMentor AI: Database Design

Version 0.1 (draft) · PostgreSQL 16 with the pgvector extension. SQL is illustrative and ready to adapt into Alembic migrations.

## 1. Design Principles

- **Relational core, JSONB where shape varies.** Users, projects, steps and progress are relational. Plans, circuit specs and explanation packs are JSONB because their structure evolves.
- **Versioned plans.** A project has many plan versions; a failed generation never overwrites a good plan.
- **Catalog is the source of truth** for parts, pins and electrical limits.
- **Ownership everywhere.** Every user-facing row traces back to a `user_id` for authorisation and deletion.
- **Soft delete for projects, hard delete on account deletion.**
- **UUID primary keys** and `timestamptz` timestamps.

## 2. Entity Overview

```
users 1---* projects 1---* project_plans 1---* circuits
                  |                |---* bom_items *---1 components (catalog)
                  |                |---* firmware_builds
                  |                |---* build_steps 1---* step_progress
                  |                |---* whatif_scenarios
                  |                +---1 explain_packs 1---* viva_attempts
                  |---* agent_threads 1---* agent_messages
                  +---* generation_jobs

kb_chunks (knowledge base, vectors)    feedback    usage_events
```

## 3. Tables at a Glance

| Table | Purpose |
| --- | --- |
| users | Accounts and profile (skill level, role) |
| projects | One row per learner project; track, board, idea text |
| project\_plans | Versioned plan JSON for a project |
| components | Component catalog: specs, pins, electrical limits, 3D model reference |
| bom\_items | Bill of materials lines for a plan |
| circuits | Circuit spec and validation report for a plan |
| firmware\_builds | Generated source, explanations, compile result |
| build\_steps | Ordered guided steps with checkpoints |
| step\_progress | Per-project completion state for each step |
| whatif\_scenarios | What-if cases with outcome and fix |
| explain\_packs | Walkthrough script, concepts, viva Q&A, limitations, future scope |
| viva\_attempts | Learner answers and scores in viva practice |
| agent\_threads | One thread per project (optionally per step) |
| agent\_messages | Messages with token usage |
| kb\_chunks | Knowledge base passages with embeddings |
| generation\_jobs | Background job status for generation, compile, export |
| feedback | Ratings and reports on any generated output |
| usage\_events | Token and cost accounting for quotas |

## 4. Core DDL

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE track_t AS ENUM ('hardware', 'software');
CREATE TYPE skill_t AS ENUM ('beginner', 'intermediate', 'advanced');
CREATE TYPE severity_t AS ENUM ('error', 'warning', 'info');
CREATE TYPE job_status_t AS ENUM ('queued', 'running', 'succeeded', 'failed');
CREATE TYPE progress_t AS ENUM ('todo', 'in_progress', 'done', 'skipped');

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         text NOT NULL UNIQUE,
  name          text,
  role          text NOT NULL DEFAULT 'learner',      -- learner, instructor, admin
  skill_level   skill_t NOT NULL DEFAULT 'beginner',
  locale        text NOT NULL DEFAULT 'en',
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);

CREATE TABLE projects (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title           text NOT NULL,
  idea_text       text NOT NULL,
  track           track_t NOT NULL,
  board           text,                                 -- hardware only, e.g. arduino_uno
  constraints     jsonb NOT NULL DEFAULT '{}',          -- budget, deadline, parts on hand
  clarifications  jsonb NOT NULL DEFAULT '[]',          -- questions and answers
  current_plan_id uuid,
  status          text NOT NULL DEFAULT 'draft',        -- draft, generating, ready, failed
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);
CREATE INDEX projects_user_idx ON projects (user_id, updated_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE project_plans (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version     int  NOT NULL,
  plan        jsonb NOT NULL,                           -- BOM and power budget, or stack and system design
  model       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, version)
);
ALTER TABLE projects
  ADD CONSTRAINT projects_current_plan_fk
  FOREIGN KEY (current_plan_id) REFERENCES project_plans(id);

CREATE TABLE components (
  id              text PRIMARY KEY,                     -- e.g. sensor.dht11, board.arduino_uno
  category        text NOT NULL,                        -- board, sensor, actuator, passive, display, driver
  name            text NOT NULL,
  specs           jsonb NOT NULL DEFAULT '{}',
  pins            jsonb NOT NULL,                       -- pin names, functions, direction, anchors
  electrical      jsonb NOT NULL,                       -- voltage range, logic level, max current, I2C address
  model_url       text,                                 -- glTF in object storage
  datasheet_url   text,
  approx_cost_inr numeric(10,2),
  substitutes     text[] NOT NULL DEFAULT '{}',
  active          boolean NOT NULL DEFAULT true
);

CREATE TABLE bom_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id       uuid NOT NULL REFERENCES project_plans(id) ON DELETE CASCADE,
  component_id  text NOT NULL REFERENCES components(id),
  qty           int  NOT NULL CHECK (qty > 0),
  role          text,                                 -- what it does in this project
  notes         text
);

CREATE TABLE circuits (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id     uuid NOT NULL REFERENCES project_plans(id) ON DELETE CASCADE,
  spec        jsonb NOT NULL,                           -- CircuitSpec
  validation  jsonb NOT NULL DEFAULT '[]',              -- list of issues with severity
  has_errors  boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE firmware_builds (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id         uuid NOT NULL REFERENCES project_plans(id) ON DELETE CASCADE,
  board_fqbn      text NOT NULL,
  source          text NOT NULL,
  explanations    jsonb NOT NULL DEFAULT '[]',          -- line ranges with explanations
  compile_status  job_status_t NOT NULL DEFAULT 'queued',
  compile_log     text,
  artifact_key    text,                                 -- object storage key
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE build_steps (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id     uuid NOT NULL REFERENCES project_plans(id) ON DELETE CASCADE,
  ordinal     int  NOT NULL,
  kind        text NOT NULL,                            -- assemble, wire, upload, test, setup, code, deploy
  title       text NOT NULL,
  body_md     text NOT NULL,
  checkpoint  jsonb,                                    -- expected result, how to verify
  UNIQUE (plan_id, ordinal)
);

CREATE TABLE step_progress (
  project_id    uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  step_id       uuid NOT NULL REFERENCES build_steps(id) ON DELETE CASCADE,
  status        progress_t NOT NULL DEFAULT 'todo',
  notes         text,
  completed_at  timestamptz,
  PRIMARY KEY (project_id, step_id)
);

CREATE TABLE whatif_scenarios (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id   uuid NOT NULL REFERENCES project_plans(id) ON DELETE CASCADE,
  title     text NOT NULL,                              -- e.g. Soil sensor reads 0
  trigger   jsonb NOT NULL,                             -- part, pin and fault type
  outcome   text NOT NULL,
  fix       text NOT NULL
);

CREATE TABLE explain_packs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id         uuid NOT NULL UNIQUE REFERENCES project_plans(id) ON DELETE CASCADE,
  script_md       text NOT NULL,
  concepts        jsonb NOT NULL DEFAULT '[]',
  justifications  jsonb NOT NULL DEFAULT '[]',
  viva_qa         jsonb NOT NULL DEFAULT '[]',          -- question, model answer, difficulty
  limitations     text,
  future_scope    text
);

CREATE TABLE viva_attempts (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pack_id    uuid NOT NULL REFERENCES explain_packs(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  q_index    int  NOT NULL,
  answer     text NOT NULL,
  score      smallint CHECK (score BETWEEN 0 AND 5),
  feedback   text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE agent_threads (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id  uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  step_id     uuid REFERENCES build_steps(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE agent_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id   uuid NOT NULL REFERENCES agent_threads(id) ON DELETE CASCADE,
  role        text NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
  content     jsonb NOT NULL,
  step_id     uuid REFERENCES build_steps(id) ON DELETE SET NULL,
  tokens_in   int,
  tokens_out  int,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_messages_thread_idx ON agent_messages (thread_id, created_at);

CREATE TABLE kb_chunks (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source     text NOT NULL,                             -- component guide, datasheet note, error library, docs
  title      text NOT NULL,
  content    text NOT NULL,
  metadata   jsonb NOT NULL DEFAULT '{}',               -- component ids, board, topic tags
  embedding  vector(1024) NOT NULL                      -- dimension must match the embedding model
);
CREATE INDEX kb_chunks_embedding_idx ON kb_chunks USING hnsw (embedding vector_cosine_ops);
CREATE INDEX kb_chunks_meta_idx ON kb_chunks USING gin (metadata);

CREATE TABLE generation_jobs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id   uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind         text NOT NULL,                           -- generate, compile, export, explain
  status       job_status_t NOT NULL DEFAULT 'queued',
  error        text,
  started_at   timestamptz,
  finished_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE feedback (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type  text NOT NULL,                           -- plan, circuit, firmware, agent_message, step
  target_id    uuid NOT NULL,
  rating       smallint CHECK (rating IN (-1, 1)),
  reason       text,                                    -- wrong, unsafe, unclear, other
  comment      text,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE usage_events (
  id           bigserial PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         text NOT NULL,                           -- generation, agent, embedding
  model        text,
  tokens_in    int,
  tokens_out   int,
  cost_micros  bigint,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX usage_user_day_idx ON usage_events (user_id, created_at);
```

## 5. JSONB Document Shapes

| Column | Shape (summary) |
| --- | --- |
| project\_plans.plan (hardware) | title, summary, bom lines with component ids and roles, power budget (supply, per-part current, total), safety notes |
| project\_plans.plan (software) | stack choices with reason and alternative, architecture (modules, data flow), API list, entity list, phase plan, prompts per phase |
| circuits.spec | schema\_version, board, parts (id, catalog\_id), nets (id, label, pins, signal, nominal\_v) |
| circuits.validation | array of issues: rule, severity, pins, message, fix |
| components.pins | array of pins: name, function, direction, logic level, 3D anchor position |
| components.electrical | supply voltage range, logic level, max pin current, typical current, I2C address if any |
| explain\_packs.viva\_qa | array of question, model answer, difficulty, topic |

The application validates JSONB documents against Pydantic schemas on write; the database stores them as given.

## 6. Common Queries

```sql
-- Retrieve the top knowledge base passages for a question, scoped to parts in the project
SELECT id, title, content
FROM kb_chunks
WHERE metadata->'components' ?| $2::text[]
ORDER BY embedding <=> $1
LIMIT 6;

-- Progress for a project
SELECT s.ordinal, s.title, COALESCE(p.status, 'todo') AS status
FROM build_steps s
LEFT JOIN step_progress p ON p.step_id = s.id AND p.project_id = $1
WHERE s.plan_id = (SELECT current_plan_id FROM projects WHERE id = $1)
ORDER BY s.ordinal;

-- Daily usage for quota checks
SELECT COALESCE(SUM(tokens_in + tokens_out), 0)
FROM usage_events
WHERE user_id = $1 AND created_at >= date_trunc('day', now());
```

## 7. Redis Keys

| Key pattern | Purpose | TTL |
| --- | --- | --- |
| job:{id}:events | Stream of progress events for a job | 1 hour |
| rl:{user\_id}:{action}:{window} | Rate limit counters | Window length |
| catalog:v{n} | Cached catalog snapshot | Until catalog version changes |
| plan\_cache:{idea\_hash} | Cached plan for reference ideas | 7 days |

## 8. Object Storage Layout

| Prefix | Contents | Access |
| --- | --- | --- |
| assets/models/ | glTF part models | Public through CDN |
| artifacts/{user\_id}/{project\_id}/firmware/ | Compiled binaries | Private, signed URLs |
| artifacts/{user\_id}/{project\_id}/scaffold/ | Scaffold zips | Private, signed URLs |
| artifacts/{user\_id}/{project\_id}/reports/ | PDF reports | Private, signed URLs |

## 9. Security and Privacy

- Every query for user data filters by `user_id` through the project; consider Postgres row-level security as a second layer.
- Encrypt at rest (managed database and storage encryption) and in transit.
- Account deletion cascades to projects, plans, messages and artifacts; a cleanup job removes object storage files.
- Agent messages and uploaded text are treated as personal data; they are not used for model training.
- Soft-deleted projects are purged after 30 days.

## 10. Performance and Maintenance

- Index foreign keys used in joins; the indexes above cover the main access paths.
- Use `hnsw` for vector search; rebuild the index if the embedding model or dimension changes.
- Partition `usage_events` by month once volume grows.
- Alembic migrations are mandatory for every schema change; destructive changes use a two-step expand and contract release.
- Nightly backups with periodic restore tests.

## 11. Seed Data

- Component catalog: 10 to 15 parts for the first hardware prototype, growing to about 40 for the MVP.
- Knowledge base: component guides, common error patterns (for example an I2C device not found, a servo jitter, a sensor reading zero) and stack documentation excerpts.
- Three reference projects (plant watering, obstacle-avoiding buzzer, simple food ordering app) for tests and cached plans.
