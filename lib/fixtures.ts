import type {
  Cemetery,
  CemeteryCountyServiceArea,
  CemeteryId,
  CemeteryRule,
  CemeteryRuleVersion,
  County,
  CountyId,
  CountyRosterScopeVersion,
  CriteriaVersion,
  EvidenceId,
  EvidenceRecord,
  ISODate,
  OutreachAttempt,
  QualificationPolicy,
  Roster,
  SourceReference,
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
  hashScopeVersion,
  lockRosterForOutreach,
} from "./qualification";

/** Fixed inputs make this fixture set deterministic and entirely fictional. */
export const DEMO_DATE = "2026-08-16" as const;
export const DEMO_POLICY: QualificationPolicy = {
  minimumAccessCoverage: 0.8,
  minimumConfirmedUnits: 20,
  maximumUnknownShare: 0.25,
  minimumDemandSignals: 2,
  maximumEvidenceAgeDays: 180,
  referenceDate: DEMO_DATE,
};

const countyId = (value: string) => value as CountyId;
const cemeteryId = (value: string) => value as CemeteryId;
const evidenceId = (value: string) => value as EvidenceId;
const caseId = (value: string) => value as TransferCaseId;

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

function source(slug: string, observedAt: ISODate = "2026-07-20"): SourceReference {
  return {
    publisher: "PlotBridge fictional records",
    url: `https://evidence.example.test/${slug}`,
    locator: `fixture:${slug}`,
    observedAt,
    retrievedAt: DEMO_DATE,
    sourceClass: "official_record",
  };
}

