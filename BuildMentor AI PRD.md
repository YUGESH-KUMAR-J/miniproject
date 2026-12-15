# BuildMentor AI: Product Requirements Document (PRD)

Version 0.1 (draft) · Audience: product, design, engineering

## 1. Summary

BuildMentor AI is a web platform that takes a beginner's project idea and returns a complete, personalised, guided path to build it, then coaches the learner to explain it like an expert. It supports two tracks: **hardware** (embedded systems and IoT) and **software** (web and app projects). An AI agent is available at every step to clear doubts, diagnose faults and answer what-if questions.

## 2. Problem

- Beginners do not know which components or technologies suit their idea.
- They cannot design circuits or system architecture on their own.
- Wiring and configuration mistakes are common and can damage parts.
- Tutorials and videos are generic and rarely match the student's own idea.
- Students can build something yet struggle to explain it in a viva, demo or interview.

## 3. Goals and Non-Goals

**Goals**

1. Turn a plain-language idea into a full build plan in minutes.
2. Make hardware builds safer by checking voltage, current and wiring before the learner touches a component.
3. Teach the why behind every choice, not only the what.
4. Resolve most learner doubts in context without a human mentor.
5. Prepare the learner to present and defend the project.

**Non-goals (v1)**

- PCB layout, Gerber export or manufacturing.
- A general-purpose code editor or IDE replacement.
- Parts marketplace or purchasing.
- Mains-voltage or high-power projects. v1 is limited to low-voltage projects (up to 12 V DC) for safety.
- Full electrical simulation of every board (see Scope).

## 4. Users

| Persona | Description | Main need |
| --- | --- | --- |
| Aarav, first-year engineering student | Has a mini-project due, has never used a breadboard | Know what to buy, how to wire it, and get code that works |
| Meera, final-year CS student | Needs a major project with sound architecture | Pick a stack, design the system, build in phases, defend it |
| Instructor (secondary) | Guides many students | See progress and spot stuck students (post-MVP) |

## 5. User Stories

**Hardware**

- As a student, I enter an idea such as automatic plant watering system and get a parts list with quantities and specs.
- As a student, I see which pin connects to what, and the voltage on every wire, in a 3D view I can rotate.
- As a student, I get firmware I can upload, with each block explained.
- As a student, I am warned before a wrong connection could damage a part.
- As a student, I can ask what happens if the sensor reads 0 and see the outcome and the fix.

**Software**

- As a student, I enter an idea such as online food ordering app and get a recommended stack with reasons.
- As a student, I get architecture, API list and database schema for my idea.
- As a student, I get prompts and code scaffolds personalised to my project, one phase at a time.

**Common**

- As a learner, I can ask the AI agent a doubt at any step and get an answer tied to my current step.
- As a learner, I can practise a viva with model answers and feedback.
- As a learner, I can export my project as a report.

## 6. Scope

**MVP**

- Hardware boards: Arduino Uno/Nano and ESP32 dev boards.
- Component library of about 40 common parts: LEDs, resistors, buttons, potentiometer, buzzer, LDR, DHT11/DHT22, HC-SR04, soil moisture sensor, relay module, servo, I2C OLED/LCD, L298N motor driver and similar.
- Software track: web application projects (React-style frontend, Python or Node backend, SQL database).
- AI doubt agent and Explain Like an Expert module for both tracks.
- Accounts, saved projects, progress tracking, PDF report export.

**Later**

- STM32 and Raspberry Pi, mobile app stacks, ML projects.
- Instructor dashboard, classroom mode, community templates.
- Hindi and other Indian languages.
- AR overlay for live wiring checks through the phone camera.

## 7. Functional Requirements

Priority: P0 must have for MVP, P1 should have, P2 later.

### 7.1 Hardware track

| ID | Requirement | Priority |
| --- | --- | --- |
| HW-1 | Accept an idea in free text; ask up to 3 clarifying questions if needed (budget, board, skill level) | P0 |
| HW-2 | Generate a bill of materials: part, spec, quantity, approximate cost, substitutes | P0 |
| HW-3 | Generate a circuit: components, pin mapping, nets, voltage and current per connection, power budget | P0 |
| HW-4 | Run a deterministic safety check on every circuit (over-voltage, missing current-limiting resistor, pin current limits, missing common ground, logic-level mismatch) and show the warnings | P0 |
| HW-5 | Interactive 3D circuit view: rotate, zoom, select a part or pin, see its voltage and role | P0 |
| HW-6 | Generate C/C++ firmware that compiles for the chosen board, with block-level explanations | P0 |
| HW-7 | Guided build: ordered steps with a checkpoint and expected result after each | P0 |
| HW-8 | What-if scenarios (sensor failure, wrong voltage, loose wire, short) with explained outcome and fix | P1 |
| HW-9 | Troubleshooting mode: learner describes a symptom and the agent walks through a diagnosis | P0 |

