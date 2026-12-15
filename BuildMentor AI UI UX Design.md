# BuildMentor AI: UI/UX Design Document

Version 0.1 (draft) · Companion to the PRD. Describes the experience, screens, components and visual system for the web app.

## 1. Design Goals

1. **Make a beginner feel guided, not lost.** One clear next action on every screen.
2. **Make electricity visible.** Voltage, current and connections are shown, labelled and explained.
3. **Teach while building.** Every generated choice has a why one tap away.
4. **Make safety obvious but not scary.** Warnings are specific and come with a fix.
5. **End with confidence.** The final stage prepares the learner to present.

## 2. Principles

- **Progressive disclosure:** show the essentials first; details on demand.
- **Plain language:** explain terms the first time they appear; avoid jargon-only labels.
- **Never colour alone:** voltage and severity use colour plus text and icon.
- **Always recoverable:** every step can be revisited; nothing is lost on refresh.
- **Calm by default:** motion is small and meaningful, and respects reduced-motion settings.

## 3. Users and Context

| User | Context | UX implications |
| --- | --- | --- |
| Aarav, first-year hardware beginner | Often on a laptop at a desk with parts, sometimes on a phone while wiring | Large readable text, step-by-step view, a phone-friendly build mode |
| Meera, final-year software student | Laptop, switching between the app and an editor | Copy buttons, clear phase structure, prompts ready to paste |
| Both | Nervous about viva or demo | Dedicated explain and practise area |

## 4. Information Architecture

```
Home (idea input, recent projects)
  |- New project
  |    |- Clarify (3 short questions)
  |    |- Generating (live progress)
  |- Project workspace
  |    |- Overview (summary, progress, next step)
  |    |- Hardware track
  |    |    |- Parts (BOM)
  |    |    |- Circuit 3D (with safety report)
  |    |    |- Code (firmware with explanations)
  |    |    |- Build guide (steps and checkpoints)
  |    |    |- What-if lab
  |    |- Software track
  |    |    |- Tech stack
  |    |    |- System design (architecture, APIs, schema)
  |    |    |- Phase plan and prompts
  |    |- Explain like an expert (script, concepts, viva practice)
  |    |- Export report
  |- AI agent (side panel on every project screen)
  |- Account and settings
```

## 5. Core User Flows

**Hardware**

1. Learner types an idea on Home and chooses Hardware (or the app suggests it).
2. The app asks up to three short questions: board, budget, experience.
3. A live progress view shows stages: planning, circuit, checking safety, writing code.
4. The workspace opens on Overview with a single highlighted next action: Review your parts.
5. Parts, then Circuit 3D, then Code, then Build guide, with the agent available throughout.
6. After the last step, the app invites the learner to Explain like an expert.

**Software**

1. Idea, then clarifying questions about users, platform and skills.
2. Tech stack with reasons, then system design, then phase plan with prompts.
3. Learner works through phases, marking checkpoints; agent helps with errors.
4. Explain like an expert.

## 6. Key Screens

### 6.1 Home

- Large text box: Describe what you want to build.
- Example chips: Automatic plant watering, Obstacle-avoiding robot, Online food ordering app.
- Track toggle: Hardware, Software, Not sure.
- Recent projects as cards with a progress ring.

### 6.2 Clarify

- One question per card with tappable answers and a free-text option.
- A Skip, use defaults link so the learner is never blocked.

### 6.3 Generating

- A vertical stage list with the current stage highlighted and a short description of what is happening.
- Content appears progressively (parts list first) so waiting feels productive.
- If a repair is needed, a calm message: Double-checking your wiring.

### 6.4 Project Overview

- Summary of the idea and the chosen approach in two or three sentences.
- Progress bar across the guided steps.
- A single primary button for the next step.
- Safety summary chip: for example 0 errors, 2 tips.

### 6.5 Parts (Bill of Materials)

- Table with image, name, quantity, approximate cost and role in the project.
- Substitutes shown in a collapsible row.
- I have this checkboxes that update the total cost.

### 6.6 Circuit 3D (signature screen)

```
+-------------------+--------------------------------+--------------------+
| Steps / layers    |         3D canvas              | Inspector / Agent  |
| - Power           |   board + breadboard + wires   | Selected: R1       |
| - Signals         |   voltage labels on wires      | Role, voltage,     |
| - Sensors         |   orbit, pan, zoom             | current, why       |
| - Show all        |                                | [Ask the agent]    |
+-------------------+--------------------------------+--------------------+
| Safety report: 0 errors, 2 tips        View: 3D | 2D schematic | Table   |
+----------------------------------------------------------------------------+
```

- **Interactions:** orbit, pan, zoom; click a part or pin to select; hover a wire to show its net and voltage; a Highlight this connection mode dims everything else.
- **Build-along mode:** the viewer steps through connections one at a time, synchronised with the build guide, highlighting the two pins to connect and showing a wire colour suggestion.
- **Voltage display:** each wire shows a label such as 5 V, 3.3 V or GND. Colours are supplemental: power warm, ground dark, signal cool. A legend is always visible.
- **Layers:** toggle power, ground, signals, sensors to reduce clutter.
- **Alternate views:** 2D schematic and a table of connections for accessibility and low-end devices.
- **Fallback:** if WebGL is unavailable or slow, default to the 2D and table views with a notice.

### 6.7 Code

- Left: firmware with line numbers. Right: explanation for the selected block.
- Buttons: Copy, Download sketch, Explain this line, Compile status badge.
- Pins used in code link back to the 3D view.

### 6.8 Build Guide

- Stepper with one step in focus: what to do, what you need, what you should see.
- Each step ends with a checkpoint: a short check the learner confirms before moving on.
- Buttons: Done, Something looks different, Ask the agent.
- Phone-friendly layout with large touch targets for use at the workbench.

