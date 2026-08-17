import type {
  Cemetery,
  CemeteryCountyServiceArea,
  CemeteryId,
  CemeteryRule,
  CemeteryRuleVersion,
  County,
  CountyId,
  CriteriaVersion,
  EvidenceId,
  EvidenceRecord,
  OutreachAttempt,
  QualificationPolicy,
  Roster,
  TransferCase,
  TransferCaseId,
} from "./domain";
import {
  blockersForGates,
  createCriteriaAmendment,
  deriveRoster,
  evaluateQualificationGates,
  hashCriteriaVersion,
  hashRuleVersion,
  lockRosterForOutreach,
} from "./qualification";

/** This fixed date keeps the demo deterministic and avoids live data behavior. */
export const DEMO_DATE = "2026-08-16" as const;

export const DEMO_POLICY: QualificationPolicy = {
  minimumAccessCoverage: 0.8,
  minimumDemandSignals: 2,
  maximumEvidenceAgeDays: 180,
  referenceDate: DEMO_DATE,
};

const countyId = (value: string) => value as CountyId;
const cemeteryId = (value: string) => value as CemeteryId;
const evidenceId = (value: string) => value as EvidenceId;
const caseId = (value: string) => value as TransferCaseId;

/** The public demo is intentionally restricted to these four invented counties. */
export const DEMO_COUNTIES: readonly County[] = [
  { id: countyId("county-flintmere"), demoCode: "F-FLM", label: "Flintmere County", fictional: true },
  { id: countyId("county-harrowbay"), demoCode: "F-HBR", label: "Harrowbay County", fictional: true },
  { id: countyId("county-cindernook"), demoCode: "F-CRN", label: "Cindernook County", fictional: true },
  { id: countyId("county-valebridge"), demoCode: "F-VLE", label: "Valebridge County", fictional: true },
];

export const DEMO_CEMETERIES: readonly Cemetery[] = [
  { id: cemeteryId("cemetery-holloway"), displayName: "Holloway Memorial", fictional: true },
  { id: cemeteryId("cemetery-cedar-vale"), displayName: "Cedar Vale Grounds", fictional: true },
  { id: cemeteryId("cemetery-northgate"), displayName: "Northgate Rest", fictional: true },
  { id: cemeteryId("cemetery-willow-quay"), displayName: "Willow Quay Memorial", fictional: true },
];

const source = (slug: string, observedAt = "2026-07-20") => ({
  publisher: "PlotBridge fictional records",
  url: `https://evidence.example.test/${slug}`,
  locator: `fixture:${slug}`,
  observedAt: observedAt as typeof DEMO_DATE,
  retrievedAt: DEMO_DATE,
  sourceClass: "official_record" as const,
});