### 7.2 Software track

| ID | Requirement | Priority |
| --- | --- | --- |
| SW-1 | Accept an idea; ask clarifying questions (users, scale, platform, team skills) | P0 |
| SW-2 | Recommend a tech stack with a justification and alternatives for each layer | P0 |
| SW-3 | Generate system design: architecture, modules, API list, database schema | P0 |
| SW-4 | Generate personalised prompts the learner can use at each phase | P0 |
| SW-5 | Phase-by-phase build plan with checkpoints (setup, data, API, UI, testing, deployment) | P0 |
| SW-6 | Downloadable code scaffold for the chosen stack | P1 |

### 7.3 Common

| ID | Requirement | Priority |
| --- | --- | --- |
| C-1 | Sign up, sign in, save and resume projects | P0 |
| C-2 | AI doubt agent aware of the current project and step; streaming answers; grounded in the project's plan | P0 |
| C-3 | Explain Like an Expert: walkthrough script, key concepts, design justifications, viva questions with model answers, limitations, future scope | P0 |
| C-4 | Progress tracking per step | P0 |
| C-5 | Export project report (PDF) | P1 |
| C-6 | In-product feedback on any generated output (helpful, wrong, unsafe) | P0 |
| C-7 | Viva practice: agent asks questions, learner answers, agent scores and gives feedback | P1 |

## 8. Non-Functional Requirements

- **Safety:** Hardware outputs must pass the deterministic validator before they are shown. The product must never suggest mains-voltage wiring in v1.
- **Performance:** Streaming of first plan content begins within 3 s; a full hardware plan completes within 30 s at p95; the 3D view holds 30 fps on a mid-range laptop.
- **Accuracy:** Pin mappings and electrical limits come from the component database, not from free model output.
- **Accessibility:** WCAG 2.1 AA; voltage information is never conveyed by colour alone.
- **Privacy:** Project data is private by default; users can delete their account and data.
- **Availability:** 99.5% monthly for the web app.
- **Localisation:** English at launch; all text externalised for later languages.

## 9. Key User Flows

1. **Hardware:** Idea → clarifying questions → plan overview (BOM, power budget) → 3D circuit with safety report → firmware → guided build with checkpoints → agent for doubts and what-ifs → Explain Like an Expert.
2. **Software:** Idea → clarifying questions → tech stack → system design → phase plan with prompts → build with agent support → Explain Like an Expert.

## 10. Success Metrics

Targets are placeholders to be set after a pilot with real students.

| Metric | Definition | Initial target |
| --- | --- | --- |
| Plan completion | Share of started ideas that produce a full plan | 85% |
| Build completion | Share of plans where all steps are marked done | 40% |
| Self-serve resolution | Doubts resolved without leaving the product (thumbs-up or no repeat question within 5 min) | 75% |
| Safety escapes | Reported unsafe or damaging suggestions per 1,000 hardware plans | Below 1 |
| Viva readiness | Learner self-rating after Explain Like an Expert | 4 of 5 or higher |

## 11. Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Model invents wrong pins or ratings | Damaged parts, lost trust | Constrain output to a component database; deterministic validator; compile check |
| Learner follows instructions unsafely | Injury or damage | Low-voltage scope; clear warnings; no mains projects |
| Generic or repetitive plans | Low perceived value | Clarifying questions; personalise by skill level and constraints |
| Heavy 3D on low-end devices | Poor experience | Low-poly assets, quality toggle, 2D fallback |
| Model usage cost | Unsustainable economics | Caching, smaller models for simple steps, per-user limits |
| Over-reliance on the tool | Weak learning outcomes | Why-explanations, quizzes, viva practice |

## 12. Assumptions and Dependencies

- Learners have a laptop or phone and access to basic parts or a simulator.
- A large language model API with tool use and streaming is available.
- Component data (pinouts, ratings) is curated by the team for the MVP library.

## 13. Release Plan

| Phase | Outcome |
| --- | --- |
| Phase 0: Prototype | Idea to BOM and pin map for 3 reference projects |
| Phase 1: Hardware MVP | Validator, 3D viewer, firmware compile, agent |
| Phase 2: Software MVP | Stack, system design, phase plan, prompts |
| Phase 3: Pilot | Run with a class, measure the metrics, fix top issues |
| Phase 4: Launch | Public release with accounts and export |

## 14. Open Questions

- Which boards must be supported on day one beyond Uno and ESP32?
- Will the product be free, freemium or sold to colleges?
- Is an offline or low-bandwidth mode needed for hostel connectivity?
- How much in-browser simulation is required versus guidance for real hardware?
