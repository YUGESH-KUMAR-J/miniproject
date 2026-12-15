import json
import os
import sqlite3
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.ai import (
    OpenRouterError,
    PlanGenerationError,
    generate_agent_answer,
    generate_project_plan,
    generate_whatif_answer,
)
from app.catalog import CATALOG

APP_DIR = Path(__file__).resolve().parent
DEFAULT_DB = APP_DIR.parent / "data" / "buildmentor.sqlite3"


@asynccontextmanager
async def lifespan(_: FastAPI):
    _init_db()
    yield


app = FastAPI(
    title="BuildMentor AI",
    description="Local-first project mentor API with deterministic MVP circuit checks.",
    version="0.1.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class ProjectCreate(BaseModel):
    idea: str = Field(min_length=8, max_length=500)
    track: Literal["hardware", "software"] | None = None
    board: Literal["arduino_uno", "esp32_devkit"] | None = None
    budget: int | None = Field(default=None, ge=0, le=100000)
    skill: Literal["beginner", "intermediate", "advanced"] | None = None


class StepUpdate(BaseModel):
    status: Literal["todo", "in_progress", "done", "skipped"]


class AgentQuestion(BaseModel):
    text: str = Field(min_length=2, max_length=2000)
    step_index: int | None = None


class FeedbackIn(BaseModel):
    target: str = Field(min_length=1, max_length=100)
    rating: Literal[-1, 1]
    reason: Literal["helpful", "wrong", "unsafe", "unclear", "other"] = "other"
    comment: str = Field(default="", max_length=1000)


def _db_path() -> Path:
    configured_path = os.environ.get("BUILDMENTOR_DB", "").strip()
    return Path(configured_path) if configured_path else DEFAULT_DB


def _connect() -> sqlite3.Connection:
    path = _db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def _init_db() -> None:
    with _connect() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                idea TEXT NOT NULL,
                track TEXT NOT NULL CHECK (track IN ('hardware', 'software')),
                board TEXT,
                status TEXT NOT NULL DEFAULT 'ready',
                plan_json TEXT NOT NULL,
                progress_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS feedback (
                id TEXT PRIMARY KEY,
                project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
                target TEXT NOT NULL,
                rating INTEGER NOT NULL CHECK (rating IN (-1, 1)),
                reason TEXT NOT NULL,
                comment TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            """
        )


def _project_dict(row: sqlite3.Row) -> dict:
    plan = json.loads(row["plan_json"])
    progress = json.loads(row["progress_json"])
    done_count = sum(item == "done" for item in progress)
    return {
        "id": row["id"],
        "title": row["title"],
        "idea": row["idea"],
        "track": row["track"],
        "board": row["board"],
        "status": row["status"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "plan": plan,
        "progress": progress,
        "progress_percent": round(done_count / len(progress) * 100) if progress else 0,
    }


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "mode": "openrouter", "database": "sqlite"}


@app.get("/api/catalog")
def get_catalog() -> dict:
    return {"parts": CATALOG, "count": len(CATALOG)}


@app.get("/api/projects")
def list_projects() -> list[dict]:
    with _connect() as connection:
        rows = connection.execute("SELECT * FROM projects ORDER BY updated_at DESC").fetchall()
    return [_project_dict(row) for row in rows]


@app.post("/api/projects", status_code=201)
def create_project(body: ProjectCreate) -> dict:
    try:
        track, board, plan = generate_project_plan(body.idea, body.track, body.board, body.budget, body.skill)
    except OpenRouterError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except PlanGenerationError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    project_id = str(uuid.uuid4())
    timestamp = datetime.now(timezone.utc).isoformat()
    progress = ["todo"] * len(plan["steps"])
    with _connect() as connection:
        connection.execute(
            """INSERT INTO projects
            (id, title, idea, track, board, status, plan_json, progress_json, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 'ready', ?, ?, ?, ?)""",
            (
                project_id,
                plan["title"],
                body.idea.strip(),
                track,
                board,
                json.dumps(plan),
                json.dumps(progress),
                timestamp,
                timestamp,
            ),
        )
        row = connection.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    return _project_dict(row)


@app.get("/api/projects/{project_id}")
def get_project(project_id: str) -> dict:
    with _connect() as connection:
        row = connection.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Project not found.")
    return _project_dict(row)


@app.patch("/api/projects/{project_id}/steps/{step_index}")
def update_step(project_id: str, step_index: int, body: StepUpdate) -> dict:
    with _connect() as connection:
        row = connection.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Project not found.")
        progress = json.loads(row["progress_json"])
        if step_index < 0 or step_index >= len(progress):
            raise HTTPException(status_code=404, detail="Build step not found.")
        progress[step_index] = body.status
        updated = datetime.now(timezone.utc).isoformat()
        connection.execute(
            "UPDATE projects SET progress_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(progress), updated, project_id),
        )
        result = connection.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    return _project_dict(result)


@app.post("/api/projects/{project_id}/agent")
def ask_agent(project_id: str, body: AgentQuestion) -> dict:
    project = get_project(project_id)
    message = body.text.strip()
    lowered = message.lower()
    if any(term in lowered for term in ("mains", "230v", "240v", "110v", "wall outlet", "wall socket")):
        answer = (
            "I can’t guide mains-voltage wiring. This workspace is limited to low-voltage projects up to 12 V DC. "
            "Use a certified, enclosed power supply and ask a qualified instructor to review any mains-powered equipment."
        )
    else:
        try:
            answer = generate_agent_answer(message, project, body.step_index)
        except OpenRouterError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
    return {
        "answer": answer,
        "mode": "openrouter",
        "context": {"project": project["title"], "step_index": body.step_index},
    }


@app.post("/api/projects/{project_id}/whatif")
def what_if(project_id: str, body: AgentQuestion) -> dict:
    project = get_project(project_id)
    if project["track"] == "hardware" and any(term in body.text.lower() for term in ("mains", "230v", "240v", "110v", "wall outlet", "wall socket")):
        return {
            "title": "Mains-voltage requests are out of scope",
            "outcome": "This workspace cannot provide guidance for mains-voltage wiring.",
            "fix": "Keep the project at or below 12 V DC and ask a qualified instructor to review any mains-powered equipment.",
        }
    try:
        return generate_whatif_answer(body.text, project)
    except OpenRouterError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except PlanGenerationError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/projects/{project_id}/feedback", status_code=201)
def submit_feedback(project_id: str, body: FeedbackIn) -> dict:
    get_project(project_id)
    feedback_id = str(uuid.uuid4())
    with _connect() as connection:
        connection.execute(
            """INSERT INTO feedback (id, project_id, target, rating, reason, comment, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (feedback_id, project_id, body.target, body.rating, body.reason, body.comment, datetime.now(timezone.utc).isoformat()),
        )
    return {"id": feedback_id, "saved": True}


@app.get("/api/projects/{project_id}/report")
def project_report(project_id: str) -> dict:
    project = get_project(project_id)
    plan = project["plan"]
    lines = [
        f"# {project['title']}",
        "",
        f"**Track:** {project['track'].title()}  ",
        f"**Idea:** {project['idea']}",
        "",
        plan["summary"],
        "",
        "## Build progress",
    ]
    for index, step in enumerate(plan["steps"]):
        state = project["progress"][index].replace("_", " ").title()
        lines.append(f"- [{ 'x' if state == 'Done' else ' ' }] {step['title']} — {state}")
    if project["track"] == "hardware":
        lines.extend(["", "## Parts"])
        lines.extend([f"- {item['qty']} × {item['name']} — ₹{item['cost']}" for item in plan["bom"]])
        lines.extend(["", "## Safety check"])
        lines.extend([f"- {item['severity'].upper()}: {item['message']} Fix: {item['fix']}" for item in plan["safety"]])
    else:
        lines.extend(["", "## Recommended stack"])
        lines.extend([f"- {item['layer']}: {item['choice']} — {item['reason']}" for item in plan["stack"]])
    lines.extend(["", "## Explain like an expert", plan["explain"]["script"], "", "> Generated starter plan. Verify technical details before building or deployment."])
    return {"filename": f"{project['title'].lower().replace(' ', '-')}-report.md", "content": "\n".join(lines)}


