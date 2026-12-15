import json
import os
import re
from pathlib import Path
from typing import Literal

import httpx
from dotenv import load_dotenv
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.catalog import CATALOG, CATALOG_BY_ID
from app.validation import validate_circuit

ROOT_DIR = Path(__file__).resolve().parents[2]
load_dotenv(ROOT_DIR / ".env")

OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
DEFAULT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free"


class OpenRouterError(Exception):
    pass


class PlanGenerationError(Exception):
    pass


class BuildStep(BaseModel):
    title: str = Field(min_length=1)
    body: str = Field(min_length=1)
    checkpoint: str = Field(min_length=1)


class ExplainConcept(BaseModel):
    name: str = Field(min_length=1)
    detail: str = Field(min_length=1)


class VivaQuestion(BaseModel):
    question: str = Field(min_length=1)
    answer: str = Field(min_length=1)


class ExplainPack(BaseModel):
    script: str = Field(min_length=1)
    concepts: list[ExplainConcept] = Field(min_length=1)
    viva: list[VivaQuestion] = Field(min_length=1)
    limitations: str = Field(min_length=1)
    future_scope: str = Field(min_length=1)


class BomItem(BaseModel):
    component_id: str = Field(min_length=1)
    qty: int = Field(gt=0)
    role: str = Field(min_length=1)
    substitutes: list[str]


class CircuitPart(BaseModel):
    id: str = Field(min_length=1)
    catalog_id: str = Field(min_length=1)


class CircuitNet(BaseModel):
    id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    pins: list[str] = Field(min_length=2)
    signal: Literal["digital", "analog", "power", "ground", "i2c", "pwm"]
    nominal_v: float


class CircuitSpec(BaseModel):
    schema_version: Literal[1]
    board: Literal["arduino_uno", "esp32_devkit"]
    parts: list[CircuitPart] = Field(min_length=1)
    nets: list[CircuitNet] = Field(min_length=1)


class HardwareFirmware(BaseModel):
    source: str = Field(min_length=1)
    explanations: list[dict[str, str]] = Field(min_length=1)


class HardwarePowerBudget(BaseModel):
    supply: str = Field(min_length=1)
    estimated_current_ma: float = Field(ge=0)
    notes: list[str]


class WhatIfAnswer(BaseModel):
    title: str = Field(min_length=1)
    outcome: str = Field(min_length=1)
    fix: str = Field(min_length=1)


class HardwarePlan(BaseModel):
    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    board: Literal["arduino_uno", "esp32_devkit"]
    bom: list[BomItem] = Field(min_length=1)
    power_budget: HardwarePowerBudget
    circuit: CircuitSpec
    firmware: HardwareFirmware
    steps: list[BuildStep] = Field(min_length=1)
    whatifs: list[WhatIfAnswer] = Field(min_length=1)
    explain: ExplainPack


class StackChoice(BaseModel):
    layer: str = Field(min_length=1)
    choice: str = Field(min_length=1)
    reason: str = Field(min_length=1)
    alternative: str = Field(min_length=1)


class ArchitectureModule(BaseModel):
    name: str = Field(min_length=1)
    detail: str = Field(min_length=1)


class ApiEndpoint(BaseModel):
    method: str = Field(min_length=1)
    path: str = Field(min_length=1)
    purpose: str = Field(min_length=1)


class SchemaTable(BaseModel):
    name: str = Field(min_length=1)
    fields: str = Field(min_length=1)


class SoftwarePhase(BaseModel):
    title: str = Field(min_length=1)
    body: str = Field(min_length=1)
    prompt: str = Field(min_length=1)
    checkpoint: str = Field(min_length=1)