/** All observations are imaginary seed material; no real county is represented. */
export const DEMO_EVIDENCE: readonly EvidenceRecord[] = [
  {
    id: evidenceId("e-holloway-flintmere"),
    cemeteryId: cemeteryId("cemetery-holloway"),
    countyId: countyId("county-flintmere"),
    subject: "service_area",
    observation: "Holloway Memorial serves the fictional Flintmere County area.",
    source: source("holloway-flintmere"),
    verification: "verified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [],
    facts: { serviceAreaCountyId: countyId("county-flintmere") },
  },
  {
    id: evidenceId("e-holloway-harrowbay"),
    cemeteryId: cemeteryId("cemetery-holloway"),
    countyId: countyId("county-harrowbay"),
    subject: "service_area",
    observation: "Holloway Memorial also serves the fictional Harrowbay County area.",
    source: source("holloway-harrowbay"),
    verification: "verified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [],
    facts: { serviceAreaCountyId: countyId("county-harrowbay") },
  },
  {
    id: evidenceId("e-holloway-legal"),
    cemeteryId: cemeteryId("cemetery-holloway"),
    subject: "legal",
    observation: "Current fictional record supports eligibility under the objective rule.",
    source: source("holloway-legal"),
    verification: "verified",
    corroboratingEvidenceIds: [evidenceId("e-holloway-legal-corroboration")],
    contradictedByEvidenceIds: [],
    facts: { legalEligibility: "eligible" },
  },
  {
    id: evidenceId("e-holloway-legal-corroboration"),
    cemeteryId: cemeteryId("cemetery-holloway"),
    subject: "legal",
    observation: "Second fictional record corroborates Holloway eligibility.",
    source: source("holloway-legal-corroboration", "2026-07-22"),
    verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-holloway-legal")],
    contradictedByEvidenceIds: [],
    facts: { legalEligibility: "eligible" },
  },
  {
    id: evidenceId("e-holloway-access"),
    cemeteryId: cemeteryId("cemetery-holloway"),
    subject: "access",
    observation: "Ninety-two of ninety-two recorded units have confirmed access.",
    source: source("holloway-access"),
    verification: "verified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [],
    facts: { inventory: { totalUnits: 92, confirmedAccessibleUnits: 92, unknownUnits: 0 } },
  },
  {
    id: evidenceId("e-holloway-demand-a"),
    cemeteryId: cemeteryId("cemetery-holloway"),
    subject: "demand",
    observation: "A current fictional demand observation is documented.",
    source: source("holloway-demand-a"),
    verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-holloway-demand-b")],
    contradictedByEvidenceIds: [],
    facts: { demandSignal: "strong" },
  },
  {
    id: evidenceId("e-holloway-demand-b"),
    cemeteryId: cemeteryId("cemetery-holloway"),
    subject: "demand",
    observation: "A second current fictional demand observation is documented.",
    source: source("holloway-demand-b", "2026-07-28"),
    verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-holloway-demand-a")],
    contradictedByEvidenceIds: [],
    facts: { demandSignal: "moderate" },
  },
  {
    id: evidenceId("e-cedar-legal-positive"),
    cemeteryId: cemeteryId("cemetery-cedar-vale"),
    subject: "legal",
    observation: "An older fictional record previously supported eligibility.",
    source: source("cedar-legal-positive", "2025-01-01"),
    verification: "verified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [evidenceId("e-cedar-legal-negative")],
    facts: { legalEligibility: "eligible" },
  },
  {
    id: evidenceId("e-cedar-legal-negative"),
    cemeteryId: cemeteryId("cemetery-cedar-vale"),
    subject: "legal",
    observation: "A current fictional rule record indicates ineligibility.",
    source: source("cedar-legal-negative"),
    verification: "verified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [],
    facts: { legalEligibility: "ineligible" },
  },
  {
    id: evidenceId("e-cedar-access"),
    cemeteryId: cemeteryId("cemetery-cedar-vale"),
    subject: "access",
    observation: "All forty recorded units have confirmed access.",
    source: source("cedar-access"),
    verification: "verified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [],
    facts: { inventory: { totalUnits: 40, confirmedAccessibleUnits: 40, unknownUnits: 0 } },
  },
  {
    id: evidenceId("e-cedar-demand-a"),
    cemeteryId: cemeteryId("cemetery-cedar-vale"),
    subject: "demand",
    observation: "A current fictional demand observation is documented.",
    source: source("cedar-demand-a"),
    verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-cedar-demand-b")],
    contradictedByEvidenceIds: [],
    facts: { demandSignal: "strong" },
  },
  {
    id: evidenceId("e-cedar-demand-b"),
    cemeteryId: cemeteryId("cemetery-cedar-vale"),
    subject: "demand",
    observation: "A second fictional demand observation is documented.",
    source: source("cedar-demand-b"),
    verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-cedar-demand-a")],
    contradictedByEvidenceIds: [],
    facts: { demandSignal: "moderate" },
  },
  {
    id: evidenceId("e-northgate-legal"),
    cemeteryId: cemeteryId("cemetery-northgate"),
    subject: "legal",
    observation: "Current fictional record supports eligibility under the objective rule.",
    source: source("northgate-legal"),
    verification: "verified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [],
    facts: { legalEligibility: "eligible" },
  },
  {
    id: evidenceId("e-northgate-access"),
    cemeteryId: cemeteryId("cemetery-northgate"),
    subject: "access",
    observation: "Fifteen of one hundred units are confirmed; eighty-five remain unknown.",
    source: source("northgate-access"),
    verification: "verified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [],
    facts: { inventory: { totalUnits: 100, confirmedAccessibleUnits: 15, unknownUnits: 85 } },
  },
  {
    id: evidenceId("e-northgate-demand-a"),
    cemeteryId: cemeteryId("cemetery-northgate"),
    subject: "demand",
    observation: "A current fictional demand observation is documented.",
    source: source("northgate-demand-a"),
    verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-northgate-demand-b")],
    contradictedByEvidenceIds: [],
    facts: { demandSignal: "strong" },
  },
  {
    id: evidenceId("e-northgate-demand-b"),
    cemeteryId: cemeteryId("cemetery-northgate"),
    subject: "demand",
    observation: "A second fictional demand observation is documented.",
    source: source("northgate-demand-b"),
    verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-northgate-demand-a")],
    contradictedByEvidenceIds: [],
    facts: { demandSignal: "moderate" },
  },
  {
    id: evidenceId("e-willow-legal"),
    cemeteryId: cemeteryId("cemetery-willow-quay"),
    subject: "legal",
    observation: "Current fictional record supports eligibility under the objective rule.",
    source: source("willow-legal"),
    verification: "verified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [],
    facts: { legalEligibility: "eligible" },
  },
  {
    id: evidenceId("e-willow-access"),
    cemeteryId: cemeteryId("cemetery-willow-quay"),
    subject: "access",
    observation: "Ninety of one hundred recorded units have confirmed access.",
    source: source("willow-access"),
    verification: "verified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [],
    facts: { inventory: { totalUnits: 100, confirmedAccessibleUnits: 90, unknownUnits: 0 } },
  },
  {
    id: evidenceId("e-willow-demand-stale"),
    cemeteryId: cemeteryId("cemetery-willow-quay"),
    subject: "demand",
    observation: "An older, single fictional demand observation is retained for audit history.",
    source: source("willow-demand-stale", "2024-01-01"),
    verification: "unverified",
    corroboratingEvidenceIds: [],
    contradictedByEvidenceIds: [],
    facts: { demandSignal: "weak" },
  },
];

