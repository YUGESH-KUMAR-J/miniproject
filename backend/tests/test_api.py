import json

from fastapi.testclient import TestClient

from app import ai
from app.main import app


def software_plan():
    return {
        "track": "software",
        "title": "Community Garden Scheduler",
        "summary": "A project-specific plan for coordinating shared community garden tasks.",
        "stack": [
            {"layer": "Web", "choice": "React", "reason": "Interactive scheduling UI.", "alternative": "Vue"},
        ],
        "architecture": [
            {"name": "Calendar", "detail": "Shows tasks and availability for each garden bed."},
        ],
        "apis": [
            {"method": "POST", "path": "/tasks", "purpose": "Create a garden task."},
        ],
        "schema": [
            {"name": "garden_tasks", "fields": "id, bed_id, due_at, status"},
        ],
        "phases": [
            {"title": "Task planning", "body": "Model shared tasks.", "prompt": "Design the garden task model.", "checkpoint": "Task fields are agreed."},
        ],
        "steps": [
            {"title": "Model a garden task", "body": "Capture who, what, and when for each garden task.", "checkpoint": "A garden task can be described."},
        ],
        "explain": {
            "script": "This app coordinates community garden tasks.",
            "concepts": [{"name": "Scheduling", "detail": "Tasks are assigned to a date and bed."}],
            "viva": [{"question": "How are tasks organized?", "answer": "Tasks are grouped by bed and due date."}],
            "limitations": "The first version does not send reminders.",
            "future_scope": "Add volunteer notifications.",
        },
    }


def hardware_plan():
    return {
        "track": "hardware",
        "title": "Desk Status Indicator",
        "summary": "A low-voltage status light controlled by the board.",
        "board": "arduino_uno",
        "bom": [
            {"component_id": "board.arduino_uno", "qty": 1, "role": "Control board", "substitutes": []},
            {"component_id": "led.5mm_red", "qty": 1, "role": "Status light", "substitutes": []},
            {"component_id": "resistor.220r", "qty": 1, "role": "Limits LED current", "substitutes": []},
        ],
        "power_budget": {"supply": "USB 5 V", "estimated_current_ma": 20, "notes": ["Disconnect power before rewiring."]},
        "circuit": {
            "schema_version": 1,
            "board": "arduino_uno",
            "parts": [
                {"id": "uno", "catalog_id": "board.arduino_uno"},
                {"id": "status_led", "catalog_id": "led.5mm_red"},
                {"id": "r1", "catalog_id": "resistor.220r"},
            ],
            "nets": [
                {"id": "n1", "label": "LED drive", "pins": ["uno.D13", "r1.1"], "signal": "digital", "nominal_v": 5},
                {"id": "n2", "label": "Series resistor", "pins": ["r1.2", "status_led.anode"], "signal": "digital", "nominal_v": 2},
                {"id": "n3", "label": "Ground", "pins": ["uno.GND", "status_led.cathode"], "signal": "ground", "nominal_v": 0},
            ],
        },
        "firmware": {"source": "void setup() {}", "explanations": [{"lines": "1", "text": "Initialize the board."}]},
        "steps": [{"title": "Wire the indicator", "body": "Connect the LED in series with the resistor.", "checkpoint": "The circuit remains unpowered while wiring."}],
        "whatifs": [{"title": "LED is dark", "outcome": "The LED polarity may be reversed.", "fix": "Disconnect power and verify the anode and cathode."}],
        "explain": {
            "script": "This project uses a resistor to limit LED current.",
            "concepts": [{"name": "Current limiting", "detail": "A resistor reduces current in the LED path."}],
            "viva": [{"question": "Why use a resistor?", "answer": "It limits current through the LED."}],
            "limitations": "The indicator only has a simple on/off output.",
            "future_scope": "Add a user-controlled status pattern.",
        },
    }


def motion_sensor_plan():
    plan = hardware_plan()
    plan.pop("track")
    plan["title"] = "Motion Detection Alarm"
    plan["summary"] = "A low-voltage Arduino build that detects movement with a PIR sensor."
    plan["bom"] = [
        {"component_id": "board.arduino_uno", "qty": 1, "role": "Reads the PIR output", "substitutes": []},
        {"component_id": "sensor.pir_hc_sr501", "qty": 1, "role": "Detects movement", "substitutes": []},
    ]
    plan["circuit"]["parts"] = [
        {"id": "uno", "catalog_id": "board.arduino_uno"},
        {"id": "pir1", "catalog_id": "sensor.pir_hc_sr501"},
    ]
    plan["circuit"]["nets"] = [
        {"id": "n1", "label": "PIR power", "pins": ["uno.5V", "pir1.VCC"], "signal": "power", "nominal_v": 5},
        {"id": "n2", "label": "Shared ground", "pins": ["uno.GND", "pir1.GND"], "signal": "ground", "nominal_v": 0},
        {"id": "n3", "label": "Motion output", "pins": ["pir1.OUT", "uno.D2"], "signal": "digital", "nominal_v": 3.3},
    ]
    plan["firmware"] = {
        "source": "const int PIR_PIN = 2;\nvoid setup() { pinMode(PIR_PIN, INPUT); }",
        "explanations": [{"lines": "1-2", "text": "Read the PIR sensor's digital motion output."}],
    }
    plan["steps"] = [
        {"title": "Wire the PIR sensor", "body": "Connect VCC, GND, and OUT to the listed board pins.", "checkpoint": "The OUT signal reaches D2."},
    ]
    plan["whatifs"] = [
        {"title": "Motion is not detected", "outcome": "The sensor may still be warming up or its OUT line may be disconnected.", "fix": "Wait for the module to settle, then check VCC, GND, and OUT with power disconnected."},
    ]
    return plan


