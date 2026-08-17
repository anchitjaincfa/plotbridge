import Workbench, { type DemoScenario } from "../components/workbench";
import { buildDemoFixtures, DEMO_POLICY } from "../lib/fixtures";
import type { EvidenceId } from "../lib/domain";
import { computeEvidenceConfidence } from "../lib/qualification";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const labelForGate = (gate: "legal" | "access" | "demand") =>
  ({ legal: "Legal position", access: "Registry access", demand: "Demand evidence" })[gate];

const stateForGate = (status: "pass" | "watch" | "block", reason: string): "green" | "amber" | "red" => {
  if (status === "pass") return "green";
  if (status === "watch") return "amber";
  if (reason.includes("not held") || reason.includes("contradict")) return "red";
  return "amber";
};

function scenarioNote(decision: DemoScenario["decision"], reasons: readonly string[]): string {
  if (decision === "Qualified") return "All three gates pass using the locked registry roster and the fictional evidence ledger.";
  if (decision === "Ineligible") return "A jurisdictional licensing position blocks this scenario before any operational activity can advance.";
  return reasons.join(" ") || "A required qualification gate remains unresolved.";
}

export default async function Home() {
  const set = await buildDemoFixtures();
  const countyById = new Map(set.counties.map((county) => [county.id, county]));
  const cemeteryById = new Map(set.cemeteries.map((cemetery) => [cemetery.id, cemetery]));
  const rosterByCounty = new Map(set.rosters.map((roster) => [roster.countyId, roster]));
  const evidenceById = new Map(set.evidence.map((record) => [record.id, record]));

  const scenarios: DemoScenario[] = set.cases.map((caseRecord) => {
    const county = countyById.get(caseRecord.countyId);
    const cemetery = cemeteryById.get(caseRecord.candidateCemeteryIds[0]);
    const roster = rosterByCounty.get(caseRecord.countyId);
    if (!county || !cemetery || !roster) throw new Error("A fictional case is missing its registered context.");

    const legal = caseRecord.gateResults.find((gate) => gate.gate === "legal");
    const access = caseRecord.gateResults.find((gate) => gate.gate === "access");
    const demand = caseRecord.gateResults.find((gate) => gate.gate === "demand");
    if (!legal || !access || !demand) throw new Error("A fictional case is missing a qualification gate.");

    const allPass = caseRecord.gateResults.every((gate) => gate.status === "pass");
    const legalDisqualified = legal.reasons.some((reason) => reason.includes("not held"));
    const decision: DemoScenario["decision"] = allPass ? "Qualified" : legalDisqualified ? "Ineligible" : "Researching";
    const style: DemoScenario["style"] = allPass ? "qualified" : legalDisqualified ? "suspended" : "researching";

    const evidenceGateById = new Map<EvidenceId, "legal" | "access" | "demand">();
    for (const gate of caseRecord.gateResults) {
      for (const evidenceId of gate.evidenceIds) evidenceGateById.set(evidenceId, gate.gate);
    }
    const evidence = [...evidenceGateById.entries()].flatMap(([evidenceId, gateName]) => {
      const record = evidenceById.get(evidenceId);
      if (!record) return [];
      const confidence = computeEvidenceConfidence(record, DEMO_POLICY);
      const status = caseRecord.gateResults.find((gate) => gate.gate === gateName)?.status ?? "block";
      return [{
        title: labelForGate(gateName as "legal" | "access" | "demand"),
        source: record.observation,
        observedAt: record.source.observedAt,
        confidence: `${confidence.band} confidence · ${confidence.score}/100`,
        state: stateForGate(status, confidence.reasons.join(" ")),
      }];
    });

    const blockers: DemoScenario["blockers"][number][] = caseRecord.blockers.map((blocker) => ({
      title: blocker.kind.replaceAll("_", " "),
      detail: caseRecord.gateResults.find((gate) => gate.evidenceIds.some((id) => blocker.evidenceIds.includes(id)))?.reasons.join(" ") ?? "The engine opened this blocker.",
      state: blocker.kind.includes("disqualified") || blocker.kind.includes("contradiction") ? "red" as const : "amber" as const,
    }));
    if (blockers.length === 0) blockers.push({ title: "No engine blockers", detail: "Every qualification gate currently passes for this fictional fixture.", state: "green" });

    return {
      id: caseRecord.id,
      county: county.label,
      cemetery: cemetery.displayName,
      caseStage: caseRecord.stage,
      decision,
      style,
      note: scenarioNote(decision, caseRecord.gateResults.flatMap((gate) => gate.status === "block" ? gate.reasons : [])),
      gates: caseRecord.gateResults.map((gate) => ({
        label: labelForGate(gate.gate),
        state: stateForGate(gate.status, gate.reasons.join(" ")),
        detail: gate.reasons.join(" "),
      })),
      metrics: [
        ["Roster", `${roster.entries.length} locked entries`],
        ["Legal", legal.status],
        ["Access", access.status],
        ["Demand", demand.status],
      ] as readonly [string, string][],
      evidence,
      blockers,
    };
  });

  return <Workbench scenarios={scenarios} />;
}
