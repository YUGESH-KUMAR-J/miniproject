import { lazy, Suspense, useEffect, useState } from "react";
import type { CSSProperties, FormEvent } from "react";

const CircuitScene = lazy(() => import("./CircuitScene"));

const API = import.meta.env.VITE_API_URL ?? "http://localhost:8000/api";

type Track = "hardware" | "software";
type TrackPreference = Track | "";
type StepStatus = "todo" | "in_progress" | "done" | "skipped";
type PlanStep = { title: string; body: string; checkpoint: string };
type Project = {
  id: string;
  title: string;
  idea: string;
  track: Track;
  board: string | null;
  created_at: string;
  progress: StepStatus[];
  progress_percent: number;
  plan: {
    summary: string;
    bom?: { component_id: string; name: string; qty: number; cost: number; role: string; voltage: string; substitutes: string[] }[];
    total_cost?: number;
    budget?: number;
    power_budget?: { supply: string; estimated_current_ma: number; notes: string[] };
    circuit?: { parts: { id: string; catalog_id: string }[]; nets: { id: string; label: string; pins: string[]; signal: string; nominal_v: number }[] };
    safety?: { rule: string; severity: string; message: string; fix: string }[];
    firmware?: { source: string; explanations: { lines: string; text: string }[] };
    stack?: { layer: string; choice: string; reason: string; alternative: string }[];
    architecture?: { name: string; detail: string }[];
    apis?: { method: string; path: string; purpose: string }[];
    schema?: { name: string; fields: string }[];
    phases?: { title: string; body: string; prompt: string; checkpoint: string }[];
    steps: PlanStep[];
    whatifs?: { title: string; outcome: string; fix: string }[];
    explain: { script: string; concepts: { name: string; detail: string }[]; viva: { question: string; answer: string }[]; limitations: string; future_scope: string };
  };
};
type Tab = "Overview" | "Parts & circuit" | "Build guide" | "Code & design" | "What-if lab" | "Explain";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.detail ?? `Request failed (${response.status})`);
  }
  return response.json() as Promise<T>;
}

