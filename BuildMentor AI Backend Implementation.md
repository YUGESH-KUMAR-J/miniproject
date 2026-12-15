# BuildMentor AI: Backend Implementation

Version 0.1 (draft) · Implementation guide for the FastAPI backend. Code is illustrative and meant as a starting skeleton, not a finished library.

## 1. Goals

- Turn an idea into a validated, versioned plan through a staged generation pipeline.
- Keep electrical correctness in a deterministic validator, not in the model.
- Stream progress and agent replies to the client.
- Run risky work (compile, scaffold, export) in isolated workers.

## 2. Repository Layout

```
backend/
  app/
    main.py                 # FastAPI app, router wiring
    core/
      config.py             # settings from environment
      security.py           # auth, token verification
      db.py                 # async engine, session
      errors.py             # error types and handlers
    api/
      projects.py           # project, plan, steps routes
      agent.py              # agent streaming route
      firmware.py           # compile routes
      explain.py            # Explain pack routes
    schemas/
      circuit.py            # CircuitSpec and related models
      plan.py               # hardware and software plan models
      agent.py              # agent event models
    models/                 # SQLAlchemy ORM models
    services/
      llm.py                # single LLM client wrapper
      generation/
        hardware.py         # hardware pipeline
        software.py         # software pipeline
      validation/
        engine.py           # runs rules
        rules.py            # individual rules
      catalog.py            # component catalog access
      agent/
        runner.py           # tool loop
        tools.py            # tool implementations
        retrieval.py        # pgvector search
    workers/
      celery_app.py
      tasks_firmware.py     # sandboxed compile
      tasks_export.py       # PDF and scaffold zip
  migrations/               # Alembic
  tests/
```

## 3. Configuration

```python
# app/core/config.py
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    database_url: str
    redis_url: str
    anthropic_api_key: str
    model_planner: str = 'claude-sonnet-5-5'   # planning, circuits, agent
    model_fast: str = 'claude-haiku-5-5'       # titles, classification
    max_repair_attempts: int = 3
    compile_timeout_s: int = 60
    s3_bucket_artifacts: str
    jwt_audience: str

    class Config:
        env_file = '.env'

settings = Settings()
```

Model names live in configuration so they can change without a code release.

## 4. Core Schemas

```python
# app/schemas/circuit.py
from typing import Literal
from pydantic import BaseModel, Field

class Part(BaseModel):
    id: str
    catalog_id: str

class Net(BaseModel):
    id: str
    label: str
    pins: list[str] = Field(min_length=2)      # 'led1.anode'
    signal: Literal['digital', 'analog', 'power', 'ground', 'i2c', 'pwm']
    nominal_v: float

class CircuitSpec(BaseModel):
    schema_version: int = 1
    board: str
    parts: list[Part]
    nets: list[Net]

class Issue(BaseModel):
    rule: str
    severity: Literal['error', 'warning', 'info']
    pins: list[str]
    message: str
    fix: str | None = None
```

The same Pydantic models generate the JSON schema passed to the LLM as a tool definition, so the model output and the API contract cannot drift apart.

## 5. LLM Client with Structured Output

Structured output is obtained by forcing a tool call whose input schema is the target model.

```python
# app/services/llm.py
from anthropic import AsyncAnthropic
from pydantic import BaseModel
from app.core.config import settings

client = AsyncAnthropic(api_key=settings.anthropic_api_key)

async def generate_structured(model_cls: type[BaseModel], system: str, user: str,
                              model: str | None = None) -> BaseModel:
    tool = {
        'name': 'submit',
        'description': 'Return the result in the required schema.',
        'input_schema': model_cls.model_json_schema(),
    }
    resp = await client.messages.create(
        model=model or settings.model_planner,
        max_tokens=4000,
        system=system,
        tools=[tool],
        tool_choice={'type': 'tool', 'name': 'submit'},
        messages=[{'role': 'user', 'content': user}],
    )
    block = next(b for b in resp.content if b.type == 'tool_use')
    return model_cls.model_validate(block.input)
```

Add retries with backoff, a timeout and cost logging inside this one wrapper so every call is traced the same way.

## 6. Hardware Generation Service

