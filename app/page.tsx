"use client";

import { useState } from "react";

type State = "green" | "amber" | "red";
type Key = "alder" | "bracken" | "cinder" | "dovetail";
type Scenario = {
  name: string; code: string; decision: "Qualified" | "Researching" | "Suspended"; note: string; changed?: boolean;
  gates: { label: string; state: State; detail: string }[];
  metrics: [string, string][];
  evidence: { title: string; source: string; age: string; confidence: string; state: State }[];
  blockers: { title: string; detail: string; state: State }[];
};

const data: Record<Key, Scenario> = {
  alder: { name: "Alder County", code: "DEMO-ALD", decision: "Qualified", note: "All pre-registered gates are current. This fictional scenario demonstrates a procedure, never a market recommendation.",
    gates: [{ label: "Legal position", state: "green", detail: "Exempt with written counsel basis" }, { label: "Cemetery access", state: "green", detail: "12 / 28 reached · inventory-weighted evidence current" }, { label: "Demand evidence", state: "green", detail: "External purchase signal meets study threshold" }],
    metrics: [["Roster coverage", "12 / 28"], ["Confirmed permitted", "5"], ["Unknown inventory", "16"], ["Observed response", "43%"]],
    evidence: [{ title: "Transfer rule — memorial right", source: "Published rulebook · independent directory", age: "12 days", confidence: "Computed: high", state: "green" }, { title: "Licensing position", source: "Counsel memorandum · matter reference", age: "34 days", confidence: "Computed: high", state: "green" }, { title: "Demand study", source: "Pre-registered model · study v1", age: "6 days", confidence: "Computed: medium", state: "amber" }],
    blockers: [{ title: "Open unknowns", detail: "16 roster entries still count against access coverage.", state: "amber" }, { title: "No case blockers", detail: "Demo case queue is clear.", state: "green" }] },
  bracken: { name: "Bracken County", code: "DEMO-BRK", decision: "Researching", note: "The access gate remains red. Silence is unknown evidence, not a clean response.",
    gates: [{ label: "Legal position", state: "green", detail: "Exempt with written counsel basis" }, { label: "Cemetery access", state: "red", detail: "5 / 30 reached · coverage below locked threshold" }, { label: "Demand evidence", state: "green", detail: "External purchase signal meets study threshold" }],
    metrics: [["Roster coverage", "5 / 30"], ["Confirmed permitted", "1"], ["Unknown inventory", "25"], ["Observed response", "17%"]],
    evidence: [{ title: "Outreach protocol", source: "Roster lock · protocol v1", age: "15 days", confidence: "Computed: high", state: "green" }, { title: "Transfer rule conflict", source: "Written response · independent source", age: "3 days", confidence: "Computed: medium", state: "amber" }, { title: "Roster coverage", source: "County register derivation", age: "15 days", confidence: "Computed: high", state: "red" }],
    blockers: [{ title: "Outreach stalled", detail: "Unknown roster inventory exceeds permitted coverage.", state: "red" }, { title: "Next safe action", detail: "Continue only under the locked outreach protocol.", state: "amber" }] },
  cinder: { name: "Cinder County", code: "DEMO-CND", decision: "Researching", note: "Neither evidence nor a user can substitute for an unresolved legal position.",
    gates: [{ label: "Legal position", state: "amber", detail: "Counsel memo pending; qualification is impossible" }, { label: "Cemetery access", state: "green", detail: "11 / 27 reached · evidence current" }, { label: "Demand evidence", state: "green", detail: "External purchase signal meets study threshold" }],
    metrics: [["Roster coverage", "11 / 27"], ["Confirmed permitted", "4"], ["Unknown inventory", "16"], ["Observed response", "41%"]],
    evidence: [{ title: "Licensing inquiry", source: "Counsel intake record", age: "2 days", confidence: "Computed: medium", state: "amber" }, { title: "Cemetery rule ledger", source: "Published rules + written responses", age: "8 days", confidence: "Computed: high", state: "green" }, { title: "Demand study", source: "Pre-registered model · study v1", age: "8 days", confidence: "Computed: medium", state: "green" }],
    blockers: [{ title: "Legal unknown", detail: "This blocker cannot be elevated or bypassed.", state: "red" }, { title: "Case work", detail: "Research may continue; advancement is unavailable.", state: "amber" }] },
  dovetail: { name: "Dovetail County", code: "DEMO-DVT", decision: "Suspended", changed: true, note: "A rule version expired. The access gate recomputed and suspended activity while preserving case stage history.",
    gates: [{ label: "Legal position", state: "green", detail: "Exempt with written counsel basis" }, { label: "Cemetery access", state: "red", detail: "Key rule evidence expired; cascade completed" }, { label: "Demand evidence", state: "green", detail: "External purchase signal meets study threshold" }],
    metrics: [["Roster coverage", "13 / 29"], ["Confirmed permitted", "4"], ["Unknown inventory", "16"], ["Observed response", "45%"]],
    evidence: [{ title: "Transfer rule — mausoleum right", source: "Published rulebook", age: "Expired today", confidence: "Computed: stale", state: "red" }, { title: "Suspension event", source: "System decay job", age: "Just now", confidence: "System authored", state: "red" }, { title: "Case stage preservation", source: "Audit event chain", age: "Just now", confidence: "System authored", state: "green" }],
    blockers: [{ title: "Expired confirmation", detail: "Stage remains heirship review; advancement is denied.", state: "red" }, { title: "County suspension", detail: "No broker action, contact release, or listing activity exists here.", state: "red" }] },
};