export const DEMO_SERVICE_AREAS: readonly CemeteryCountyServiceArea[] = [
  {
    cemeteryId: cemeteryId("cemetery-holloway"),
    countyId: countyId("county-flintmere"),
    coverageType: "primary",
    evidenceIds: [evidenceId("e-holloway-flintmere")],
  },
  {
    cemeteryId: cemeteryId("cemetery-holloway"),
    countyId: countyId("county-harrowbay"),
    coverageType: "secondary",
    evidenceIds: [evidenceId("e-holloway-harrowbay")],
  },
  {
    cemeteryId: cemeteryId("cemetery-cedar-vale"),
    countyId: countyId("county-harrowbay"),
    coverageType: "primary",
    evidenceIds: [],
  },
  {
    cemeteryId: cemeteryId("cemetery-northgate"),
    countyId: countyId("county-cindernook"),
    coverageType: "primary",
    evidenceIds: [],
  },
  {
    cemeteryId: cemeteryId("cemetery-willow-quay"),
    countyId: countyId("county-valebridge"),
    coverageType: "primary",
    evidenceIds: [],
  },
];

const BASELINE_RULES: readonly CemeteryRule[] = [
  { field: "transfer_eligibility", operator: "equals", value: "eligible" },
  { field: "county_coverage", operator: "exists", value: true },
  { field: "inventory_access", operator: "gte", value: DEMO_POLICY.minimumAccessCoverage },
  { field: "demand_signal", operator: "exists", value: true },
];

function ruleVersion(cemetery: CemeteryId): CemeteryRuleVersion {
  const draft: Omit<CemeteryRuleVersion, "immutableHash"> = {
    id: `rule-${cemetery}-v1` as CemeteryRuleVersion["id"],
    cemeteryId: cemetery,
    version: 1,
    rules: BASELINE_RULES,
    effectiveAt: DEMO_DATE,
  };
  return { ...draft, immutableHash: hashRuleVersion(draft) };
}

export const DEMO_RULE_VERSIONS: readonly CemeteryRuleVersion[] = DEMO_CEMETERIES.map((cemetery) => ruleVersion(cemetery.id));

function criteriaFor(caseIdentifier: TransferCaseId): CriteriaVersion {
  const version = 1;
  const criteriaHash = hashCriteriaVersion({ caseId: caseIdentifier, version, rules: BASELINE_RULES });
  return {
    id: `criteria-${criteriaHash}` as CriteriaVersion["id"],
    caseId: caseIdentifier,
    version,
    rules: BASELINE_RULES,
    createdAt: DEMO_DATE,
    criteriaHash,
  };
}

const HOLLOWAY_CASE_ID = caseId("case-flintmere-holloway");
const CEDAR_CASE_ID = caseId("case-harrowbay-cedar");
const NORTHGATE_CASE_ID = caseId("case-cindernook-northgate");
const WILLOW_CASE_ID = caseId("case-valebridge-willow");

export const DEMO_CRITERIA: readonly CriteriaVersion[] = [
  criteriaFor(HOLLOWAY_CASE_ID),
  criteriaFor(CEDAR_CASE_ID),
  criteriaFor(NORTHGATE_CASE_ID),
  criteriaFor(WILLOW_CASE_ID),
];