class SoftwarePlan(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    title: str = Field(min_length=1)
    summary: str = Field(min_length=1)
    stack: list[StackChoice] = Field(min_length=1)
    architecture: list[ArchitectureModule] = Field(min_length=1)
    apis: list[ApiEndpoint] = Field(min_length=1)
    database_schema: list[SchemaTable] = Field(alias="schema", min_length=1)
    phases: list[SoftwarePhase] = Field(min_length=1)
    steps: list[BuildStep] = Field(min_length=1)
    explain: ExplainPack


def _call_openrouter(system_prompt: str, user_prompt: str, json_output: bool = True) -> str:
    api_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not api_key or api_key.lower() in {"your_openrouter_api_key_here", "replace_me", "your_api_key"}:
        raise OpenRouterError("OPENROUTER_API_KEY is missing. Add your OpenRouter key to the root .env file.")

    model = os.environ.get("OPENROUTER_MODEL", DEFAULT_MODEL).strip()
    payload: dict = {
        "model": model,
        "temperature": 0.3,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    if json_output:
        payload["response_format"] = {"type": "json_object"}
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": os.environ.get("OPENROUTER_SITE_URL", "http://localhost:5173"),
        "X-Title": os.environ.get("OPENROUTER_APP_NAME", "BuildMentor AI"),
    }

    try:
        response = httpx.post(OPENROUTER_URL, headers=headers, json=payload, timeout=90.0)
        response.raise_for_status()
        result = response.json()
    except httpx.TimeoutException as exc:
        raise OpenRouterError("OpenRouter did not respond before the 90-second timeout.") from exc
    except httpx.HTTPStatusError as exc:
        raise OpenRouterError(f"OpenRouter returned HTTP {exc.response.status_code}. Check the model, API key, and account limits.") from exc
    except (httpx.RequestError, ValueError) as exc:
        raise OpenRouterError("Could not reach OpenRouter or read its response. Check the backend logs and try again.") from exc

    try:
        content = result["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise OpenRouterError("OpenRouter returned an unexpected response shape.") from exc
    if isinstance(content, str) and content.strip():
        return content.strip()
    raise OpenRouterError("OpenRouter returned an empty response.")


def _parse_model_json(content: str, model: type[BaseModel]) -> BaseModel:
    try:
        value = json.loads(content)
        return model.model_validate(value)
    except (json.JSONDecodeError, ValidationError) as exc:
        raise PlanGenerationError(f"The AI response did not match the required {model.__name__} schema. Try generating again.") from exc


def generate_project_plan(
    idea: str,
    track: str | None,
    board: str | None,
    budget: int | None,
    skill: str | None,
) -> tuple[str, str | None, dict]:
    constraints = {
        "requested_track": track,
        "preferred_board": board,
        "budget_inr": budget,
        "experience_level": skill,
    }
    system_prompt = (
        "You are BuildMentor AI, an engineering project mentor. Create a detailed project plan specific to the user's idea; "
        "never use a canned sample or assume an unstated preference. If no track is supplied, choose hardware or software "
        "based on the idea. For motion-detection ideas, use the catalog's sensor.pir_hc_sr501 when appropriate and connect its OUT pin "
        "to a catalog-listed digital input. All hardware designs must stay at or below 12 V DC. For hardware, use only the supplied catalog IDs "
        "and pin names; do not invent parts. A circuit is educational guidance, not a safety certification. Never propose mains "
        "wiring. Return one JSON object only, without markdown. Follow this JSON schema exactly:\n"
        + json.dumps(_plan_schema(track), ensure_ascii=True)
    )
    user_prompt = (
        "Generate a new plan for this learner's idea and preferences. Make the components, architecture, steps, and explanations "
        "specific to the actual idea. Use catalog data as the only source of component names, pin names, and prices.\n\n"
        f"IDEA:\n{idea.strip()}\n\nPREFERENCES:\n{json.dumps(constraints, ensure_ascii=True)}\n\n"
        f"CURATED COMPONENT CATALOG:\n{json.dumps(CATALOG, ensure_ascii=True)}"
    )
    content = _call_openrouter(system_prompt, user_prompt)

    try:
        decoded = json.loads(content)
        if not isinstance(decoded, dict):
            raise PlanGenerationError("The AI response was not a project plan object. Try generating again.")
        response_track = decoded.get("track")
        if isinstance(decoded.get("hardware_plan"), dict):
            decoded = decoded["hardware_plan"]
            response_track = response_track or "hardware"
        elif isinstance(decoded.get("software_plan"), dict):
            decoded = decoded["software_plan"]
            response_track = response_track or "software"
        elif isinstance(decoded.get("plan"), dict):
            decoded = decoded["plan"]
            response_track = response_track or decoded.get("track")

        if isinstance(response_track, str):
            response_track = response_track.strip().lower()
        selected_track = track or _infer_track(idea) or response_track
        if selected_track not in {"hardware", "software"}:
            raise PlanGenerationError("The AI did not identify this idea as a supported hardware or software project. Add more detail and try again.")
        if track and response_track and response_track != track:
            raise PlanGenerationError("The AI response did not follow the selected project track. Try generating again.")

        if selected_track == "hardware":
            generated = HardwarePlan.model_validate(decoded)
            if board and generated.board != board:
                raise PlanGenerationError("The AI response did not use the selected board. Try generating again.")
            if generated.circuit.board != generated.board:
                raise PlanGenerationError("The generated circuit board does not match the project board. Try generating again.")
            plan = _assemble_hardware_plan(generated, budget)
            selected_board = generated.board
        else:
            generated = SoftwarePlan.model_validate(decoded)
            plan = generated.model_dump(by_alias=True)
            selected_board = None
        return selected_track, selected_board, plan
    except PlanGenerationError:
        raise
    except ValidationError as exc:
        raise PlanGenerationError("The AI response was incomplete or invalid. Try generating again.") from exc
    except json.JSONDecodeError as exc:
        raise PlanGenerationError("The AI response was not valid JSON. Try generating again.") from exc


def _plan_schema(track: str | None) -> dict:
    if track == "hardware":
        return _schema_for_track(HardwarePlan, "hardware")
    if track == "software":
        return _schema_for_track(SoftwarePlan, "software")
    hardware_schema = _schema_for_track(HardwarePlan, "hardware")
    software_schema = _schema_for_track(SoftwarePlan, "software")
    definitions = {
        **hardware_schema.pop("$defs", {}),
        **software_schema.pop("$defs", {}),
    }
    for schema in (hardware_schema, software_schema):
        schema["properties"]["track"] = {"type": "string", "enum": ["hardware", "software"]}
        schema["required"].remove("track")
    return {
        "description": "Return one plan object at the top level. The track field is optional; include the fields for the chosen track.",
        "$defs": definitions,
        "oneOf": [hardware_schema, software_schema],
    }


def _infer_track(idea: str) -> str | None:
    normalized = re.sub(r"[^a-z0-9]+", " ", idea.lower()).strip()
    hardware_terms = {
        "hardware", "sensor", "pir", "arduino", "esp32", "circuit", "wiring",
        "gpio", "microcontroller", "breadboard", "motor", "led", "motion",
        "robot", "actuator", "relay", "ultrasonic", "servo",
    }
    software_terms = {
        "software", "website", "web app", "mobile app", "app", "application", "frontend",
        "backend", "database", "api", "dashboard", "platform",
    }
    words = set(normalized.split())
    if words.intersection(hardware_terms):
        return "hardware"
    if any(term in normalized for term in software_terms):
        return "software"
    return None


def _schema_for_track(model: type[BaseModel], track: str) -> dict:
    schema = model.model_json_schema()
    schema["properties"]["track"] = {"const": track}
    schema["required"].append("track")
    return schema


def _assemble_hardware_plan(generated: HardwarePlan, budget: int | None) -> dict:
    expected_board_catalog_id = f"board.{generated.board}"
    if not any(part.catalog_id == expected_board_catalog_id for part in generated.circuit.parts):
        raise PlanGenerationError("The circuit does not include its selected board. Try generating again.")

    circuit_component_ids = {part.catalog_id for part in generated.circuit.parts}
    bom_component_ids = {item.component_id for item in generated.bom}
    if not circuit_component_ids.issubset(bom_component_ids):
        raise PlanGenerationError("The bill of materials is missing a component used by the circuit. Try generating again.")

    for item in generated.bom:
        if item.component_id not in CATALOG_BY_ID:
            raise PlanGenerationError(f"The AI selected a component outside the curated catalog: {item.component_id}. Try generating again.")
        if any(substitute not in CATALOG_BY_ID for substitute in item.substitutes):
            raise PlanGenerationError("The AI selected a substitute outside the curated catalog. Try generating again.")

    for part in generated.circuit.parts:
        if part.catalog_id not in CATALOG_BY_ID:
            raise PlanGenerationError(f"The circuit uses a component outside the curated catalog: {part.catalog_id}. Try generating again.")

    issues = validate_circuit(generated.circuit.model_dump())
    catalog_items = {part["id"]: part for part in CATALOG}
    bom = []
    for item in generated.bom:
        catalog_part = catalog_items[item.component_id]
        bom.append({
            "component_id": item.component_id,
            "name": catalog_part["name"],
            "qty": item.qty,
            "cost": catalog_part["cost"],
            "role": item.role,
            "voltage": catalog_part["voltage"],
            "substitutes": [catalog_items[item_id]["name"] for item_id in item.substitutes],
        })

    board_fqbn = "arduino:avr:uno" if generated.board == "arduino_uno" else "esp32:esp32:esp32"
    firmware = generated.firmware.model_dump()
    firmware["board_fqbn"] = board_fqbn
    return {
        **generated.model_dump(exclude={"bom", "circuit", "firmware"}),
        "bom": bom,
        "total_cost": sum(item["cost"] * item["qty"] for item in bom),
        "budget": budget,
        "circuit": generated.circuit.model_dump(),
        "safety": issues,
        "firmware": firmware,
    }


def generate_agent_answer(question: str, project: dict, step_index: int | None) -> str:
    active_step = None
    if step_index is not None and 0 <= step_index < len(project["plan"]["steps"]):
        active_step = project["plan"]["steps"][step_index]
    system_prompt = (
        "You are the BuildMentor project coach. Answer specifically using the supplied project and current step. "
        "Be clear about uncertainty, do not claim a circuit is safe, and do not provide mains-voltage wiring instructions. "
        "Prefer safe, power-off troubleshooting checks for hardware. Do not invent project facts."
    )
    prompt = (
        f"PROJECT:\n{json.dumps(project['plan'], ensure_ascii=True)}\n\n"
        f"CURRENT STEP:\n{json.dumps(active_step, ensure_ascii=True)}\n\n"
        f"LEARNER QUESTION:\n{question.strip()}"
    )
    return _call_openrouter(system_prompt, prompt, json_output=False)


def generate_whatif_answer(question: str, project: dict) -> dict:
    system_prompt = (
        "You are the BuildMentor project coach. Explain the requested what-if for this project using its saved details. "
        "For hardware, do not give instructions involving mains voltage; keep troubleshooting low-voltage and power-off. "
        'Return a JSON object with exactly three string fields: "title", "outcome", and "fix".'
    )
    prompt = f"PROJECT PLAN:\n{json.dumps(project['plan'], ensure_ascii=True)}\n\nWHAT IF:\n{question.strip()}"
    content = _call_openrouter(system_prompt, prompt)
    result = _parse_model_json(content, WhatIfAnswer)
    return result.model_dump()