function Pill({ state, children }: { state: State; children: React.ReactNode }) {
  return <span className={"pill " + state}>{children}</span>;
}

export default function Home() {
  const [selected, setSelected] = useState<Key>("alder");
  const [tab, setTab] = useState<"evidence" | "controls" | "cases">("evidence");
  const scenario = data[selected];
  return <main className="shell">
    <div className="ribbon">DEMONSTRATION ONLY · FICTIONAL DATA · NOT A MARKETPLACE OR BROKERAGE SERVICE</div>
    <header className="top"><div className="brand"><span className="mark">P</span>PlotBridge</div><div className="meta"><span className="dot" />Research &amp; Diligence Studio · private-safe demo</div><div aria-label="Founder workspace">AJ</div></header>
    <section className="intro"><div><p className="eyebrow">COUNTY QUALIFICATION</p><h1>Turn fragile assumptions into auditable decisions.</h1><p className="lede">PlotBridge records sourced cemetery evidence, locks decision criteria before outreach, and refuses qualification when evidence is unknown, stale, or contradictory.</p></div><aside className="not"><b>What this release is not</b>Not an appraiser · not a law firm · not escrow · not a cemetery agent · not a brokerage</aside></section>
    <section className="scenarios" aria-label="Fictional test scenarios">{(Object.entries(data) as [Key, Scenario][]).map(([key, item]) => <button key={key} onClick={() => setSelected(key)} className={"scenario " + (selected === key ? "active" : "")}><span className={"signal " + item.decision.toLowerCase()} /><span><b>{item.name}</b><small>{item.decision}</small></span></button>)}</section>
    <section className="grid"><div className="card main-card"><div className="head"><div><p className="eyebrow">COMPUTED VERDICT</p><h2>{scenario.name}<code>{scenario.code}</code></h2></div><div className={"verdict " + scenario.decision.toLowerCase()}>{scenario.decision}</div></div>{scenario.changed && <div className="warning">Evidence changed after qualification. The gate recomputed automatically and suspended this scenario.</div>}<p className="note">{scenario.note}</p><div className="gates">{scenario.gates.map((gate) => <article className="gate" key={gate.label}><Pill state={gate.state}>{gate.state}</Pill><b>{gate.label}</b><p>{gate.detail}</p></article>)}</div><div className="metrics">{scenario.metrics.map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}</div></div>
      <aside className="card protocol"><p className="eyebrow">PRE-REGISTERED CONTROLS</p><h3>Qualification cannot be talked into existence.</h3><ol><li><i>01</i>Derive the roster from a declared rule.</li><li><i>02</i>Hash-lock roster and outreach protocol.</li><li><i>03</i>Compute confidence from source class.</li><li><i>04</i>Count unknown evidence against access.</li></ol><button className="button" onClick={() => setTab("controls")}>View control matrix →</button></aside></section>
    <section className="lower"><div className="card"><nav className="tabs">{(["evidence", "controls", "cases"] as const).map((name) => <button key={name} onClick={() => setTab(name)} className={tab === name ? "active" : ""}>{name === "cases" ? "Case safety" : name === "controls" ? "Guard matrix" : "Evidence ledger"}</button>)}</nav>
      {tab === "evidence" && <div className="ledger">{scenario.evidence.map((item) => <article className="row" key={item.title}><div><b>{item.title}</b><p>{item.source}</p></div><Pill state={item.state}>{item.confidence}</Pill><time>{item.age}</time></article>)}</div>}
      {tab === "controls" && <div className="guard"><div><b>County researcher</b><p>Adds sourced evidence and proposes criteria; cannot set a verdict or verify a case.</p></div><div><b>Verifier</b><p>Reviews evidence; cannot self-assign, release contact, or approve prior work.</p></div><div><b>Independent verifier</b><p>Second-person approval only; prior case action automatically disqualifies approval.</p></div><div><b>System actor</b><p>Expires evidence and recomputes gates; every mutation has an audit author.</p></div></div>}
      {tab === "cases" && <div className="flow"><div className="stages"><span>Draft</span><i /><span>Outreach</span><i /><span>Confirmation</span><i /><span>Heirship</span><i /><span>Eligible</span></div><p>Stage is never overwritten by a blocker. Expiry, dispute, capacity, probate, and ROFR windows independently block advancement and preserve time-in-stage.</p><div className="tags"><span>Any role may open a safety blocker</span><span>Named authority resolves it</span><span>Break-glass cannot advance evidence</span></div></div>}</div>
      <aside className="card blockers"><p className="eyebrow">LIVE SAFETY SIGNALS</p>{scenario.blockers.map((blocker) => <article className="blocker" key={blocker.title}><Pill state={blocker.state}>{blocker.state}</Pill><div><b>{blocker.title}</b><p>{blocker.detail}</p></div></article>)}<div className="audit"><span className="dot" />Audit spine intact · reference-only events · redaction-safe</div></aside></section>
    <footer>Built to make unsafe optimism visible. · WCAG-aware large type · no scarcity mechanics · no tracking pixels</footer>
  </main>;
}