def test_project_is_generated_from_idea_and_progress_persists(monkeypatch, tmp_path):
    monkeypatch.setenv("BUILDMENTOR_DB", str(tmp_path / "test.sqlite3"))
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    prompts = []

    def fake_openrouter(system_prompt, user_prompt, json_output=True):
        prompts.append(user_prompt)
        return json.dumps(software_plan())

    monkeypatch.setattr(ai, "_call_openrouter", fake_openrouter)
    with TestClient(app) as client:
        created = client.post(
            "/api/projects",
            json={"idea": "A scheduler for our community garden"},
        )
        assert created.status_code == 201
        project = created.json()
        assert project["track"] == "software"
        assert project["title"] == "Community Garden Scheduler"
        assert project["plan"]["schema"][0]["name"] == "garden_tasks"
        assert "A scheduler for our community garden" in prompts[0]
        assert "Plant moisture monitor" not in prompts[0]

        updated = client.patch(
            f"/api/projects/{project['id']}/steps/0",
            json={"status": "done"},
        )
        assert updated.status_code == 200
        assert updated.json()["progress"][0] == "done"

        restored = client.get(f"/api/projects/{project['id']}")
        assert restored.json()["progress"][0] == "done"

        refusal = client.post(
            f"/api/projects/{project['id']}/agent",
            json={"text": "How do I wire this to a 230V mains supply?"},
        )
        assert "can’t guide mains-voltage wiring" in refusal.json()["answer"]


def test_hardware_plan_uses_catalog_costs_and_validates_generated_circuit(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(ai, "_call_openrouter", lambda *_args, **_kwargs: json.dumps(hardware_plan()))
    track, board, plan = ai.generate_project_plan(
        "An indicator for the greenhouse controller",
        "hardware",
        "arduino_uno",
        900,
        None,
    )
    assert track == "hardware"
    assert board == "arduino_uno"
    assert plan["total_cost"] == 657
    assert all(issue["severity"] != "error" for issue in plan["safety"])
    assert plan["bom"][0]["name"] == "Arduino Uno R3"


def test_motion_sensor_idea_uses_hardware_when_ai_omits_track(monkeypatch, tmp_path):
    monkeypatch.setenv("BUILDMENTOR_DB", str(tmp_path / "motion.sqlite3"))
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setattr(ai, "_call_openrouter", lambda *_args, **_kwargs: json.dumps(motion_sensor_plan()))

    with TestClient(app) as client:
        response = client.post(
            "/api/projects",
            json={"idea": "i want to detect motion sensor using hardware"},
        )

    assert response.status_code == 201
    project = response.json()
    assert project["track"] == "hardware"
    assert project["board"] == "arduino_uno"
    assert any(item["component_id"] == "sensor.pir_hc_sr501" for item in project["plan"]["bom"])
    assert any("pir1.OUT" in net["pins"] and "uno.D2" in net["pins"] for net in project["plan"]["circuit"]["nets"])
    assert all(issue["severity"] != "error" for issue in project["plan"]["safety"])


def test_track_is_optional_in_unselected_track_schema():
    schema = ai._plan_schema(None)

    assert all("track" not in branch["required"] for branch in schema["oneOf"])
    assert all(branch["properties"]["track"]["enum"] == ["hardware", "software"] for branch in schema["oneOf"])


def test_missing_openrouter_key_returns_error_instead_of_fallback(monkeypatch, tmp_path):
    monkeypatch.setenv("BUILDMENTOR_DB", str(tmp_path / "test.sqlite3"))
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    with TestClient(app) as client:
        response = client.post(
            "/api/projects",
            json={"idea": "A custom greenhouse monitoring system"},
        )
    assert response.status_code == 503
    assert "OPENROUTER_API_KEY" in response.json()["detail"]


def test_openrouter_request_uses_server_key_and_configured_model(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "server-only-test-key")
    monkeypatch.setenv("OPENROUTER_MODEL", "nvidia/nemotron-3-ultra-550b-a55b:free")
    captured = {}

    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {"choices": [{"message": {"content": "generated response"}}]}

    def fake_post(url, **kwargs):
        captured["url"] = url
        captured.update(kwargs)
        return FakeResponse()

    monkeypatch.setattr(ai.httpx, "post", fake_post)
    result = ai._call_openrouter("system", "idea prompt")

    assert result == "generated response"
    assert captured["url"] == ai.OPENROUTER_URL
    assert captured["headers"]["Authorization"] == "Bearer server-only-test-key"
    assert captured["json"]["model"] == "nvidia/nemotron-3-ultra-550b-a55b:free"
    assert captured["json"]["response_format"] == {"type": "json_object"}
