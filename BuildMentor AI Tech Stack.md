# BuildMentor AI: Tech Stack

Version 0.1 (draft) · Companion to the TRD. Versions are not pinned here; pin exact versions in the repository lockfiles.

## 1. Selection Criteria

1. **Fit for AI workloads:** strong LLM SDKs, async streaming, structured output.
2. **Team speed:** mainstream tools with good documentation, so a small student or startup team can move fast.
3. **Safety and correctness:** strong typing and schema validation across the stack.
4. **Cost:** open-source or generous free tiers for the MVP.
5. **Exit path:** avoid lock-in that blocks scaling later.

## 2. Stack at a Glance

| Layer | Choice | Why | Alternatives |
| --- | --- | --- | --- |
| Frontend framework | Next.js (React, TypeScript) | Fast routing, server rendering for landing pages, large ecosystem | Vite + React SPA, Remix |
| Styling and UI | Tailwind CSS + shadcn/ui (Radix) | Accessible primitives, consistent design tokens, quick to build | Chakra UI, Material UI |
| Client data and state | TanStack Query, Zustand | Server-state caching plus light local state | Redux Toolkit, SWR |
| Forms and validation | React Hook Form + Zod | Typed forms and schemas | Formik + Yup |
| 3D viewer | three.js with React Three Fiber and drei | Declarative 3D in React, glTF support | Babylon.js |
| Diagrams | React Flow (architecture), Mermaid (static) | Interactive node diagrams for system design | D3, Excalidraw embed |
| Code display | Shiki (static), Monaco (editable) | Accurate highlighting; Monaco for editing snippets | Prism, CodeMirror |
| Backend framework | Python with FastAPI and Pydantic v2 | Async streaming, schemas shared with LLM tool definitions, best AI ecosystem | Node with NestJS or Fastify |
| Background jobs | Celery with Redis broker | Mature retries and scheduling | Arq, Dramatiq, RQ |
| LLM | Claude API through the official SDK | Strong structured output and tool use, streaming, long context | Other hosted LLM providers |
| Embeddings | Hosted embedding model (for example Voyage AI) | Good retrieval quality without running models | Open-source sentence-transformers |
| Primary database | PostgreSQL with pgvector | One store for relational data and vectors | MongoDB plus a separate vector DB |
| Cache, queue, limits | Redis | Fast caching, queue broker and rate limiting | Valkey, Memcached |
| Object storage | S3-compatible (AWS S3, Cloudflare R2; MinIO locally) | Firmware artifacts, scaffolds, PDFs, 3D assets | Google Cloud Storage |
| Firmware build | arduino-cli, PlatformIO (optional) | Scriptable compile for Arduino and ESP32 targets | Vendor SDKs per board |
| Build sandbox | Docker with restricted runtime (gVisor or Firecracker for stronger isolation) | Run untrusted generated code safely | Cloud sandbox services |
| In-browser simulation (phase 2) | avr8js for Arduino-class boards | Open-source AVR simulator that runs in the browser | Hosted simulators |
| Authentication | Auth.js with Google and email sign-in | Fast to integrate; students already have Google accounts | Clerk, Supabase Auth |
| PDF export | Playwright print-to-PDF or WeasyPrint | Consistent report output | ReportLab |
| Hosting (MVP) | Vercel for web, a container host (Render, Railway or AWS ECS) for API and workers | Low ops effort | Kubernetes later |
| Observability | OpenTelemetry, Sentry, Grafana; Langfuse for LLM tracing | Traces, errors, and per-call token and latency metrics | Datadog |
| Product analytics | PostHog | Funnels and feature flags with a free tier | Mixpanel |
| CI/CD | GitHub Actions | Tests, evaluation suite, deploy | GitLab CI |

## 3. Frontend Details

- **Language and tooling:** TypeScript in strict mode, ESLint, Prettier, Vitest for unit tests, Playwright for end-to-end tests.
- **3D assets:** low-poly glTF models, compressed with Draco or Meshopt; stored in object storage and served through a CDN.
- **Streaming:** the client reads server-sent events for generation progress and agent replies.
- **Design tokens:** colours, spacing and type scale defined once in Tailwind config; see the UI/UX document.
- **Accessibility:** Radix primitives, keyboard navigation for the 3D inspector, reduced-motion support.

## 4. Backend Details

- **Python 3.12**, FastAPI with Uvicorn behind Gunicorn in production.
- **Pydantic models** define API contracts, circuit specs and LLM tool schemas in one place.
- **SQLAlchemy 2 with Alembic** for the database layer and migrations.
- **LLM access** is wrapped in one internal client that handles retries, timeouts, structured output, prompt caching and cost logging.
- **Model tiers:** a stronger model for planning, circuit synthesis and the agent; a faster, cheaper model for classification, titles and quick checks. Model names live in configuration, not code.
- **Quality tooling:** ruff, mypy, pytest.

## 5. Data and Infrastructure

- **PostgreSQL 16** with the pgvector extension. Managed service in production (for example AWS RDS or a managed Postgres provider).
- **Redis** for the Celery broker, caching and rate limits.
- **Object storage buckets:** `assets` (3D models, public via CDN), `artifacts` (firmware binaries, scaffolds, reports; private with signed URLs).
- **Containers:** one image for API, one for workers, one for the compile sandbox. Compose file for local development.
- **Infrastructure as code:** Terraform once the MVP stabilises.

## 6. Security Tooling

- Dependency scanning (Dependabot or similar) and container image scanning in CI.
- Secrets in a managed secret store; no keys in the client bundle.
- Content Security Policy and strict CORS for the web client.
- Compile sandbox: no network, read-only filesystem, CPU, memory and time limits, non-root user.

## 7. Recommended MVP Subset

To ship quickly, start with the smallest set that proves the idea:

1. Next.js + Tailwind + shadcn/ui on Vercel.
2. FastAPI + Celery + Redis on a single container host.
3. Managed PostgreSQL with pgvector.
4. Claude API with structured output and streaming.
5. React Three Fiber viewer with 10 to 15 catalog parts first.
6. arduino-cli compile worker in a locked-down container.
7. Sentry and PostHog for visibility.

Defer: Kubernetes, in-browser simulation, Terraform, multi-region.

## 8. Cost Notes

- The largest variable cost is model usage. Control it with model tiering, prompt caching, cached outputs for popular reference projects and per-user quotas.
- Compile workers are short-lived; scale to zero when idle.
- 3D assets and exports are small; a CDN keeps bandwidth low.

## 9. Decision Log

| Decision | Status | Note |
| --- | --- | --- |
| Python backend over Node | Chosen | Best AI libraries; schemas reused for tool definitions |
| Postgres with pgvector over a separate vector DB | Chosen | One system to run; sufficient for expected scale |
| Celery over Arq | Chosen | Maturity and retry features; revisit if async-only code is preferred |
| Hosted embeddings over self-hosted | Chosen | Less ops; revisit if cost grows |
| Browser simulation for ESP32 | Deferred | Limited open-source options; compile-check and validation in MVP |