export default function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [tab, setTab] = useState<Tab>("Overview");
  const [createOpen, setCreateOpen] = useState(false);
  const [idea, setIdea] = useState("");
  const [track, setTrack] = useState<TrackPreference>("");
  const [board, setBoard] = useState("");
  const [budget, setBudget] = useState("");
  const [skill, setSkill] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const loadProjects = async () => {
    setLoading(true);
    try {
      setProjects(await request<Project[]>("/projects"));
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load projects.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadProjects(); }, []);

  const createProject = async (event: FormEvent) => {
    event.preventDefault();
    setCreating(true);
    setError("");
    try {
      const created = await request<Project>("/projects", {
        method: "POST",
        body: JSON.stringify({
          idea: idea.trim(),
          ...(track ? { track } : {}),
          ...(track === "hardware" && board ? { board } : {}),
          ...(budget ? { budget: Number(budget) } : {}),
          ...(skill ? { skill } : {}),
        }),
      });
      setProjects((current) => [created, ...current]);
      setProject(created);
      setTab("Overview");
      setCreateOpen(false);
      setIdea("");
      setTrack("");
      setBoard("");
      setBudget("");
      setSkill("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create project.");
    } finally {
      setCreating(false);
    }
  };

  const updateStep = async (index: number, status: StepStatus) => {
    if (!project) return;
    try {
      const updated = await request<Project>(`/projects/${project.id}/steps/${index}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setProject(updated);
      setProjects((items) => items.map((item) => item.id === updated.id ? updated : item));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update this step.");
    }
  };

  if (project) {
    return (
      <>
        <Workspace
          project={project}
          tab={tab}
          setTab={setTab}
          onBack={() => { setProject(null); void loadProjects(); }}
          onStepUpdate={updateStep}
          showError={setError}
        />
        {error && <Toast message={error} onClose={() => setError("")} />}
      </>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar onHome={() => setProject(null)} projects={projects} onOpen={setProject} />
      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-sep">/</span><strong>Home</strong></div>
          <div className="topbar-right"><span className="local-pill"><i /> Local workspace</span><button className="avatar" aria-label="Profile">Y</button></div>
        </header>
        <section className="home-content">
          <div className="welcome-row">
            <div>
              <span className="eyebrow"><span className="sparkle">✳</span> YOUR PROJECT STUDIO</span>
              <h1>Big idea? Let’s make<br />it <span className="serif-accent">buildable.</span></h1>
              <p className="welcome-copy">A thoughtful guide from your first sketch to a project you’re proud to explain.</p>
            </div>
            <div className="welcome-art" aria-hidden="true">
              <div className="orbit orbit-one" /><div className="orbit orbit-two" />
              <div className="art-sun">✳</div><div className="art-card"><span>IDEA →</span><b>something<br />real.</b><i>✦</i></div>
              <span className="art-dot dot-one" /><span className="art-dot dot-two" />
            </div>
          </div>
          {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError("")}>Dismiss</button></div>}
          <section className="idea-card">
            <label htmlFor="idea-input">What would you like to build?</label>
            <textarea id="idea-input" value={idea} onChange={(event) => setIdea(event.target.value)} placeholder="Describe the project you have in mind…" />
            <div className="idea-card-bottom">
              <div className="track-select">
                <button className={track === "hardware" ? "track-choice selected" : "track-choice"} onClick={() => setTrack("hardware")}><span>⌁</span> Hardware</button>
                <button className={track === "software" ? "track-choice selected" : "track-choice"} onClick={() => setTrack("software")}><span>⌘</span> Software</button>
                <button className={track === "" ? "track-choice selected" : "track-choice"} onClick={() => setTrack("")}><span>✳</span> AI decides</button>
              </div>
              <button className="button-primary" disabled={idea.trim().length < 8} onClick={() => setCreateOpen(true)}>Generate with AI <span>↗</span></button>
            </div>
          </section>
          <div className="ai-note"><span>✳</span> Describe your own project; the AI will build a fresh plan from your idea.</div>
          <section className="projects-section">
            <div className="section-heading"><div><span className="section-label">YOUR WORKBENCH</span><h2>Projects in progress <span className="count-badge">{projects.length}</span></h2></div><button className="text-button" onClick={() => setCreateOpen(true)}>＋ New project</button></div>
            {loading ? <div className="loading-line">Getting your workbench ready…</div> : projects.length === 0 ? (
              <div className="empty-projects"><div className="empty-mark">✦</div><div><strong>Your first project starts here.</strong><p>Choose an idea above and we’ll turn it into a clear, step-by-step plan.</p></div><button className="button-outline" onClick={() => setCreateOpen(true)}>Start a project <span>→</span></button></div>
            ) : <div className="project-grid">{projects.map((item) => <ProjectCard key={item.id} project={item} onClick={() => { setProject(item); setTab("Overview"); }} />)}</div>}
          </section>
          <footer className="home-footer"><span>Designed for curious minds.</span><span>Build slowly. Learn deeply. <b>✳</b></span></footer>
        </section>
      </main>
      {createOpen && <CreateDialog idea={idea} setIdea={setIdea} track={track} setTrack={setTrack} board={board} setBoard={setBoard} budget={budget} setBudget={setBudget} skill={skill} setSkill={setSkill} busy={creating} onClose={() => setCreateOpen(false)} onSubmit={createProject} />}
      {error && !createOpen && <Toast message={error} onClose={() => setError("")} />}
    </div>
  );
}

function Sidebar({ onHome, projects, onOpen }: { onHome: () => void; projects: Project[]; onOpen: (project: Project) => void }) {
  return <aside className="sidebar">
    <button className="brand" onClick={onHome}><span className="brand-mark">b<span>✳</span></span><span>buildmentor<small>AI PROJECT STUDIO</small></span></button>
    <div className="side-label">YOUR SPACE</div>
    <button className="side-link active" onClick={onHome}><span className="side-icon">⌂</span> Home <span className="side-active-dot" /></button>
    <button className="side-link" onClick={onHome}><span className="side-icon">▦</span> My projects <span className="side-counter">{projects.length}</span></button>
    <div className="side-label side-project-label">RECENT PROJECTS</div>
    {projects.slice(0, 4).map((item) => <button key={item.id} className="recent-link" onClick={() => onOpen(item)}><span className={`recent-dot ${item.track}`} />{item.title}</button>)}
    <div className="sidebar-bottom">
      <div className="mentor-mini"><span className="mentor-spark">✳</span><strong>Your AI project<br />mentor.</strong><p>Generated answers use your saved project details.</p><span className="mentor-status">API key stays on this backend</span></div>
      <button className="side-link muted"><span className="side-icon">⚙</span> Settings</button>
      <div className="profile-line"><span className="profile-avatar">L</span><span><b>Local workspace</b><small>Saved on this device</small></span><span className="profile-dots">···</span></div>
    </div>
  </aside>;
}

function ProjectCard({ project, onClick }: { project: Project; onClick: () => void }) {
  return <button className="project-card" onClick={onClick}>
    <div className={`project-card-art ${project.track}`}><span className="card-track">{project.track === "hardware" ? "HARDWARE" : "SOFTWARE"}</span><span className="card-art-icon">{project.track === "hardware" ? "⌁" : "⌘"}</span><span className="card-arrow">↗</span></div>
    <div className="project-card-body"><div className="card-date">{new Date(project.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} <span>·</span> {project.track === "hardware" ? "Hardware" : "Software"}</div><h3>{project.title}</h3><p>{project.plan.summary}</p><div className="progress-meta"><span>{project.progress_percent}% complete</span><span>{project.progress.filter((value) => value === "done").length}/{project.progress.length} steps</span></div><div className="progress-track"><span style={{ width: `${project.progress_percent}%` }} /></div></div>
  </button>;
}

function CreateDialog({ idea, setIdea, track, setTrack, board, setBoard, budget, setBudget, skill, setSkill, busy, onClose, onSubmit }: {
  idea: string; setIdea: (value: string) => void; track: TrackPreference; setTrack: (value: TrackPreference) => void; board: string; setBoard: (value: string) => void; budget: string; setBudget: (value: string) => void; skill: string; setSkill: (value: string) => void; busy: boolean; onClose: () => void; onSubmit: (event: FormEvent) => void;
}) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><form className="create-dialog" onSubmit={onSubmit}>
    <button type="button" className="modal-close" onClick={onClose} aria-label="Close">×</button>
    <span className="eyebrow"><span className="sparkle">✳</span> LET’S GET STARTED</span>
    <h2>Tell us what’s<br /><span className="serif-accent">on your mind.</span></h2>
    <p className="dialog-intro">We’ll shape your idea into a practical plan you can follow, one step at a time.</p>
    <label className="field-label" htmlFor="dialog-idea">YOUR IDEA</label>
    <textarea id="dialog-idea" required minLength={8} maxLength={500} value={idea} onChange={(event) => setIdea(event.target.value)} placeholder="What are you hoping to make?" />
    <span className="field-label track-label">CHOOSE YOUR PATH</span>
    <div className="dialog-track-options">
      <button type="button" className={track === "" ? "dialog-track active" : "dialog-track"} onClick={() => setTrack("")}><span>✳</span><b>Let AI choose</b><small>Decide from my idea</small></button>
      <button type="button" className={track === "hardware" ? "dialog-track active" : "dialog-track"} onClick={() => setTrack("hardware")}><span>⌁</span><b>Hardware</b><small>Circuits, sensors & things</small></button>
      <button type="button" className={track === "software" ? "dialog-track active" : "dialog-track"} onClick={() => setTrack("software")}><span>⌘</span><b>Software</b><small>Apps, sites & systems</small></button>
    </div>
    <div className="form-row">
      {track === "hardware" && <label><span className="field-label">BOARD PREFERENCE (OPTIONAL)</span><select value={board} onChange={(event) => setBoard(event.target.value)}><option value="">Let AI choose</option><option value="arduino_uno">Arduino Uno</option><option value="esp32_devkit">ESP32 DevKit</option></select></label>}
      <label><span className="field-label">EXPERIENCE (OPTIONAL)</span><select value={skill} onChange={(event) => setSkill(event.target.value)}><option value="">Let AI adapt</option><option value="beginner">Just starting</option><option value="intermediate">A little experience</option><option value="advanced">Comfortable building</option></select></label>
      {track === "hardware" && <label><span className="field-label">BUDGET IN ₹ (OPTIONAL)</span><input type="number" min="0" max="100000" value={budget} onChange={(event) => setBudget(event.target.value)} placeholder="Optional" /></label>}
    </div>
    <button className="button-primary dialog-submit" disabled={busy || idea.trim().length < 8}>{busy ? "Putting your plan together…" : "Create my project plan"} <span>↗</span></button>
    <p className="privacy-note">✦ Saved to this local workspace. No account needed.</p>
  </form></div>;
}

function Workspace({ project, tab, setTab, onBack, onStepUpdate, showError }: {
  project: Project; tab: Tab; setTab: (tab: Tab) => void; onBack: () => void; onStepUpdate: (index: number, status: StepStatus) => void; showError: (message: string) => void;
}) {
  const tabs: Tab[] = ["Overview", ...(project.track === "hardware" ? ["Parts & circuit" as Tab] : []), "Build guide", "Code & design", ...(project.track === "hardware" ? ["What-if lab" as Tab] : []), "Explain"];
  const nextStep = project.plan.steps.findIndex((_, index) => project.progress[index] !== "done");
  return <div className="workspace-shell">
    <header className="workspace-topbar"><button className="back-button" onClick={onBack}>← <span>Workbench</span></button><span className="crumb-sep">/</span><strong>{project.title}</strong><span className="workspace-spacer" /><span className="local-pill"><i /> Local workspace</span><button className="avatar" aria-label="Profile">Y</button></header>
    <div className="workspace-title-row"><div><span className={`track-kicker ${project.track}`}>{project.track === "hardware" ? "⌁ HARDWARE PROJECT" : "⌘ SOFTWARE PROJECT"}</span><h1>{project.title}</h1><p>{project.plan.summary}</p></div><button className="button-outline" onClick={() => { setTab("Explain"); }}>✦ Get presentation-ready</button></div>
    <nav className="project-tabs" aria-label="Project sections">{tabs.map((item) => <button key={item} className={tab === item ? "project-tab active" : "project-tab"} onClick={() => setTab(item)}>{item}</button>)}</nav>
    <div className="workspace-layout">
      <main className="workspace-main">
        {tab === "Overview" && <Overview project={project} nextStep={nextStep} setTab={setTab} />}
        {tab === "Parts & circuit" && <CircuitView project={project} />}
        {tab === "Build guide" && <BuildGuide project={project} onStepUpdate={onStepUpdate} />}
        {tab === "Code & design" && <DesignView project={project} showError={showError} />}
        {tab === "What-if lab" && <WhatIf project={project} showError={showError} />}
        {tab === "Explain" && <ExplainView project={project} showError={showError} />}
      </main>
      <MentorPanel project={project} showError={showError} />
    </div>
    <footer className="workspace-footer"><span>BuildMentor <b>✳</b></span><span>OpenRouter AI · Verify technical details before building</span></footer>
  </div>;
}

function Overview({ project, nextStep, setTab }: { project: Project; nextStep: number; setTab: (tab: Tab) => void }) {
  const completed = project.progress.filter((status) => status === "done").length;
  const safetyErrors = project.plan.safety?.filter((item) => item.severity === "error").length ?? 0;
  return <div className="view-content">
    <div className="overview-welcome"><div><span className="eyebrow">YOUR PROJECT, AT A GLANCE</span><h2>A good build starts<br />with <span className="serif-accent">one small step.</span></h2><p>{project.plan.summary}</p><button className="button-primary" onClick={() => setTab("Build guide")}>{nextStep < 0 ? "Review your build" : `Continue: ${project.plan.steps[nextStep]?.title}`} <span>→</span></button></div><div className="overview-progress"><div className="progress-ring" style={{ "--progress": `${project.progress_percent}%` } as CSSProperties}><span>{project.progress_percent}<small>%</small></span></div><b>Little by little.</b><span>{completed} of {project.progress.length} steps done</span></div></div>
    <div className="metric-row">
      <div className="metric-card"><span className="metric-icon teal">⌁</span><span className="metric-caption">{project.track === "hardware" ? "PARTS ESTIMATE" : "BUILD PHASES"}</span><strong>{project.track === "hardware" ? `₹${project.plan.total_cost ?? 0}` : project.plan.phases?.length ?? 0}</strong><small>{project.track === "hardware" ? `${project.plan.bom?.length ?? 0} items in your kit` : "phases to your first release"}</small></div>
      <div className="metric-card"><span className="metric-icon amber">✳</span><span className="metric-caption">SAFETY CHECK</span><strong>{project.track === "hardware" ? (safetyErrors ? `${safetyErrors} to review` : "Looking good") : "Thoughtful by design"}</strong><small>{project.track === "hardware" ? "MVP rules checked your circuit" : "Build in small, testable steps"}</small></div>
      <div className="metric-card"><span className="metric-icon lavender">◷</span><span className="metric-caption">YOUR NEXT STEP</span><strong className="next-metric">{project.plan.steps[nextStep]?.title ?? "All steps complete"}</strong><small>{nextStep >= 0 ? `Step ${nextStep + 1} of ${project.plan.steps.length}` : "Great work finishing your guide"}</small></div>
    </div>
    <div className="section-heading overview-heading"><div><span className="section-label">THE ROAD AHEAD</span><h2>Your build path</h2></div><button className="text-button" onClick={() => setTab("Build guide")}>See all steps →</button></div>
    <div className="roadmap">{project.plan.steps.slice(0, 4).map((step, index) => <div className="roadmap-item" key={step.title}><span className={`roadmap-node ${project.progress[index]}`}>{project.progress[index] === "done" ? "✓" : String(index + 1).padStart(2, "0")}</span><div><b>{step.title}</b><p>{step.body}</p></div><span className="roadmap-status">{project.progress[index] === "done" ? "DONE" : project.progress[index] === "in_progress" ? "IN PROGRESS" : "UP NEXT"}</span></div>)}</div>
  </div>;
}

function CircuitView({ project }: { project: Project }) {
  const [selectedNet, setSelectedNet] = useState<string | null>(null);
  const nets = project.plan.circuit?.nets ?? [];
  const safe = (project.plan.safety ?? []).filter((item) => item.severity !== "info");
  const overBudget = project.plan.budget !== undefined
    && project.plan.budget !== null
    && project.plan.total_cost !== undefined
    && project.plan.total_cost > project.plan.budget;
  return <div className="view-content">
    <div className="section-heading page-heading"><div><span className="section-label">HARDWARE WORKSPACE</span><h2>Parts & circuit</h2><p>Every connection, named and explained. Select a row to trace a net.</p></div><span className={`safety-status ${safe.some((issue) => issue.severity === "error") ? "warning" : "good"}`}>● {safe.some((issue) => issue.severity === "error") ? `${safe.length} items to review` : "MVP rules checked"}</span></div>
    {overBudget && <div className="budget-notice"><span>₹</span><p>The estimated parts total (₹{project.plan.total_cost}) is above your ₹{project.plan.budget} budget. Review the parts and choose suitable alternatives before buying.</p></div>}
    {safe.length > 0 && <div className="safety-notice"><span>✳</span><div><b>Before you power up</b>{safe.map((issue) => <p key={issue.rule}>{issue.message} <strong>{issue.fix}</strong></p>)}</div></div>}
    <div className="circuit-panel">
      <div className="panel-title"><div><span className="section-label">3D HARDWARE VIEW</span><h3>Board, breadboard & live wires</h3></div><span className="schematic-badge">INTERACTIVE 3D</span></div>
      <Suspense fallback={<div className="scene-loading">Preparing the 3D board and components…</div>}>
        <CircuitScene
          selectedNet={selectedNet}
          onSelectNet={setSelectedNet}
          nets={nets}
          parts={project.plan.circuit?.parts ?? []}
          bom={project.plan.bom ?? []}
        />
      </Suspense>
      <div className="legend-row"><span><i className="legend-dot power" /> Power</span><span><i className="legend-dot ground" /> Ground</span><span><i className="legend-dot signal" /> Signal with animated pulse</span><span className="scene-accuracy-note">Visual wiring preview · not to scale</span></div>
    </div>
    <div className="panel-title connection-heading"><div><span className="section-label">REFERENCE TABLE</span><h3>Connections to make</h3></div><span>{nets.length} nets</span></div>
    <div className="connections-table"><div className="table-head"><span>NET</span><span>CONNECT THESE PINS</span><span>VOLTAGE</span><span>SIGNAL</span></div>{nets.map((net) => <button className={`connection-row ${selectedNet === net.id ? "selected" : ""}`} key={net.id} onClick={() => setSelectedNet(selectedNet === net.id ? null : net.id)}><span><i className={`legend-dot ${net.signal === "ground" ? "ground" : net.signal === "power" ? "power" : "signal"}`} />{net.label}</span><span className="pin-list">{net.pins.map((pin) => <code key={pin}>{pin}</code>)}</span><span>{net.nominal_v === 0 ? "GND" : `${net.nominal_v} V`}</span><span className="signal-pill">{net.signal}</span></button>)}</div>
    <div className="callout-note"><span>ⓘ</span><p>Drag the 3D view to orbit and scroll to zoom. Click a wire to highlight its connection. Wire animation is visual only, not live electrical telemetry. Verify physical pin labels and component datasheets before wiring.</p></div>
    <div className="panel-title bom-heading"><div><span className="section-label">YOUR COMPONENTS</span><h3>Bill of materials</h3></div><span className="cost-total">Est. ₹{project.plan.total_cost}</span></div>
    <div className="bom-list">{project.plan.bom?.map((item) => <div className="bom-row" key={item.component_id}><span className="part-thumbnail">{item.name.toLowerCase().includes("board") ? "▦" : item.name.toLowerCase().includes("led") ? "◉" : "⌁"}</span><div><b>{item.name}</b><small>{item.role}</small></div><span className="bom-qty">× {item.qty}</span><b className="bom-price">₹{item.cost}</b></div>)}</div>
  </div>;
}

function BuildGuide({ project, onStepUpdate }: { project: Project; onStepUpdate: (index: number, status: StepStatus) => void }) {
  const active = project.progress.findIndex((status) => status !== "done");
  return <div className="view-content">
    <div className="section-heading page-heading"><div><span className="section-label">ONE STEP AT A TIME</span><h2>Build guide</h2><p>Take your time. Each step has a checkpoint to help you know you’re on track.</p></div><span className="progress-count">{project.progress.filter((s) => s === "done").length} / {project.plan.steps.length} complete</span></div>
    <div className="build-list">{project.plan.steps.map((step, index) => {
      const status = project.progress[index];
      const isActive = index === active;
      return <article className={`build-step ${isActive ? "expanded" : ""} ${status}`} key={step.title}>
        <div className="step-marker">{status === "done" ? "✓" : String(index + 1).padStart(2, "0")}</div>
        <div className="step-content"><div className="step-overline">STEP {String(index + 1).padStart(2, "0")} <span>·</span> {status === "done" ? "DONE" : isActive ? "UP NEXT" : "COMING UP"}</div><h3>{step.title}</h3><p>{step.body}</p>
          {isActive && <><div className="checkpoint"><span>✓</span><div><b>Checkpoint</b><p>{step.checkpoint}</p></div></div><div className="step-actions">{status !== "done" && <button className="button-primary" onClick={() => onStepUpdate(index, "done")}>I’ve done this <span>✓</span></button>}<button className="text-button" onClick={() => onStepUpdate(index, status === "in_progress" ? "todo" : "in_progress")}>{status === "in_progress" ? "Pause here" : "Mark in progress"}</button></div></>}
          {status === "done" && <button className="text-button revisit-button" onClick={() => onStepUpdate(index, "todo")}>Revisit step</button>}
        </div>
      </article>;
    })}</div>
  </div>;
}

function DesignView({ project, showError }: { project: Project; showError: (message: string) => void }) {
  const [copied, setCopied] = useState(false);
  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showError("Clipboard access is unavailable. Select and copy the code manually.");
    }
  };
  if (project.track === "hardware") {
    const source = project.plan.firmware?.source ?? "";
    return <div className="view-content"><div className="section-heading page-heading"><div><span className="section-label">FIRMWARE STARTER</span><h2>Your code, explained</h2><p>Read through it first. You can copy it into the Arduino IDE when you’re ready.</p></div><button className="button-outline" onClick={() => void copyText(source)}>{copied ? "Copied ✓" : "Copy code ↗"}</button></div>
      <div className="code-card"><div className="code-toolbar"><span><i /> {project.title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.ino</span><span>Arduino C++</span></div><pre><code>{source.split("\n").map((line, index) => <span className="code-line" key={`${index}-${line}`}><i>{String(index + 1).padStart(2, "0")}</i><span className={line.trim().startsWith("//") ? "code-comment" : line.includes("const int") ? "code-constant" : ""}>{line || " "}</span></span>)}</code></pre></div>
      <div className="explanation-grid">{project.plan.firmware?.explanations.map((item) => <div className="explanation-card" key={item.lines}><span>LINES {item.lines}</span><p>{item.text}</p></div>)}</div>
      <div className="callout-note"><span>ⓘ</span><p>This is starter firmware for the listed reference circuit. The local MVP does not run arduino-cli or upload code to a board.</p></div>
    </div>;
  }
  return <div className="view-content"><div className="section-heading page-heading"><div><span className="section-label">THE SYSTEM BEHIND IT</span><h2>Code & design</h2><p>A clear map of how the pieces of your app fit together.</p></div></div>
    <div className="design-architecture"><div className="architecture-top"><span className="section-label">SYSTEM ARCHITECTURE</span><span className="schematic-badge">STARTER DESIGN</span></div><div className="architecture-flow">{project.plan.architecture?.map((module, index) => <div className="architecture-node" key={module.name}><span className="architecture-num">0{index + 1}</span><b>{module.name}</b><p>{module.detail}</p>{index < (project.plan.architecture?.length ?? 0) - 1 && <span className="architecture-arrow">↓</span>}</div>)}</div></div>
    <div className="panel-title"><div><span className="section-label">API CONTRACT</span><h3>First endpoints to build</h3></div></div>
    <div className="api-list">{project.plan.apis?.map((api) => <div className="api-row" key={api.path}><span className={`method-tag ${api.method.toLowerCase()}`}>{api.method}</span><code>{api.path}</code><span>{api.purpose}</span></div>)}</div>
    <div className="panel-title schema-heading"><div><span className="section-label">DATA FOUNDATION</span><h3>Starter database schema</h3></div></div>
    <div className="schema-grid">{project.plan.schema?.map((table) => <div className="schema-card" key={table.name}><b>▦ {table.name}</b><code>{table.fields}</code></div>)}</div>
    <div className="panel-title phases-heading"><div><span className="section-label">PHASE-BY-PHASE</span><h3>Your personalised prompts</h3></div></div>
    <div className="phase-list">{project.plan.phases?.map((phase, index) => <div className="phase-card" key={phase.title}><span className="phase-number">{String(index + 1).padStart(2, "0")}</span><div><b>{phase.title}</b><p>{phase.body}</p><details><summary>Open a ready-to-use prompt</summary><blockquote>{phase.prompt}</blockquote></details></div><span className="phase-checkpoint">✓ {phase.checkpoint}</span></div>)}</div>
  </div>;
}

function WhatIf({ project, showError }: { project: Project; showError: (message: string) => void }) {
  const [selected, setSelected] = useState<{ title: string; outcome: string; fix: string } | null>(null);
  const [custom, setCustom] = useState("");
  const scenarios = project.plan.whatifs ?? [];
  const runScenario = async (text: string) => {
    try { setSelected(await request(`/projects/${project.id}/whatif`, { method: "POST", body: JSON.stringify({ text }) })); }
    catch (reason) { showError(reason instanceof Error ? reason.message : "Could not load scenario."); }
  };
  return <div className="view-content"><div className="section-heading page-heading"><div><span className="section-label">LEARN BY ASKING “WHAT IF?”</span><h2>What-if lab</h2><p>Explore common faults and safe ways to investigate them.</p></div></div>
    <div className="whatif-grid">{scenarios.map((scenario, index) => <button className={`whatif-card ${selected?.title === scenario.title ? "selected" : ""}`} key={scenario.title} onClick={() => void runScenario(scenario.title)}><span className="whatif-index">0{index + 1}</span><b>{scenario.title}</b><span>Explore scenario ↗</span></button>)}</div>
    {selected && <div className="scenario-result"><div className="scenario-title"><span>✳</span><div><span className="section-label">SCENARIO</span><h3>{selected.title}</h3></div></div><div className="scenario-columns"><div><b>What might happen</b><p>{selected.outcome}</p></div><div><b>A safe next step</b><p>{selected.fix}</p></div></div></div>}
    <form className="ask-whatif" onSubmit={(event) => { event.preventDefault(); if (custom.trim()) void runScenario(custom); }}><label htmlFor="custom-whatif">Have another “what if” in mind?</label><div><input id="custom-whatif" value={custom} onChange={(event) => setCustom(event.target.value)} placeholder="Describe what you noticed…" /><button className="button-primary" disabled={!custom.trim()}>Ask mentor ↗</button></div></form>
  </div>;
}

function ExplainView({ project, showError }: { project: Project; showError: (message: string) => void }) {
  const [selectedQuestion, setSelectedQuestion] = useState<number | null>(null);
  const [answer, setAnswer] = useState("");
  const exportReport = async () => {
    try {
      const result = await request<{ filename: string; content: string }>(`/projects/${project.id}/report`);
      const blob = new Blob([result.content], { type: "text/markdown" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = result.filename; anchor.click();
      URL.revokeObjectURL(url);
    } catch (reason) { showError(reason instanceof Error ? reason.message : "Could not export this report."); }
  };
  return <div className="view-content"><div className="explain-hero"><span className="eyebrow"><span className="sparkle">✳</span> THE BEST BUILDS ARE UNDERSTOOD</span><h2>Explain it like<br /><span className="serif-accent">an expert.</span></h2><p>You’ve made the thing. Now find the words for why it works.</p><button className="button-outline" onClick={() => void exportReport()}>↓ Download project report</button></div>
    <div className="explain-section"><div className="panel-title"><div><span className="section-label">YOUR WALKTHROUGH</span><h3>A short presentation script</h3></div><button className="text-button" onClick={() => { void navigator.clipboard.writeText(project.plan.explain.script).catch(() => showError("Could not copy to clipboard.")); }}>Copy script ↗</button></div><div className="script-card"><span className="quote-mark">“</span><p>{project.plan.explain.script}</p></div></div>
    <div className="explain-section"><div className="panel-title"><div><span className="section-label">KEY IDEAS</span><h3>Concepts worth knowing</h3></div></div><div className="concept-grid">{project.plan.explain.concepts.map((concept, index) => <div className="concept-card" key={concept.name}><span>0{index + 1}</span><b>{concept.name}</b><p>{concept.detail}</p></div>)}</div></div>
    <div className="explain-section"><div className="panel-title"><div><span className="section-label">PRACTISE FOR YOUR VIVA</span><h3>Can you explain it?</h3></div></div><div className="viva-list">{project.plan.explain.viva.map((item, index) => <div className="viva-card" key={item.question}><button onClick={() => { setSelectedQuestion(selectedQuestion === index ? null : index); setAnswer(""); }}><span>Q{index + 1}</span><b>{item.question}</b><i>{selectedQuestion === index ? "−" : "+"}</i></button>{selectedQuestion === index && <div className="viva-answer"><textarea value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Try explaining it in your own words…" /><details><summary>See a model answer</summary><p>{item.answer}</p></details><div className="self-check">Your practice note: {answer.trim().length > 40 ? "Good start — now make it specific to your project." : "Add a little more detail, then compare your explanation."}</div></div>}</div>)}</div></div>
    <div className="limits-note"><b>Keep your claims grounded.</b><p>{project.plan.explain.limitations}</p><span>Next possibilities: {project.plan.explain.future_scope}</span></div>
  </div>;
}

function MentorPanel({ project, showError }: { project: Project; showError: (message: string) => void }) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const [sending, setSending] = useState(false);
  const activeStep = project.progress.findIndex((status) => status !== "done");
  const ask = async (text = question) => {
    if (!text.trim() || sending) return;
    setMessages((items) => [...items, { role: "user", text }]);
    setQuestion("");
    setSending(true);
    try {
      const result = await request<{ answer: string; mode: string }>(`/projects/${project.id}/agent`, { method: "POST", body: JSON.stringify({ text, step_index: activeStep < 0 ? null : activeStep }) });
      setMessages((items) => [...items, { role: "assistant", text: result.answer }]);
    } catch (reason) {
      setMessages((items) => items.slice(0, -1));
      showError(reason instanceof Error ? reason.message : "The mentor could not answer.");
    } finally { setSending(false); }
  };
  const sendFeedback = async (rating: -1 | 1, reason: "helpful" | "wrong") => {
    try { await request(`/projects/${project.id}/feedback`, { method: "POST", body: JSON.stringify({ target: "mentor", rating, reason }) }); }
    catch (error) { showError(error instanceof Error ? error.message : "Could not save feedback."); }
  };
  return <aside className="mentor-panel">
    <div className="mentor-header"><span className="mentor-avatar">✳</span><div><b>Your project mentor</b><small><i /> Here to help you think it through</small></div><button aria-label="Mentor options">···</button></div>
    <div className="mentor-context"><span className="context-icon">◷</span><span><small>IN CONTEXT</small><b>{activeStep >= 0 ? `Step ${activeStep + 1}: ${project.plan.steps[activeStep]?.title}` : "Your complete project"}</b></span></div>
    <div className="chat-messages">
      {messages.length === 0 ? <div className="mentor-intro"><span className="mentor-large-star">✳</span><b>Hey, you’re doing great.</b><p>Ask me a question about this project. I’ll use your saved plan to keep the answer grounded.</p><span className="local-ai-note">OPENROUTER AI · PROJECT CONTEXT</span></div> : messages.map((message, index) => <div className={`chat-message ${message.role}`} key={`${index}-${message.text}`}><span>{message.role === "assistant" ? "✳" : "Y"}</span><p>{message.text}</p>{message.role === "assistant" && <div className="message-feedback"><button title="Helpful" onClick={() => void sendFeedback(1, "helpful")}>♡ Helpful</button><button title="Needs work" onClick={() => void sendFeedback(-1, "wrong")}>Flag</button></div>}</div>)}
      {sending && <div className="typing-indicator"><i /><i /><i /> thinking</div>}
    </div>
    <form className="chat-input" onSubmit={(event) => { event.preventDefault(); void ask(); }}><textarea value={question} onChange={(event) => setQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void ask(); } }} placeholder="Ask your mentor…" rows={2} /><div><span>↵ Send · Shift+↵ new line</span><button disabled={sending || !question.trim()} aria-label="Send message">↑</button></div></form>
    <div className="mentor-footnote">OpenRouter AI uses this saved plan as context. Verify its guidance before use.</div>
  </aside>;
}

function Toast({ message, onClose }: { message: string; onClose: () => void }) {
  return <div className="toast" role="alert"><span>!</span>{message}<button onClick={onClose} aria-label="Dismiss">×</button></div>;
}
