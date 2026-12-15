# BuildMentor AI: Technical Requirements Document (TRD)

Version 0.1 (draft) · Companion to the PRD. Stack, backend code and schema details are in their own documents.

## 1. Purpose and Scope

This document defines how BuildMentor AI is built: architecture, components, data flow, interfaces and non-functional design. It covers the hardware and software tracks, the AI agent, the 3D viewer and the supporting infrastructure.

## 2. Design Principles

1. **Deterministic where it matters.** Pinouts and electrical limits come from a curated component database and a rules engine. The language model proposes; the validator decides.
2. **Structured outputs.** Plans, circuits and bills of materials are produced as JSON that conforms to schemas, never as free prose.
3. **Stream everything.** Long generations stream to the UI so users see progress immediately.
4. **Context-aware agent.** The agent always knows the project, the current step and the circuit.
5. **Safe by default.** Low-voltage scope, sandboxed code execution, no network access for compile jobs.

## 3. System Architecture

```
Browser (Next.js app + 3D viewer)
        |  HTTPS, SSE streaming
        v
API service (FastAPI)
   |-- Generation service (LLM pipelines)
   |-- Validation engine (rules)
   |-- Agent service (tools + retrieval)
   |-- Component catalog service
   |
   |-- PostgreSQL (+ pgvector)
   |-- Redis (cache, queue, rate limits)
   |-- Object storage (artifacts, exports)
   |-- LLM API
   |
   +--> Job queue --> Workers: firmware compile, scaffold build, PDF export
```

| Component | Responsibility |
| --- | --- |
| Web client | Idea intake, plan views, 3D circuit viewer, build stepper, agent chat |
| API service | Authentication, project CRUD, orchestration, streaming endpoints |
| Generation service | Runs the hardware and software generation pipelines against the LLM |
| Validation engine | Applies electrical and wiring rules to a circuit; returns issues with fixes |
| Agent service | Doubt answering with project context, retrieval and tools |
| Component catalog | Source of truth for parts: pins, ratings, 3D model references |
| Workers | Sandboxed firmware compile, scaffold zip, PDF report |
| Data stores | Postgres for state and vectors, Redis for queue and cache, object storage for files |

## 4. Hardware Generation Pipeline

1. **Intake:** capture the idea, board preference, budget and skill level.
2. **Clarify:** the model asks at most 3 questions if essential information is missing.
3. **Plan:** the model selects parts only by catalog ID and returns a structured BOM and power budget.
4. **Circuit synthesis:** the model proposes nets using catalog pin names, returned as a circuit spec (section 5).
5. **Validate:** the rules engine checks the circuit and returns issues.
6. **Repair loop:** issues are fed back to the model; up to 3 attempts. If it still fails, the project is flagged and a simplified template is offered.
7. **Firmware:** the model generates code from the circuit spec using an allowlist of libraries.
8. **Compile check:** a sandboxed worker compiles the code for the target board; errors go through a repair loop.
9. **Guide and what-ifs:** build steps with checkpoints, what-if scenarios and an Explain pack are generated.
10. **Persist:** everything is stored as a versioned plan.

## 5. Circuit Data Model

The circuit spec is the contract between generation, validation, the 3D viewer and the agent.

```json
{
  "schema_version": 1,
  "board": "arduino_uno",
  "parts": [
    {"id": "uno", "catalog_id": "board.arduino_uno"},
    {"id": "led1", "catalog_id": "led.5mm_red"},
    {"id": "r1", "catalog_id": "resistor.220r"}
  ],
  "nets": [
    {"id": "n1", "label": "D13 to R1", "pins": ["uno.D13", "r1.1"], "signal": "digital", "nominal_v": 5.0},
    {"id": "n2", "label": "R1 to LED", "pins": ["r1.2", "led1.anode"], "signal": "digital", "nominal_v": 2.0},
    {"id": "n3", "label": "Ground", "pins": ["led1.cathode", "uno.GND"], "signal": "ground", "nominal_v": 0}
  ]
}
```

Pin references use `part_id.pin_name` and must exist in the catalog entry for that part. Voltages and currents are computed by the validator, not trusted from the model.

## 6. Validation Rules

Thresholds come from each part's catalog record (datasheet values), not from hard-coded constants.

| ID | Rule | Example outcome |
| --- | --- | --- |
| R1 | Input voltage must not exceed the pin's rated maximum | Warn if a 5 V sensor output goes to an ESP32 GPIO (3.3 V logic) |
| R2 | LEDs and similar loads need a current-limiting resistor; compute a suitable value | Suggest a resistor value for the supply and LED forward voltage |
| R3 | Pin current must stay within the board's recommended limit | Warn if a pin drives a relay coil or motor directly |
| R4 | Logic levels must be compatible between connected devices | Suggest a level shifter or divider |
| R5 | All parts share a common ground | Error if a sensor has no ground connection |
| R6 | Power budget: total load current must fit the supply and regulator | Warn if servos are powered from the board's 5 V pin |
| R7 | Inductive loads need a driver and a flyback path | Suggest a transistor or driver module and a diode |
| R8 | I2C devices need unique addresses and pull-ups | Flag duplicate addresses |
| R9 | Pin function conflicts (boot or strapping pins, reserved pins) | Warn if a strapping pin is used on ESP32 |
| R10 | Project voltage must be within the v1 low-voltage limit | Reject mains-level designs |

Each issue carries a severity (error, warning, info), the affected pins, a plain-language explanation and a suggested fix.

## 7. Firmware Pipeline

