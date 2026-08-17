"use client";

import { useRef, useState, type ReactNode } from "react";

export type DemoScenario = {
  id: string;
  county: string;
  cemetery: string;
  caseStage: string;
  decision: "Qualified" | "Researching" | "Ineligible";
  style: "qualified" | "researching" | "suspended";
  note: string;
  gates: { label: string; state: "green" | "amber" | "red"; detail: string }[];
  metrics: readonly [string, string][];
  evidence: { title: string; source: string; observedAt: string; confidence: string; state: "green" | "amber" | "red" }[];
  blockers: { title: string; detail: string; state: "green" | "amber" | "red" }[];
};

function Pill({ state, children }: { state: "green" | "amber" | "red"; children: ReactNode }) {
  return <span className={"pill " + state}>{children}</span>;
}

export default function Workbench({ scenarios }: { scenarios: readonly DemoScenario[] }) {
  const [selectedId, setSelectedId] = useState(scenarios[0]?.id ?? "");
  const [tab, setTab] = useState<"evidence" | "controls" | "cases">("evidence");
  const controlPanelRef = useRef<HTMLDivElement>(null);
  const scenario = scenarios.find((item) => item.id === selectedId) ?? scenarios[0];

  if (!scenario) return null;

  return <main className="shell">
    <div className="ribbon">DEMONSTRATION ONLY · FICTIONAL DATA · NOT A MARKETPLACE OR BROKERAGE SERVICE</div>
    <header className="top">
      <span className="mast-index" aria-hidden="true">PB<br />/</span>
      <div className="brand">
        <span className="mark">PB</span>
        <span className="brand-words"><b>PlotBridge</b><small>RESEARCH &amp; DILIGENCE STUDIO</small></span>
      </div>
      <div className="meta"><span className="dot" />Fictional evidence operations · private demo</div>
      <span className="top-code">PB / 01</span>
    </header>

    <section className="intro">
      <div className="hero-copy">
        <div className="hero-line"><p className="eyebrow">COUNTY QUALIFICATION</p><span>REGISTRY DILIGENCE · F-2026</span></div>
        <h1>Make the hard <em>no</em><br />visible before it matters.</h1>
        <p className="lede">PlotBridge records sourced cemetery evidence, locks decision criteria before outreach, and refuses qualification when evidence is unknown, stale, or contradictory.</p>
      </div>
      <aside className="not"><p className="eyebrow">RELEASE BOUNDARY</p><b>Private diligence, not a transaction service.</b><span>This fictional demo is not legal advice, escrow, appraisal, agency, or a service that conducts transactions.</span></aside>
    </section>

    <section className="scenario-section" aria-label="Fictional engine scenarios">
      <div className="section-heading"><p className="eyebrow">FIELD CONDITIONS</p><span>SELECT A FICTIONAL COUNTY</span></div>
      <div className="scenarios">
        {scenarios.map((item, index) => (
          <button key={item.id} onClick={() => setSelectedId(item.id)} aria-pressed={selectedId === item.id} className={"scenario " + (selectedId === item.id ? "active" : "")}>
            <span className="scenario-index">{String(index + 1).padStart(2, "0")}</span>
            <span className={"signal " + item.style} />
            <span><b>{item.county}</b><small>{item.decision}</small></span>
          </button>
        ))}
      </div>
    </section>

    <section className="grid">
      <div className="card main-card">
        <div className="head">
          <div><p className="eyebrow">ENGINE-DERIVED VERDICT</p><h2>{scenario.county}<code>{scenario.cemetery}</code></h2></div>
          <div className={"verdict " + scenario.style}>{scenario.decision}</div>
        </div>
        <p className="note">{scenario.note}</p>
        <div className="gates">
          {scenario.gates.map((gate) => <article className="gate" key={gate.label}><Pill state={gate.state}>{{ green: "Pass", amber: "Caution", red: "Blocked" }[gate.state]}</Pill><b>{gate.label}</b><p>{gate.detail}</p></article>)}
        </div>
        <div className="metrics">{scenario.metrics.map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}</div>
      </div>
      <aside className="card protocol">
        <p className="eyebrow">PRE-REGISTERED CONTROLS</p>
        <h3>Qualification cannot be talked into existence.</h3>
        <ol><li><i>01</i>Derive a registry roster independent of evidence outcomes.</li><li><i>02</i>Hash-lock roster and outreach protocol.</li><li><i>03</i>Compute confidence from source class and recency.</li><li><i>04</i>Keep unknown and conflicted evidence visible.</li></ol>
        <button className="button" onClick={() => { setTab("controls"); requestAnimationFrame(() => { controlPanelRef.current?.scrollIntoView({ block: "center" }); controlPanelRef.current?.focus(); }); }}>View control matrix <span>→</span></button>
      </aside>
    </section>

    <section className="lower">
      <div className="card evidence-card">
        <nav className="tabs">
          {(["evidence", "controls", "cases"] as const).map((name) => <button key={name} onClick={() => setTab(name)} aria-pressed={tab === name} className={tab === name ? "active" : ""}>{name === "cases" ? "Case safety" : name === "controls" ? "Guard matrix" : "Evidence ledger"}</button>)}
        </nav>
        {tab === "evidence" && <div className="ledger">
          {scenario.evidence.map((item) => <article className="row" key={item.title + item.observedAt}><div><b>{item.title}</b><p>{item.source}</p></div><Pill state={item.state}>{item.confidence}</Pill><time>{item.observedAt}</time></article>)}
        </div>}
        {tab === "controls" && <div ref={controlPanelRef} id="control-panel" tabIndex={-1} aria-label="Guard matrix" className="guard">
          <div><b>Researcher</b><p>Proposes sourced observations and criteria; cannot approve the same amendment.</p></div>
          <div><b>Independent reviewer</b><p>Records a named approval and rationale for post-outreach criteria changes.</p></div>
          <div><b>Qualification engine</b><p>Evaluates legal, aggregate access, and demand gates against a fixed reference date.</p></div>
          <div><b>Audit record</b><p>Preserves scope hashes, stale observations, blockers, and case stage separately.</p></div>
        </div>}
        {tab === "cases" && <div className="flow">
          <div className="stages"><span>Intake</span><i /><span>Qualifying</span><i /><span>Outreach</span><i /><span>Review</span></div>
          <p>Current fixture stage: <b>{scenario.caseStage.replaceAll("_", " ")}</b>. A blocked gate opens a blocker; it does not overwrite the recorded stage.</p>
          <div className="tags"><span>Any role may open a safety blocker</span><span>Named authority resolves it</span><span>Evidence expiry cannot advance a case</span></div>
        </div>}
      </div>
      <aside className="card blockers">
        <p className="eyebrow">CURRENT ENGINE BLOCKERS</p>
        {scenario.blockers.map((blocker) => <article className="blocker" key={blocker.title}><Pill state={blocker.state}>{{ green: "Pass", amber: "Caution", red: "Blocked" }[blocker.state]}</Pill><div><b>{blocker.title}</b><p>{blocker.detail}</p></div></article>)}
        <div className="audit"><span className="dot" />Fictional evidence only · criteria and roster locks are computed in the demo</div>
      </aside>
    </section>
    <footer><span>PlotBridge</span><span>Built to make unsafe optimism visible.</span><span>FOUR FICTIONAL SCENARIOS · NO TRACKING PIXELS</span></footer>
  </main>;
}