/** Illustrative observations only; none identify a real place or organization. */
export const DEMO_EVIDENCE: readonly EvidenceRecord[] = [
  {
    id: evidenceId("e-holloway-flintmere"), cemeteryId: cemeteryId("cemetery-holloway"), countyId: countyId("county-flintmere"), subject: "service_area",
    observation: "Holloway Memorial is listed in the fictional Flintmere registry.", source: source("holloway-flintmere"), verification: "verified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-flintmere") },
  },
  {
    id: evidenceId("e-holloway-harrowbay"), cemeteryId: cemeteryId("cemetery-holloway"), countyId: countyId("county-harrowbay"), subject: "service_area",
    observation: "Holloway Memorial also appears in the fictional Harrowbay registry.", source: source("holloway-harrowbay"), verification: "verified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-harrowbay") },
  },
  {
    id: evidenceId("e-flintmere-legal"), countyId: countyId("county-flintmere"), subject: "legal",
    observation: "The fictional Flintmere jurisdiction record shows a current license.", source: source("flintmere-legal"), verification: "verified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { licensingPosition: "licensed" },
  },
  {
    id: evidenceId("e-harrowbay-legal"), countyId: countyId("county-harrowbay"), subject: "legal",
    observation: "The fictional Harrowbay jurisdiction requires a license that is not held.", source: source("harrowbay-legal"), verification: "verified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { licensingPosition: "required_not_held" },
  },
  {
    id: evidenceId("e-cindernook-legal"), countyId: countyId("county-cindernook"), subject: "legal",
    observation: "The fictional Cindernook jurisdiction record shows a current license.", source: source("cindernook-legal"), verification: "verified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { licensingPosition: "licensed" },
  },
  {
    id: evidenceId("e-valebridge-legal"), countyId: countyId("county-valebridge"), subject: "legal",
    observation: "The fictional Valebridge jurisdiction has an exemption supported by a written basis.", source: source("valebridge-legal"), verification: "verified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { licensingPosition: "exempt_with_written_basis", writtenBasisLocator: "fixture:valebridge-memo" },
  },
  {
    id: evidenceId("e-holloway-access"), cemeteryId: cemeteryId("cemetery-holloway"), subject: "access",
    observation: "Ninety-two confirmed units have permitted access.", source: source("holloway-access"), verification: "verified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 92, reportedUnits: 92 } },
  },
  {
    id: evidenceId("e-cedar-access"), cemeteryId: cemeteryId("cemetery-cedar-vale"), subject: "access",
    observation: "Forty confirmed units have permitted access.", source: source("cedar-access"), verification: "verified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 40, reportedUnits: 40 } },
  },
  {
    id: evidenceId("e-northgate-access"), cemeteryId: cemeteryId("cemetery-northgate"), subject: "access",
    observation: "Fifteen of one hundred reported units are confirmed; the registry access position remains unknown.", source: source("northgate-access"), verification: "verified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "unknown", inventory: { confirmedUnits: 15, reportedUnits: 100 } },
  },
  {
    id: evidenceId("e-willow-access"), cemeteryId: cemeteryId("cemetery-willow-quay"), subject: "access",
    observation: "Ninety confirmed units have permitted access.", source: source("willow-access"), verification: "verified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 90, reportedUnits: 100 } },
  },
  {
    id: evidenceId("e-holloway-demand-a"), cemeteryId: cemeteryId("cemetery-holloway"), subject: "demand",
    observation: "A current fictional demand observation is documented.", source: source("holloway-demand-a"), verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-holloway-demand-b")], contradictedByEvidenceIds: [], facts: { demandSignal: "strong" },
  },
  {
    id: evidenceId("e-holloway-demand-b"), cemeteryId: cemeteryId("cemetery-holloway"), subject: "demand",
    observation: "A second current fictional demand observation is documented.", source: source("holloway-demand-b", "2026-07-28"), verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-holloway-demand-a")], contradictedByEvidenceIds: [], facts: { demandSignal: "moderate" },
  },
  {
    id: evidenceId("e-cedar-demand-a"), cemeteryId: cemeteryId("cemetery-cedar-vale"), subject: "demand",
    observation: "A current fictional demand observation is documented.", source: source("cedar-demand-a"), verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-cedar-demand-b")], contradictedByEvidenceIds: [], facts: { demandSignal: "strong" },
  },
  {
    id: evidenceId("e-cedar-demand-b"), cemeteryId: cemeteryId("cemetery-cedar-vale"), subject: "demand",
    observation: "A second current fictional demand observation is documented.", source: source("cedar-demand-b"), verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-cedar-demand-a")], contradictedByEvidenceIds: [], facts: { demandSignal: "moderate" },
  },
  {
    id: evidenceId("e-northgate-demand-a"), cemeteryId: cemeteryId("cemetery-northgate"), subject: "demand",
    observation: "A current fictional demand observation is documented.", source: source("northgate-demand-a"), verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-northgate-demand-b")], contradictedByEvidenceIds: [], facts: { demandSignal: "strong" },
  },
  {
    id: evidenceId("e-northgate-demand-b"), cemeteryId: cemeteryId("cemetery-northgate"), subject: "demand",
    observation: "A second current fictional demand observation is documented.", source: source("northgate-demand-b"), verification: "corroborated",
    corroboratingEvidenceIds: [evidenceId("e-northgate-demand-a")], contradictedByEvidenceIds: [], facts: { demandSignal: "moderate" },
  },
  {
    id: evidenceId("e-willow-demand-stale"), cemeteryId: cemeteryId("cemetery-willow-quay"), subject: "demand",
    observation: "An old, unverified fictional demand observation is retained for audit history.", source: source("willow-demand-stale", "2024-01-01"), verification: "unverified",
    corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { demandSignal: "weak" },
  },
];

export const DEMO_SERVICE_AREAS: readonly CemeteryCountyServiceArea[] = [
  { cemeteryId: cemeteryId("cemetery-holloway"), countyId: countyId("county-flintmere"), coverageType: "primary", evidenceIds: [evidenceId("e-holloway-flintmere")] },
  { cemeteryId: cemeteryId("cemetery-holloway"), countyId: countyId("county-harrowbay"), coverageType: "secondary", evidenceIds: [evidenceId("e-holloway-harrowbay")] },
  { cemeteryId: cemeteryId("cemetery-cedar-vale"), countyId: countyId("county-harrowbay"), coverageType: "primary", evidenceIds: [] },
  { cemeteryId: cemeteryId("cemetery-northgate"), countyId: countyId("county-cindernook"), coverageType: "primary", evidenceIds: [] },
  { cemeteryId: cemeteryId("cemetery-willow-quay"), countyId: countyId("county-valebridge"), coverageType: "primary", evidenceIds: [] },
];

const BASELINE_RULES: readonly CemeteryRule[] = [
  { field: "access_policy", operator: "gte", value: DEMO_POLICY.minimumAccessCoverage },
  { field: "demand_policy", operator: "exists", value: true },
  { field: "service_area", operator: "exists", value: true },
];

