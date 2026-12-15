from collections import defaultdict

from app.catalog import CATALOG_BY_ID

MAX_PROJECT_VOLTAGE = 12.0


def validate_circuit(circuit: dict) -> list[dict]:
    """Validate circuit connectivity against the curated catalog, not model claims."""
    issues: list[dict] = []
    parts = {part["id"]: part for part in circuit.get("parts", [])}
    nets = circuit.get("nets", [])
    connected_pins = {pin for net in nets for pin in net.get("pins", [])}

    for pin in connected_pins:
        part_id, separator, pin_name = pin.partition(".")
        if not separator or not part_id or not pin_name or part_id not in parts:
            issues.append(_issue("R0", "error", [pin], "This connection references a part or pin that is not in the circuit.", "Use a pin reference in part_id.pin_name format for a selected catalog part."))

    for part in parts.values():
        if part["catalog_id"] not in CATALOG_BY_ID:
            issues.append(_issue("R0", "error", [part["id"]], "This part is not in the approved catalog.", "Choose a catalog part."))

    for net in nets:
        voltage = float(net.get("nominal_v", 0))
        if voltage > MAX_PROJECT_VOLTAGE:
            issues.append(_issue("R10", "error", net["pins"], "This design exceeds the 12 V DC limit for this learning workspace.", "Use a low-voltage design at or below 12 V DC."))

    led_parts = [p for p in parts.values() if p["catalog_id"].startswith("led.")]
    resistor_parts = [p for p in parts.values() if p["catalog_id"].startswith("resistor.")]
    for led in led_parts:
        if not _has_series_resistor(led["id"], resistor_parts, nets):
            issues.append(_issue("R2", "error", [f'{led["id"]}.anode'], "This LED does not have a current-limiting resistor in series.", "Add a resistor in series with the LED; 220–330 Ω is a common starting point on a 5 V board."))

    ground_pins = {pin for net in nets if net.get("signal") == "ground" for pin in net.get("pins", [])}
    for part in parts.values():
        catalog = CATALOG_BY_ID.get(part["catalog_id"])
        ground_pin = f'{part["id"]}.GND'
        if catalog and "GND" in catalog["pins"] and ground_pin not in ground_pins:
            issues.append(_issue("R5", "error", [ground_pin], f'{catalog["name"]} is not connected to the shared ground.', "Connect this component's GND pin to the board GND."))

    for part in parts.values():
        catalog = CATALOG_BY_ID.get(part["catalog_id"])
        if catalog:
            allowed = {f'{part["id"]}.{pin}' for pin in catalog["pins"]}
            used = {pin for pin in connected_pins if pin.startswith(f'{part["id"]}.')}
            for pin in used - allowed:
                issues.append(_issue("R0", "error", [pin], "This pin name does not exist on the selected catalog part.", "Use a pin name listed in the component inspector."))

    if not issues:
        issues.append(_issue("R0", "info", [], "No issues found by the MVP rules checked for this circuit.", "Check the wiring table before connecting real hardware."))
    return issues


def _has_series_resistor(led_id: str, resistors: list[dict], nets: list[dict]) -> bool:
    resistor_ids = {part["id"] for part in resistors}
    adjacency: dict[str, set[str]] = defaultdict(set)
    for net in nets:
        pins = net.get("pins", [])
        for i, left in enumerate(pins):
            for right in pins[i + 1:]:
                adjacency[left].add(right)
                adjacency[right].add(left)
    # A two-pin resistor is in series if it bridges the LED-anode net to another net.
    led_pin = f"{led_id}.anode"
    visited = {led_pin}
    stack = [led_pin]
    while stack:
        pin = stack.pop()
        for neighbour in adjacency[pin]:
            if neighbour not in visited:
                visited.add(neighbour)
                stack.append(neighbour)
        part_id = pin.split(".", 1)[0]
        if part_id in resistor_ids:
            return True
    return False


def _issue(rule: str, severity: str, pins: list[str], message: str, fix: str) -> dict:
    return {"rule": rule, "severity": severity, "pins": pins, "message": message, "fix": fix}
