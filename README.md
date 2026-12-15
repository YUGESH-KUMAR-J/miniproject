# BuildMentor AI

A local-first MVP for turning beginner hardware and software ideas into guided, saved project plans. It includes a React workspace, a FastAPI API, SQLite persistence, a curated starter component catalog, and deterministic checks for a small low-voltage circuit.

## Run locally (Windows)

Requirements: Python 3.10+ and Node.js 20+.

1. Copy `.env.example` to `.env` in the workspace root and add your OpenRouter API key:

   ```text
   OPENROUTER_API_KEY=your_openrouter_api_key
   ```

   The configured model is `nvidia/nemotron-3-ultra-550b-a55b:free`. Keep the key in `.env`; it is read only by the backend and must never be added to frontend code.

2. Start the API in PowerShell:

   ```powershell
   cd "D:\mini project cum unisys\backend"
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   uvicorn app.main:app --reload
   ```

3. In a second PowerShell window, start the web app:

   ```powershell
   cd "D:\mini project cum unisys\frontend"
   npm install
   npm run dev
   ```

4. Open `http://localhost:5173`. The API runs at `http://localhost:8000`; interactive API documentation is at `http://localhost:8000/docs`.

The database is created automatically at `backend/data/buildmentor.sqlite3`. Set `BUILDMENTOR_DB` to use another SQLite file. The project list and step progress persist across refreshes.

## Included in this MVP

- OpenRouter-generated hardware project plans with a curated catalog, deterministic circuit checks, wiring map, build guide, firmware, and project-specific what-if scenarios.
- OpenRouter-generated software plans with a recommended stack, architecture, APIs, schema, phases, and personalised prompts.
- Local project persistence, step progress, project-aware AI mentor responses, feedback capture, viva practice, and Markdown report download.
- Keyboard-friendly controls, responsive layouts, and reduced-motion support.

## Deliberate MVP limits

- Plan generation, mentor answers, and what-if responses require a valid OpenRouter API key and network access. The key is never sent to the browser.
- The electrical rules are a small learning aid, not a complete electrical safety validator. The displayed schematic is illustrative, not a physical breadboard layout. Verify each component datasheet and ask a qualified instructor to review a real build.
- Hardware generation is constrained to the curated catalog in `backend/app/catalog.py`, which includes an HC-SR501 PIR motion sensor; ideas requiring other unsupported parts need a suitable catalog addition before those designs can be validated.
- Firmware is not compiled or uploaded by this app. PDF, account sign-in, cloud sync, production authorization, Postgres/Redis, and deployment infrastructure are not included.
- The app is designed for local demonstration, not production use with multiple users or sensitive project data. User ideas are sent to OpenRouter to generate plans and mentor responses.

## Check the implementation

From `backend`:

```powershell
python -m pytest
```

From `frontend`:

```powershell
npm run build
```