const HOLLOWAY_CASE_ID = caseId("case-flintmere-holloway");
const CEDAR_CASE_ID = caseId("case-harrowbay-cedar");
const NORTHGATE_CASE_ID = caseId("case-cindernook-northgate");
const WILLOW_CASE_ID = caseId("case-valebridge-willow");

export interface DemoFixtureSet {
  counties: readonly County[];
  cemeteries: readonly Cemetery[];
  evidence: readonly EvidenceRecord[];
  serviceAreas: readonly CemeteryCountyServiceArea[];
  ruleVersions: readonly CemeteryRuleVersion[];
  scopeVersions: readonly CountyRosterScopeVersion[];
  criteria: readonly CriteriaVersion[];
  rosters: readonly Roster[];
  cases: readonly TransferCase[];
  outreachAttempts: readonly OutreachAttempt[];
  approvedAmendment: CriteriaVersion;
}

async function createRuleVersion(cemetery: CemeteryId): Promise<CemeteryRuleVersion> {
  const draft: Omit<CemeteryRuleVersion, "immutableHash"> = {
    id: `rule-${cemetery}-v1` as CemeteryRuleVersion["id"], cemeteryId: cemetery, version: 1, rules: BASELINE_RULES, effectiveAt: DEMO_DATE,
  };
  return { ...draft, immutableHash: await hashRuleVersion(draft) };
}

async function createScopeVersion(county: County): Promise<CountyRosterScopeVersion> {
  const draft: Omit<CountyRosterScopeVersion, "immutableHash"> = {
    id: `scope-${county.demoCode}-v1` as CountyRosterScopeVersion["id"], countyId: county.id, version: 1,
    registryName: `${county.label} fictional registry`, registryCutoffAt: DEMO_DATE,
  };
  return { ...draft, immutableHash: await hashScopeVersion(draft) };
}

async function createCriteria(caseIdentifier: TransferCaseId): Promise<CriteriaVersion> {
  const version = 1;
  const criteriaHash = await hashCriteriaVersion({ caseId: caseIdentifier, version, rules: BASELINE_RULES });
  return { id: `criteria-${criteriaHash}` as CriteriaVersion["id"], caseId: caseIdentifier, version, rules: BASELINE_RULES, createdAt: DEMO_DATE, criteriaHash };
}

function valueFor<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new Error(`Fixture value missing: ${label}`);
  return value;
}

function makeCase(input: {
  id: TransferCaseId;
  countyId: CountyId;
  cemeteryId: CemeteryId;
  stage: TransferCase["stage"];
  roster: Roster;
  criteria: CriteriaVersion;
}): TransferCase {
  const gateResults = evaluateQualificationGates({ countyId: input.countyId, cemeteryId: input.cemeteryId, roster: input.roster, evidence: DEMO_EVIDENCE, policy: DEMO_POLICY });
  return {
    id: input.id, countyId: input.countyId, stage: input.stage, candidateCemeteryIds: [input.cemeteryId], criteriaVersionId: input.criteria.id,
    gateResults, blockers: blockersForGates(gateResults, DEMO_DATE),
  };
}

/**
 * Async because all scope, criteria, and roster fingerprints are SHA-256 values.
 * Importers must build this explicit fixture set rather than rely on mutable module state.
 */
