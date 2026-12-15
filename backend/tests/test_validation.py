from app.validation import validate_circuit


def test_led_without_series_resistor_is_rejected():
    circuit = {
        "parts": [
            {"id": "uno", "catalog_id": "board.arduino_uno"},
            {"id": "led", "catalog_id": "led.5mm_red"},
        ],
        "nets": [
            {"id": "power", "pins": ["uno.D13", "led.anode"], "signal": "digital", "nominal_v": 5},
            {"id": "ground", "pins": ["uno.GND", "led.cathode"], "signal": "ground", "nominal_v": 0},
        ],
    }
    issues = validate_circuit(circuit)
    assert any(issue["rule"] == "R2" and issue["severity"] == "error" for issue in issues)


def test_project_voltage_over_twelve_volts_is_rejected():
    circuit = {
        "parts": [{"id": "uno", "catalog_id": "board.arduino_uno"}],
        "nets": [{"id": "power", "pins": ["uno.5V"], "signal": "power", "nominal_v": 24}],
    }
    issues = validate_circuit(circuit)
    assert any(issue["rule"] == "R10" and issue["severity"] == "error" for issue in issues)


def test_sensor_without_shared_ground_is_rejected():
    circuit = {
        "parts": [
            {"id": "uno", "catalog_id": "board.arduino_uno"},
            {"id": "soil", "catalog_id": "sensor.soil_moisture"},
        ],
        "nets": [{"id": "power", "pins": ["uno.5V", "soil.VCC"], "signal": "power", "nominal_v": 5}],
    }
    issues = validate_circuit(circuit)
    assert any(issue["rule"] == "R5" and "not connected" in issue["message"].lower() for issue in issues)


def test_unknown_part_reference_is_rejected():
    circuit = {
        "parts": [{"id": "uno", "catalog_id": "board.arduino_uno"}],
        "nets": [{"id": "power", "pins": ["uno.5V", "missing.VCC"], "signal": "power", "nominal_v": 5}],
    }
    issues = validate_circuit(circuit)
    assert any(issue["rule"] == "R0" and "not in the circuit" in issue["message"] for issue in issues)