- Code is generated from the circuit spec so pin numbers in firmware always match the wiring.
- Only libraries from an allowlist may be included.
- A worker compiles the code in an isolated container with arduino-cli or PlatformIO. The container has no network access, strict CPU, memory and time limits, and a read-only base image.
- The compile result (success or log) is stored. On failure the log is fed to the repair loop.
- Explanations are stored as structured blocks (line range plus plain-language text) so the UI can show line-by-line help.
- Uploading to a real board is done by the learner on their own machine in the MVP.

## 8. 3D Visualisation

- The viewer renders directly from the circuit spec using React Three Fiber.
- Each catalog part has a low-poly glTF model with named pin anchors.
- A layout step places parts on a virtual breadboard and routes wires as tubes between pin anchors.
- Wires and pins show voltage labels; colour coding is supplemental to text labels.
- Selecting a part or pin opens an inspector: role, voltage, current, datasheet notes.
- Budget: under 150k triangles per scene; quality toggle and a 2D fallback for low-end devices.

## 9. Software Generation Pipeline

1. **Intake and clarify:** users, scale, platform, deadline, team skills.
2. **Requirements extraction:** features, entities and constraints as structured data.
3. **Stack recommendation:** rules plus model reasoning over a curated stack knowledge base; each choice includes a reason and an alternative.
4. **System design:** architecture (modules and data flow), API list and database schema as structured output.
5. **Phase plan:** setup, data layer, API, frontend, testing, deployment, each with checkpoints.
6. **Personalised prompts:** prompts per phase that include the learner's own entities and stack.
7. **Scaffold:** templated project skeleton parameterised by the plan, built by a worker and offered as a zip.

## 10. AI Agent Design

**Context assembly:** project summary, current step, relevant circuit or design excerpt, recent messages and retrieved knowledge.

**Retrieval:** pgvector search over a knowledge base of component guides, datasheet notes, common error patterns and stack documentation.

**Tools available to the agent:**

| Tool | Purpose |
| --- | --- |
| get\_circuit | Read the current circuit spec and validation report |
| get\_step | Read the current build step and its checkpoint |
| run\_validator | Check a proposed change to the circuit |
| simulate\_whatif | Evaluate a named failure scenario against the circuit |
| search\_kb | Retrieve knowledge base passages |
| explain\_code | Explain a range of the firmware or scaffold code |

**Guardrails:** refuse mains-voltage guidance, state uncertainty plainly, prefer asking the learner to measure with a multimeter before assuming a fault, never claim a circuit is safe unless the validator agrees.

**Delivery:** server-sent events stream tokens and tool status to the UI. One thread per project, with step references attached to messages.

## 11. API Surface (summary)

| Method and path | Purpose |
| --- | --- |
| POST /projects | Create a project from an idea |
| POST /projects/{id}/clarify | Submit clarification answers |
| POST /projects/{id}/generate | Start generation (streams progress) |
| GET /projects/{id}/plan | Get the current plan version |
| GET /projects/{id}/circuit | Get circuit spec and validation report |
| POST /projects/{id}/firmware/compile | Compile current firmware |
| GET /projects/{id}/steps | List build steps and progress |
| PATCH /projects/{id}/steps/{step\_id} | Update step progress |
| POST /projects/{id}/agent/messages | Ask the agent (streams response) |
| POST /projects/{id}/explain | Generate or fetch the Explain pack |
| POST /projects/{id}/export | Create a PDF report job |
| POST /feedback | Submit feedback on an output |

## 12. Non-Functional Design

| Area | Design |
| --- | --- |
| Performance | Stream from first token; cache catalog and repeated retrievals in Redis; compile jobs run on a separate worker pool |
| Scalability | Stateless API behind a load balancer; horizontal worker scaling by queue depth |
| Reliability | Idempotent generation jobs with retries; versioned plans so a failed generation never overwrites a good one |
| Security | OAuth sign-in, short-lived tokens, per-user authorisation on every project route, rate limits, input sanitisation, sandboxed execution |
| Privacy | Projects private by default; delete-account removes projects and messages; no training on user data |
| Observability | Structured logs, traces, error tracking, and LLM call tracing with token and latency metrics |
| Cost control | Model tiering, prompt caching, per-user quotas, cached results for repeated reference projects |

## 13. Testing Strategy

- **Unit tests:** every validation rule with golden circuits (known good and known bad).
- **Contract tests:** JSON schemas for plans, circuits and agent events.
- **LLM evaluation suite:** about 30 reference project ideas scored on pin accuracy, validator pass rate, compile success and explanation quality; run on every prompt or model change.
- **End to end:** Playwright flows for hardware and software tracks.
- **Safety red-teaming:** attempts to elicit mains-voltage or unsafe instructions.
- **Load tests:** concurrent generations and agent streams.

## 14. Deployment

- Containerised services; separate dev, staging and production environments.
- CI runs lint, type checks, tests and the evaluation suite; CD deploys with rollback.
- Database migrations are versioned and applied automatically before release.
- Secrets in a managed secret store; no keys in client code.

## 15. Key Trade-offs

| Decision | Chosen | Reason |
| --- | --- | --- |
| Circuit correctness | Rules engine over model-only | Safety and trust matter more than flexibility |
| Component coverage | Small curated library first | Accuracy over breadth for the MVP |
| ESP32 and STM32 simulation | Compile-check only in MVP | Full in-browser simulation is costly; guidance plus validation is enough to start |
| Agent memory | Per-project thread plus retrieval | Keeps context relevant and cost bounded |

## 16. Open Technical Questions

- How will 3D models be sourced and kept consistent across the catalog?
- Which in-browser simulator, if any, should be adopted for Arduino-class boards in phase 2?
- What is the acceptable cost per generated project at launch scale?