export async function buildDemoFixtures(): Promise<DemoFixtureSet> {
  const [ruleVersions, scopeVersions, criteria] = await Promise.all([
    Promise.all(DEMO_CEMETERIES.map((cemetery) => createRuleVersion(cemetery.id))),
    Promise.all(DEMO_COUNTIES.map(createScopeVersion)),
    Promise.all([createCriteria(HOLLOWAY_CASE_ID), createCriteria(CEDAR_CASE_ID), createCriteria(NORTHGATE_CASE_ID), createCriteria(WILLOW_CASE_ID)]),
  ]);
  const registryEntryByCounty = new Map<CountyId, readonly Roster["entries"]>([
    [countyId("county-flintmere"), [{ cemeteryId: cemeteryId("cemetery-holloway"), registryEvidenceIds: [evidenceId("e-holloway-flintmere")] }]],
    [countyId("county-harrowbay"), [{ cemeteryId: cemeteryId("cemetery-cedar-vale"), registryEvidenceIds: [] }]],
    [countyId("county-cindernook"), [{ cemeteryId: cemeteryId("cemetery-northgate"), registryEvidenceIds: [] }]],
    [countyId("county-valebridge"), [{ cemeteryId: cemeteryId("cemetery-willow-quay"), registryEvidenceIds: [] }]],
  ]);
  const rosters = await Promise.all(scopeVersions.map(async (scope) =>
    lockRosterForOutreach(await deriveRoster({
      countyId: scope.countyId, scope, generatedAt: DEMO_DATE,
      registryEntries: valueFor(registryEntryByCounty.get(scope.countyId), scope.countyId),
    }), DEMO_DATE),
  ));
  const rosterFor = (county: CountyId) => valueFor(rosters.find((roster) => roster.countyId === county), county);
  const criteriaFor = (id: TransferCaseId) => valueFor(criteria.find((item) => item.caseId === id), id);
  const cases: readonly TransferCase[] = [
    makeCase({ id: HOLLOWAY_CASE_ID, countyId: countyId("county-flintmere"), cemeteryId: cemeteryId("cemetery-holloway"), stage: "ready_for_outreach", roster: rosterFor(countyId("county-flintmere")), criteria: criteriaFor(HOLLOWAY_CASE_ID) }),
    makeCase({ id: CEDAR_CASE_ID, countyId: countyId("county-harrowbay"), cemeteryId: cemeteryId("cemetery-cedar-vale"), stage: "qualifying", roster: rosterFor(countyId("county-harrowbay")), criteria: criteriaFor(CEDAR_CASE_ID) }),
    makeCase({ id: NORTHGATE_CASE_ID, countyId: countyId("county-cindernook"), cemeteryId: cemeteryId("cemetery-northgate"), stage: "qualifying", roster: rosterFor(countyId("county-cindernook")), criteria: criteriaFor(NORTHGATE_CASE_ID) }),
    makeCase({ id: WILLOW_CASE_ID, countyId: countyId("county-valebridge"), cemeteryId: cemeteryId("cemetery-willow-quay"), stage: "qualifying", roster: rosterFor(countyId("county-valebridge")), criteria: criteriaFor(WILLOW_CASE_ID) }),
  ];
  const approvedAmendment = await createCriteriaAmendment({
    previous: criteriaFor(HOLLOWAY_CASE_ID), rules: BASELINE_RULES, reason: "Illustrative post-outreach review.", requesterId: "researcher-fixture",
    hasOutreach: true, approval: { approverId: "compliance-fixture", rationale: "Independent review confirms the amendment.", approvedAt: DEMO_DATE }, createdAt: DEMO_DATE,
  });
  return {
    counties: DEMO_COUNTIES, cemeteries: DEMO_CEMETERIES, evidence: DEMO_EVIDENCE, serviceAreas: DEMO_SERVICE_AREAS,
    ruleVersions, scopeVersions, criteria, rosters, cases,
    outreachAttempts: [{ id: "outreach-holloway-1" as OutreachAttempt["id"], caseId: HOLLOWAY_CASE_ID, rosterId: rosterFor(countyId("county-flintmere")).id, cemeteryId: cemeteryId("cemetery-holloway"), initiatedAt: DEMO_DATE, channel: "email", status: "attempted" }],
    approvedAmendment,
  };
}

export const DEMO_SCENARIOS = {
  fullyQualified: "Flintmere: registry scope is locked; legal, aggregate access, and demand pass.",
  legalConflict: "Harrowbay: required_not_held is a county legal disqualification, independent of cemetery policy.",
  unknownAccess: "Cindernook: unknown access remains in the locked roster denominator and blocks the threshold.",
  staleDemand: "Valebridge: a licensing exemption has a written basis, but stale demand remains insufficient.",
} as const;

export function validateDemoFixtures(): void {
  if (DEMO_COUNTIES.length !== 4 || DEMO_COUNTIES.some((county) => !county.fictional || !county.demoCode.startsWith("F-"))) {
    throw new Error("Demo must contain exactly four fictional counties with F- codes.");
  }
  if (DEMO_CEMETERIES.some((cemetery) => !cemetery.fictional)) throw new Error("Demo cemetery fixtures must be fictional.");
  if (DEMO_EVIDENCE.some((record) => !record.source.url.includes("example.test"))) throw new Error("Demo evidence must not use a live or real source.");
}