### 6.9 What-if Lab

- Scenario cards: Sensor reads 0, Wrong voltage, Loose wire, Short circuit.
- Selecting a card highlights the affected part in 3D and shows what would happen, how to spot it and how to fix it.
- A free-text box: Ask your own what-if, answered by the agent.

### 6.10 Software Screens

- **Tech stack:** cards per layer (frontend, backend, database, hosting) with a Why this one and Alternatives toggle.
- **System design:** interactive architecture diagram; clicking a node shows its responsibilities. Tabs for API list and database schema.
- **Phase plan:** vertical timeline of phases; each phase lists tasks, a ready-to-copy personalised prompt and a checkpoint.

### 6.11 AI Agent Panel

- A side panel (bottom sheet on mobile) available on every project screen.
- Shows context: You are on Step 4: Connect the soil sensor.
- Suggested questions based on the screen: Why is a resistor needed here?
- Responses stream; code and pin references are clickable and highlight in the main view.
- Feedback buttons on every answer: Helpful, Wrong, Unsafe.

### 6.12 Explain Like an Expert

- **Script:** a two to three minute walkthrough with sections: problem, approach, how it works, results, limitations, future scope.
- **Concepts:** flashcards for the ideas the learner should be able to explain.
- **Viva practice:** the agent asks a question, the learner types or speaks an answer, and gets a score with a better version of the answer.
- **Export:** a one-page project summary and a printable viva sheet.

## 7. Visual System

**Colour tokens**

| Token | Value | Use |
| --- | --- | --- |
| Navy 900 | #0B1F3A | Primary dark surfaces, headings |
| Teal 500 | #14B8A6 | Primary actions, active states |
| Amber 500 | #F59E0B | Highlights, tips |
| Slate 50 | #F4F7FA | Page background (light mode) |
| Slate 600 | #64748B | Secondary text |
| Red 400 | #F87171 | Errors |
| Green 400 | #34D399 | Success |

Both light and dark themes are supported; contrast is checked for each pairing.

**Typography:** a clean sans-serif for interface text, a monospace for code and pin names. Body text 16 px minimum on desktop; line height around 1.5.

**Spacing and shape:** 8 px spacing grid, 8 to 12 px corner radius on cards, subtle borders instead of heavy shadows.

**Iconography:** a single outline icon set; icons always paired with text for safety states.

**Voltage legend (3D and 2D):**

| Signal | Label example | Style |
| --- | --- | --- |
| 5 V power | 5 V | Warm colour, solid wire |
| 3.3 V power | 3.3 V | Warm colour, dashed wire |
| Ground | GND | Dark wire |
| Digital signal | D13 | Cool colour |
| Analog signal | A0 | Cool colour, dotted wire |

## 8. Component Library

| Component | Notes |
| --- | --- |
| Idea input | Auto-growing text area, example chips, track toggle |
| Stage tracker | Vertical list with states: waiting, active, done, repaired |
| Part card | Image, name, qty, cost, role, I have this checkbox |
| 3D canvas | Orbit controls, selection outline, labels, layer toggles |
| Inspector | Tabbed: Overview, Electrical, Datasheet notes, Ask |
| Safety badge | Error, Warning, Tip, with an icon and a count; expands into a list with fixes |
| Stepper | Numbered, collapsible, checkpoint confirmation |
| Code panel | Line numbers, block highlight, explanation sidebar |
| Agent panel | Context header, suggested questions, streaming messages, feedback |
| Diagram | Zoomable node graph for architecture |
| Quiz card | Question, answer box, score, model answer |

## 9. States and Edge Cases

| Situation | Experience |
| --- | --- |
| Empty home | Example ideas and a short how-it-works strip |
| Generation slow | Progress stages, parts list shown first, option to leave and return |
| Generation failed | Plain explanation, Try again, or Use a simpler template |
| Safety error in circuit | Banner at top of Circuit 3D with the specific issue and fix; build guide is blocked until resolved |
| Offline or poor connection | Saved steps remain readable; agent shows a retry notice |
| WebGL unavailable | 2D schematic and table view with a notice |
| Unsafe request to the agent | Polite refusal with a safe alternative and a pointer to supervised help |

## 10. Content and Tone

- Friendly, concrete and encouraging; no condescension.
- Prefer you and let us over passive voice.
- Explain the reason with every warning. Example: This LED needs a resistor. Without one, too much current flows and the LED can burn out. Add a 220 ohm resistor in series.
- Avoid fear language; focus on what to do next.

## 11. Accessibility

- WCAG 2.1 AA colour contrast and focus indicators.
- Full keyboard navigation, including part selection in the 3D inspector through the table view.
- Screen reader labels for wires and pins in the connections table.
- Respect reduced-motion settings; pause 3D auto-rotation by default.
- Captions and transcripts if audio or video explainers are added later.

## 12. Responsive Behaviour

| Breakpoint | Layout |
| --- | --- |
| Desktop (1200 px and up) | Three panels: steps, canvas, inspector or agent |
| Tablet | Canvas with a collapsible side drawer |
| Mobile | Single column; build guide first, 3D view as a full-screen mode, agent as a bottom sheet |

## 13. Usability Testing Plan

1. Test with 5 beginners on the plant watering project using a think-aloud protocol.
2. Tasks: describe the idea, find which pin the sensor connects to, spot and fix a wrong connection in a what-if, ask the agent a doubt, explain the project aloud.
3. Measure task completion, time on task, errors and confidence ratings before and after.
4. Review findings weekly and update the design before each release.

## 14. Open Design Questions

- Should build-along mode support voice guidance for hands-free wiring?
- Is a camera-based wiring check worth prototyping early?
- How much 3D realism is needed versus a simplified schematic style?