```python
# app/services/generation/hardware.py
async def generate_hardware_plan(project, catalog, emit):
    await emit('stage', 'planning')
    plan = await generate_structured(HardwarePlan, PLAN_SYSTEM, plan_prompt(project, catalog.summary()))
    catalog.assert_all_exist([i.catalog_id for i in plan.bom])      # reject invented parts

    await emit('stage', 'circuit')
    circuit = await generate_structured(CircuitSpec, CIRCUIT_SYSTEM, circuit_prompt(plan, catalog))

    for attempt in range(settings.max_repair_attempts + 1):
        issues = validate(circuit, catalog)
        errors = [i for i in issues if i.severity == 'error']
        if not errors:
            break
        if attempt == settings.max_repair_attempts:
            raise GenerationFailed('circuit could not be repaired', issues)
        await emit('stage', 'repairing')
        circuit = await generate_structured(CircuitSpec, REPAIR_SYSTEM,
                                            repair_prompt(circuit, errors))

    await emit('stage', 'firmware')
    firmware = await generate_structured(FirmwareDoc, FIRMWARE_SYSTEM, firmware_prompt(circuit))
    return plan, circuit, issues, firmware
```

Every stage emits an event so the client can show progress while the rest runs.

## 7. Validation Engine

Each rule is a small pure function: circuit and catalog in, list of issues out. This keeps rules easy to test.

```python
# app/services/validation/rules.py
def rule_led_resistor(circuit, catalog) -> list[Issue]:
    issues = []
    for led in circuit.parts_of_type('led', catalog):
        path = circuit.series_path_to_source(led, catalog)
        if not any(p.type == 'resistor' for p in path):
            issues.append(Issue(
                rule='R2', severity='error', pins=[f'{led.id}.anode'],
                message='This LED has no current-limiting resistor.',
                fix='Add a resistor in series. For a 5 V supply and a red LED, about 220 ohm to 330 ohm is typical.',
            ))
    return issues

RULES = [rule_over_voltage, rule_led_resistor, rule_pin_current, rule_logic_levels,
         rule_common_ground, rule_power_budget, rule_inductive_load, rule_i2c,
         rule_pin_conflicts, rule_voltage_limit]

def validate(circuit, catalog) -> list[Issue]:
    return [issue for rule in RULES for issue in rule(circuit, catalog)]
```

Thresholds are read from the catalog entry for each part (datasheet values), never hard-coded in the rule.

## 8. API Routes

```python
# app/api/projects.py
router = APIRouter(prefix='/projects', tags=['projects'])

@router.post('', response_model=ProjectOut, status_code=201)
async def create_project(body: ProjectIn, user=Depends(current_user), db=Depends(get_db)):
    project = await projects_repo.create(db, user.id, body)
    return project

@router.post('/{project_id}/generate')
async def generate(project_id: UUID, user=Depends(current_user), db=Depends(get_db)):
    project = await projects_repo.get_owned(db, project_id, user.id)    # 404 if not owner
    job = await jobs_repo.create(db, project.id, kind='generate')
    celery_app.send_task('generate_plan', args=[str(job.id)])
    return {'job_id': str(job.id)}

@router.get('/jobs/{job_id}/events')
async def job_events(job_id: UUID, user=Depends(current_user)):
    async def stream():
        async for ev in job_event_stream(job_id, user.id):         # reads Redis stream
            yield f'data: {ev.model_dump_json()}\\n\\n'
    return StreamingResponse(stream(), media_type='text/event-stream')
```

Pattern: the route starts a job and returns immediately; workers publish progress to a Redis stream; the client subscribes to the event route. Every route checks ownership before touching data.

## 9. Firmware Compile Worker

```python
# app/workers/tasks_firmware.py
import subprocess, tempfile, pathlib

@celery_app.task(name='compile_firmware', time_limit=90)
def compile_firmware(build_id: str):
    build = load_build(build_id)
    with tempfile.TemporaryDirectory() as tmp:
        sketch = pathlib.Path(tmp) / 'sketch' / 'sketch.ino'
        sketch.parent.mkdir()
        sketch.write_text(build.source)
        cmd = [
            'docker', 'run', '--rm', '--network=none', '--read-only',
            '--memory=512m', '--cpus=1', '--pids-limit=128', '--user=1000:1000',
            '-v', f'{tmp}:/work:rw', 'buildmentor/compile:latest',
            'arduino-cli', 'compile', '--fqbn', build.fqbn, '/work/sketch',
        ]
        try:
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=settings.compile_timeout_s)
            ok, log = r.returncode == 0, (r.stdout + r.stderr)[-8000:]
        except subprocess.TimeoutExpired:
            ok, log = False, 'Compile timed out.'
    save_result(build_id, ok, log)
```