function caseFixture(
  id: TransferCaseId,
  countyIdValue: CountyId,
  cemetery: CemeteryId,
  stage: TransferCase["stage"],
): TransferCase {
  const gateResults = evaluateQualificationGates(cemetery, DEMO_EVIDENCE, DEMO_POLICY);
  const criteria = DEMO_CRITERIA.find((item) => item.caseId === id);
  if (!criteria) throw new Error("Fixture criteria missing.");
  return {
    id,
    countyId: countyIdValue,
    stage,
    candidateCemeteryIds: [cemetery],
    criteriaVersionId: criteria.id,
    gateResults,
    blockers: blockersForGates(gateResults, DEMO_DATE),
  };
}

/** Four deterministic cases cover pass, legal, access-unknown, and demand-stale paths. */
export const DEMO_CASES: readonly TransferCase[] = [
  caseFixture(HOLLOWAY_CASE_ID, countyId("county-flintmere"), cemeteryId("cemetery-holloway"), "ready_for_outreach"),
  caseFixture(CEDAR_CASE_ID, countyId("county-harrowbay"), cemeteryId("cemetery-cedar-vale"), "qualifying"),
  caseFixture(NORTHGATE_CASE_ID, countyId("county-cindernook"), cemeteryId("cemetery-northgate"), "qualifying"),
  caseFixture(WILLOW_CASE_ID, countyId("county-valebridge"), cemeteryId("cemetery-willow-quay"), "qualifying"),
];

const hollowayCriteria = DEMO_CRITERIA[0];
const hollowayGates = DEMO_CASES[0].gateResults;
const hollowayRuleVersion = DEMO_RULE_VERSIONS.find(
  (version) => version.cemeteryId === cemeteryId("cemetery-holloway"),
);
if (!hollowayRuleVersion) throw new Error("Fixture rule version missing.");

/** Historical roster is locked before the seed outreach attempt. */
export const DEMO_LOCKED_ROSTER: Roster = lockRosterForOutreach(
  deriveRoster({
    caseId: HOLLOWAY_CASE_ID,
    criteria: hollowayCriteria,
    generatedAt: DEMO_DATE,
    evidenceCutoffAt: DEMO_DATE,
    candidates: [
      {
        cemeteryId: cemeteryId("cemetery-holloway"),
        ruleVersionId: hollowayRuleVersion.id,
        gateResults: hollowayGates,
      },
    ],
  }),
  DEMO_DATE,
);

export const DEMO_OUTREACH_ATTEMPTS: readonly OutreachAttempt[] = [
  {
    id: "outreach-holloway-1" as OutreachAttempt["id"],
    caseId: HOLLOWAY_CASE_ID,
    rosterId: DEMO_LOCKED_ROSTER.id,
    cemeteryId: cemeteryId("cemetery-holloway"),
    initiatedAt: DEMO_DATE,
    channel: "email",
    status: "attempted",
  },
];

/** Shows the only permissible post-outreach change path: immutable, approved amendment. */
export const DEMO_APPROVED_AMENDMENT = createCriteriaAmendment({
  previous: hollowayCriteria,
  rules: BASELINE_RULES,
  reason: "Illustrative post-outreach review.",
  hasOutreach: true,
  approvedByComplianceAt: DEMO_DATE,
  createdAt: DEMO_DATE,
});

export const DEMO_SCENARIOS = {
  fullyQualified: "Flintmere: all three gates pass and a roster is locked before outreach.",
  legalConflict: "Harrowbay: a current restrictive observation blocks a conflicting older positive observation.",
  unknownAccess: "Cindernook: 15/100 confirmed access fails because 85 unknown units count against coverage.",
  staleDemand: "Valebridge: one old unverified demand observation is insufficient.",
} as const;

/** Guard used by the demo build and its verification script. */
export function validateDemoFixtures(): void {
  if (DEMO_COUNTIES.length !== 4 || DEMO_COUNTIES.some((county) => !county.fictional || !county.demoCode.startsWith("F-"))) {
    throw new Error("Demo must contain exactly four fictional counties with F- codes.");
  }
  if (DEMO_CEMETERIES.some((cemetery) => !cemetery.fictional)) {
    throw new Error("Demo cemetery fixtures must be fictional.");
  }
  if (DEMO_EVIDENCE.some((record) => !record.source.url.includes("example.test"))) {
    throw new Error("Demo evidence must not use a live or real source.");
  }
}
