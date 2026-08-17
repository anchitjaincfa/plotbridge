import Workbench, { type DemoScenario } from "../components/workbench";
import type { CaseBlocker, CountyVerdict, EvidenceId, GateResult, GateStatus } from "../lib/domain";
import { buildDemoFixtures } from "../lib/fixtures";
import {
  blockersForGates,
  computeCountyVerdict,
  computeEvidenceConfidence,
  evaluateQualificationGates,
} from "../lib/qualification";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const gateLabels: Record<GateResult["gate"], string> = {
  legal: "Legal position",
  access: "Registry access",
  demand: "County demand",
};
const gateStates: Record<GateStatus, "green" | "amber" | "red"> = {
  pass: "green",
  watch: "amber",
  block: "red",
};
const verdictDisplay: Record<CountyVerdict, DemoScenario["decision"]> = {
  qualified: "Qualified",
  researching: "Researching",
  blocked: "Ineligible",
};
const verdictStyle: Record<CountyVerdict, DemoScenario["style"]> = {
  qualified: "qualified",
  researching: "researching",
  blocked: "suspended",
};
const verdictNotes: Record<CountyVerdict, string> = {
  qualified: "Every county gate passes against the committed roster, versioned policy, and fixed evidence-as-of date.",
  researching: "The engine has a watch condition. No operational advance is represented by this fictional demo.",
  blocked: "At least one structured qualification gate is blocked. The case stage is preserved separately from that blocker.",
};
const blockerStates: Record<CaseBlocker["kind"], "green" | "amber" | "red"> = {
  legal_unverified: "amber",
  legal_disqualified: "red",
  legal_missing_written_basis: "amber",
  access_unknown: "amber",
  access_below_threshold: "red",
  access_contradiction: "red",
  demand_insufficient: "amber",
  stale_evidence: "amber",
  compliance_amendment_required: "amber",
};
const displayBlockerKind: Record<CaseBlocker["kind"], string> = {
  legal_unverified: "legal support needs review",
  legal_disqualified: "jurisdictional legal block",
  legal_missing_written_basis: "written legal basis missing",
  access_unknown: "inventory uncertainty",
  access_below_threshold: "access threshold not met",
  access_contradiction: "access evidence conflict",
  demand_insufficient: "county demand threshold not met",
  stale_evidence: "evidence age review",
  compliance_amendment_required: "compliance review required",
};

const percent = (value: number | undefined) => value === undefined ? "—" : `${Math.round(value * 100)}%`;
const numberMetric = (gate: GateResult | undefined, name: string) => {
  const value = gate?.metrics?.[name];
  return typeof value === "number" ? value : undefined;
};

export default async function Home() {
  const set = await buildDemoFixtures();
  const countyById = new Map(set.counties.map((county) => [county.id, county]));
  const cemeteryById = new Map(set.cemeteries.map((cemetery) => [cemetery.id, cemetery]));
  const rosterByCounty = new Map(set.rosters.map((roster) => [roster.countyId, roster]));
  const scopeByCounty = new Map(set.scopeVersions.map((scope) => [scope.countyId, scope]));
  const evidenceById = new Map(set.evidence.map((record) => [record.id, record]));

  const scenarios: DemoScenario[] = await Promise.all(set.cases.map(async (caseRecord) => {
    const county = countyById.get(caseRecord.countyId);
    const cemetery = cemeteryById.get(caseRecord.candidateCemeteryIds[0]);
    const roster = rosterByCounty.get(caseRecord.countyId);
    const scope = scopeByCounty.get(caseRecord.countyId);
    if (!county || !cemetery || !roster || !scope) throw new Error("A fictional case is missing committed county context.");

    // Deliberately fresh: durable cases do not store gate outputs or verdicts.
    const gates = await evaluateQualificationGates({
      countyId: caseRecord.countyId,
      roster,
      scope,
      evidence: set.evidence,
      policy: set.policy,
    });
    const verdict = computeCountyVerdict(gates);
    const blockers = blockersForGates(gates, set.policy.referenceDate);
    const evidenceGateById = new Map<EvidenceId, GateResult["gate"]>();
    for (const gate of gates) for (const evidenceId of gate.evidenceIds) {
      if (!evidenceGateById.has(evidenceId)) evidenceGateById.set(evidenceId, gate.gate);
    }

    const evidence = [...evidenceGateById.entries()].flatMap(([evidenceId, gateName]) => {
      const record = evidenceById.get(evidenceId);
      const gate = gates.find((item) => item.gate === gateName);
      if (!record || !gate) return [];
      const confidence = computeEvidenceConfidence(record, set.policy);
      return [{
        title: gateLabels[gateName],
        source: record.observation,
        observedAt: record.source.observedAt,
        confidence: `${confidence.band} confidence · ${confidence.score}/100`,
        state: gateStates[gate.status],
      }];
    });

    const access = gates.find((gate) => gate.gate === "access");
    const demand = gates.find((gate) => gate.gate === "demand");
    return {
      id: caseRecord.id,
      county: county.label,
      cemetery: cemetery.displayName,
      caseStage: caseRecord.stage,
      decision: verdictDisplay[verdict],
      style: verdictStyle[verdict],
      note: verdictNotes[verdict],
      gates: gates.map((gate) => ({
        label: gateLabels[gate.gate],
        state: gateStates[gate.status],
        detail: gate.reasonCodes.length === 0 ? gate.reasons.join(" ") : gate.reasonCodes.join(" · "),
      })),
      metrics: [
        ["Roster lock", roster.commitmentHash.slice(0, 15) + "…"],
        ["Access coverage", percent(numberMetric(access, "inventoryWeightedCoverage"))],
        ["Unknown share", percent(numberMetric(access, "unknownInventoryShare"))],
        ["Supply", String(numberMetric(demand, "confirmedPermittedSupply") ?? 0)],
      ] as readonly [string, string][],
      evidence,
      blockers: blockers.length === 0
        ? [{ title: "No engine blockers", detail: "Every gate passes under the current policy version and evidence-as-of date.", state: "green" as const }]
        : blockers.map((blocker) => {
            const gate = gates.find((item) => item.reasonCodes.some((code) => blocker.reasonCodes.includes(code)));
            return {
              title: displayBlockerKind[blocker.kind],
              detail: gate?.reasonCodes.join(" · ") ?? blocker.reasonCodes.join(" · "),
              state: blockerStates[blocker.kind],
            };
          }),
    };
  }));

  return <Workbench scenarios={scenarios} />;
}