Safety notes: only allowlisted libraries are pre-installed in the image; no network; resource limits; non-root user; logs truncated before storage.

## 10. Agent Endpoint and Tool Loop

```python
# app/api/agent.py
@router.post('/projects/{project_id}/agent/messages')
async def ask(project_id: UUID, body: AgentMessageIn, user=Depends(current_user), db=Depends(get_db)):
    project = await projects_repo.get_owned(db, project_id, user.id)
    async def stream():
        async for ev in agent_runner.run(db, project, body.text, body.step_id):
            yield f'data: {ev.model_dump_json()}\\n\\n'
    return StreamingResponse(stream(), media_type='text/event-stream')
```

The runner follows a simple loop:

1. Build context: project summary, current step, circuit excerpt and the last few messages.
2. Retrieve knowledge base passages for the question.
3. Call the model with the tool list (get\_circuit, get\_step, run\_validator, simulate\_whatif, search\_kb, explain\_code).
4. If the model calls a tool, execute it, append the result and call again (limit the loop to a small number of rounds).
5. Stream text deltas and tool status events to the client; store the final message.

System prompt rules: stay within low-voltage scope; never declare a circuit safe unless run\_validator agrees; prefer measurement steps before concluding a part is faulty; answer for the learner's current step.

## 11. Authentication and Authorisation

- The web app signs users in with Auth.js and sends a signed token; the API verifies signature, audience and expiry on every request.
- A `current_user` dependency loads the user; repository helpers such as `get_owned` always filter by `user_id`.
- Admin routes (catalog management) require a role claim.

## 12. Error Handling

| Error | HTTP | Behaviour |
| --- | --- | --- |
| Validation error in request | 422 | Field-level messages |
| Not owner or not found | 404 | Same response for both, to avoid leaking IDs |
| Generation failed after repairs | 200 with a failed job | Event stream reports the failure and offers a simplified template |
| Rate limit exceeded | 429 | Retry-After header |
| LLM provider error or timeout | 503 | Job retried with backoff; user sees a friendly retry message |

## 13. Rate Limiting and Cost Control

- Redis counters per user for generations per day and agent messages per minute.
- Prompt caching for the large static system prompts and the catalog summary.
- Cache generated plans for reference ideas so popular projects do not call the model again.
- Log tokens and estimated cost per call to a usage table.

## 14. Testing

- **Rules:** golden circuits for each rule, one good and one bad case.
- **Schemas:** snapshot tests that the JSON schemas sent to the model do not change unexpectedly.
- **Pipeline:** mocked LLM returning fixed outputs to test the repair loop.
- **Evaluation suite:** about 30 reference ideas run against the real model; score pin accuracy, validator pass rate and compile success.
- **Security:** tests that one user cannot read another user's project, circuit or messages.

## 15. Environment Variables

| Variable | Purpose |
| --- | --- |
| DATABASE\_URL | Postgres connection string |
| REDIS\_URL | Redis connection |
| ANTHROPIC\_API\_KEY | LLM access |
| MODEL\_PLANNER, MODEL\_FAST | Model names |
| S3\_BUCKET\_ARTIFACTS | Artifact storage |
| JWT\_AUDIENCE | Token audience check |
| SENTRY\_DSN | Error tracking |

## 16. Implementation Order

1. Project skeleton, config, database and migrations; auth.
2. Component catalog with 10 to 15 parts and the circuit schema.
3. Validator with the first five rules and tests.
4. Hardware generation pipeline with the repair loop, on three reference projects.
5. Job queue and event streaming.
6. Firmware generation and the compile worker.
7. Agent endpoint with tools and retrieval.
8. Software generation pipeline.
9. Explain pack generation and viva practice.
10. Exports, rate limits, observability and hardening.
