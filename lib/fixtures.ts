import type {
  Cemetery, CemeteryCountyServiceArea, CemeteryId, CemeteryRule, CemeteryRuleVersion, County, CountyId, CountyRosterScopeVersion,
  CriteriaVersion, EvidenceId, EvidenceRecord, ISODate, OutreachAttempt, PolicyVersionId, QualificationPolicy, QualificationThresholds,
  Roster, SourceReference, TransferCase, TransferCaseId,
} from "./domain";
import {
  blockersForGates, createCriteriaAmendment, createInitialPolicy, createPolicyAmendment, deriveRoster, evaluateQualificationGates,
  hashCriteriaVersion, hashRuleVersion, hashScopeVersion, lockRosterForOutreach,
} from "./qualification";

export const DEMO_DATE = "2026-08-16" as const;
export const DEMO_THRESHOLDS: QualificationThresholds = {
  minimumInventoryWeightedAccessCoverage: 0.6,
  minimumConfirmedPermittedUnits: 60,
  maximumUnknownInventoryUnits: 30,
  maximumUnknownInventoryShare: 0.25,
  minimumDemandSignals: 2,
  minimumConfirmedPermittedSupply: 60,
  maximumCemeterySupplyConcentration: 0.4,
  maximumEvidenceAgeDays: 365,
};
/** Compatibility value for UI confidence rendering; authoritative locked policy is `DemoFixtureSet.policy`. */
export const DEMO_POLICY: QualificationPolicy = {
  id: "policy-demo-display" as PolicyVersionId, version: 1, thresholds: DEMO_THRESHOLDS, referenceDate: DEMO_DATE, effectiveAt: DEMO_DATE,
  immutableHash: "sha256-demo-display-policy-not-for-commitment",
};

const countyId = (value: string) => value as CountyId;
const cemeteryId = (value: string) => value as CemeteryId;
const evidenceId = (value: string) => value as EvidenceId;
const caseId = (value: string) => value as TransferCaseId;

export const DEMO_COUNTIES: readonly County[] = [
  { id: countyId("county-flintmere"), demoCode: "F-FLM", label: "Flintmere County", fictional: true },
  { id: countyId("county-harrowbay"), demoCode: "F-HBR", label: "Harrowbay County", fictional: true },
  { id: countyId("county-cindernook"), demoCode: "F-CRN", label: "Cindernook County", fictional: true },
  { id: countyId("county-dovetail"), demoCode: "F-DVT", label: "Dovetail County", fictional: true },
];
export const DEMO_CEMETERIES: readonly Cemetery[] = [
  { id: cemeteryId("cemetery-holloway"), displayName: "Holloway Memorial", fictional: true },
  { id: cemeteryId("cemetery-juniper"), displayName: "Juniper Rise", fictional: true },
  { id: cemeteryId("cemetery-larkspur"), displayName: "Larkspur Rest", fictional: true },
  { id: cemeteryId("cemetery-cedar-vale"), displayName: "Cedar Vale Grounds", fictional: true },
  { id: cemeteryId("cemetery-northgate"), displayName: "Northgate Rest", fictional: true },
  { id: cemeteryId("cemetery-dovetail"), displayName: "Dovetail Memorial", fictional: true },
  { id: cemeteryId("cemetery-dovetail-birch"), displayName: "Birch Lantern", fictional: true },
  { id: cemeteryId("cemetery-dovetail-ember"), displayName: "Ember Meadow", fictional: true },
  { id: cemeteryId("cemetery-dovetail-finch"), displayName: "Finch Hollow", fictional: true },
];

function source(slug: string, observedAt: ISODate = "2026-07-20"): SourceReference {
  return { publisher: "PlotBridge fictional records", url: `https://evidence.example.test/${slug}`, locator: `fixture:${slug}`, observedAt, retrievedAt: DEMO_DATE, sourceClass: "official_record" };
}
function observation(input: Omit<EvidenceRecord, "author" | "independentAttestation">): EvidenceRecord {
  return { ...input, author: { actorId: "researcher-fixture", authoredAt: DEMO_DATE }, independentAttestation: { attesterId: "reviewer-fixture", attestedAt: DEMO_DATE, rationale: "Independent fictional fixture review." } };
}

export const DEMO_EVIDENCE: readonly EvidenceRecord[] = [
  observation({ id: evidenceId("e-holloway-service"), cemeteryId: cemeteryId("cemetery-holloway"), countyId: countyId("county-flintmere"), subject: "service_area", observation: "Holloway is in the fictional Flintmere registry.", source: source("holloway-service"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-flintmere") } }),
  observation({ id: evidenceId("e-juniper-service"), cemeteryId: cemeteryId("cemetery-juniper"), countyId: countyId("county-flintmere"), subject: "service_area", observation: "Juniper is in the fictional Flintmere registry.", source: source("juniper-service"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-flintmere") } }),
  observation({ id: evidenceId("e-larkspur-service"), cemeteryId: cemeteryId("cemetery-larkspur"), countyId: countyId("county-flintmere"), subject: "service_area", observation: "Larkspur is in the fictional Flintmere registry.", source: source("larkspur-service"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-flintmere") } }),
  observation({ id: evidenceId("e-cedar-service"), cemeteryId: cemeteryId("cemetery-cedar-vale"), countyId: countyId("county-harrowbay"), subject: "service_area", observation: "Cedar is in the fictional Harrowbay registry.", source: source("cedar-service"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-harrowbay") } }),
  observation({ id: evidenceId("e-northgate-service"), cemeteryId: cemeteryId("cemetery-northgate"), countyId: countyId("county-cindernook"), subject: "service_area", observation: "Northgate is in the fictional Cindernook registry.", source: source("northgate-service"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-cindernook") } }),
  observation({ id: evidenceId("e-dovetail-service"), cemeteryId: cemeteryId("cemetery-dovetail"), countyId: countyId("county-dovetail"), subject: "service_area", observation: "Dovetail Memorial is in the fictional Dovetail registry.", source: source("dovetail-service"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-dovetail") } }),
  observation({ id: evidenceId("e-dovetail-birch-service"), cemeteryId: cemeteryId("cemetery-dovetail-birch"), countyId: countyId("county-dovetail"), subject: "service_area", observation: "Birch Lantern is in the fictional Dovetail registry.", source: source("dovetail-birch-service"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-dovetail") } }),
  observation({ id: evidenceId("e-dovetail-ember-service"), cemeteryId: cemeteryId("cemetery-dovetail-ember"), countyId: countyId("county-dovetail"), subject: "service_area", observation: "Ember Meadow is in the fictional Dovetail registry.", source: source("dovetail-ember-service"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-dovetail") } }),
  observation({ id: evidenceId("e-dovetail-finch-service"), cemeteryId: cemeteryId("cemetery-dovetail-finch"), countyId: countyId("county-dovetail"), subject: "service_area", observation: "Finch Hollow is in the fictional Dovetail registry.", source: source("dovetail-finch-service"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { serviceAreaCountyId: countyId("county-dovetail") } }),
  observation({ id: evidenceId("e-flintmere-legal"), countyId: countyId("county-flintmere"), subject: "legal", observation: "Flintmere record shows a current fictional license.", source: source("flintmere-legal"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { licensingPosition: "licensed" } }),
  observation({ id: evidenceId("e-harrowbay-legal"), countyId: countyId("county-harrowbay"), subject: "legal", observation: "Harrowbay requires a fictional license that is not held.", source: source("harrowbay-legal"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { licensingPosition: "required_not_held" } }),
  observation({ id: evidenceId("e-cindernook-legal"), countyId: countyId("county-cindernook"), subject: "legal", observation: "Cindernook record shows a current fictional license.", source: source("cindernook-legal"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { licensingPosition: "licensed" } }),
  observation({ id: evidenceId("e-dovetail-legal"), countyId: countyId("county-dovetail"), subject: "legal", observation: "Dovetail has a fictional exemption with written basis.", source: source("dovetail-legal"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { licensingPosition: "exempt_with_written_basis", writtenBasisLocator: "fixture:dovetail-memo" } }),
  observation({ id: evidenceId("e-holloway-access"), cemeteryId: cemeteryId("cemetery-holloway"), countyId: countyId("county-flintmere"), subject: "access", observation: "Forty units have confirmed permitted access.", source: source("holloway-access"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 40, reportedUnits: 40 } } }),
  observation({ id: evidenceId("e-juniper-access"), cemeteryId: cemeteryId("cemetery-juniper"), countyId: countyId("county-flintmere"), subject: "access", observation: "Thirty-five units have confirmed permitted access.", source: source("juniper-access"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 35, reportedUnits: 35 } } }),
  observation({ id: evidenceId("e-larkspur-access"), cemeteryId: cemeteryId("cemetery-larkspur"), countyId: countyId("county-flintmere"), subject: "access", observation: "Thirty units have confirmed permitted access.", source: source("larkspur-access"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 30, reportedUnits: 30 } } }),
  observation({ id: evidenceId("e-cedar-access"), cemeteryId: cemeteryId("cemetery-cedar-vale"), countyId: countyId("county-harrowbay"), subject: "access", observation: "Forty units have confirmed permitted access.", source: source("cedar-access"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 40, reportedUnits: 40 } } }),
  observation({ id: evidenceId("e-northgate-access"), cemeteryId: cemeteryId("cemetery-northgate"), countyId: countyId("county-cindernook"), subject: "access", observation: "Fifteen of one hundred units are confirmed; remaining inventory is unknown.", source: source("northgate-access"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "unknown", inventory: { confirmedUnits: 15, reportedUnits: 100 } } }),
  observation({ id: evidenceId("e-dovetail-access"), cemeteryId: cemeteryId("cemetery-dovetail"), countyId: countyId("county-dovetail"), subject: "access", observation: "Thirty units have confirmed permitted access in the historical fixture snapshot.", source: source("dovetail-access", "2026-02-01"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 30, reportedUnits: 30 } } }),
  observation({ id: evidenceId("e-dovetail-birch-access"), cemeteryId: cemeteryId("cemetery-dovetail-birch"), countyId: countyId("county-dovetail"), subject: "access", observation: "Thirty units have confirmed permitted access.", source: source("dovetail-birch-access"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 30, reportedUnits: 30 } } }),
  observation({ id: evidenceId("e-dovetail-ember-access"), cemeteryId: cemeteryId("cemetery-dovetail-ember"), countyId: countyId("county-dovetail"), subject: "access", observation: "Thirty units have confirmed permitted access.", source: source("dovetail-ember-access"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 30, reportedUnits: 30 } } }),
  observation({ id: evidenceId("e-dovetail-finch-access"), cemeteryId: cemeteryId("cemetery-dovetail-finch"), countyId: countyId("county-dovetail"), subject: "access", observation: "Thirty units have confirmed permitted access.", source: source("dovetail-finch-access"), verification: "verified", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { accessDisposition: "permitted", inventory: { confirmedUnits: 30, reportedUnits: 30 } } }),
  observation({ id: evidenceId("e-flintmere-demand-a"), countyId: countyId("county-flintmere"), subject: "demand", observation: "A current fictional county demand observation is documented.", source: source("flintmere-demand-a"), verification: "corroborated", corroboratingEvidenceIds: [evidenceId("e-flintmere-demand-b")], contradictedByEvidenceIds: [], facts: { demandSignal: "strong" } }),
  observation({ id: evidenceId("e-flintmere-demand-b"), countyId: countyId("county-flintmere"), subject: "demand", observation: "A second current fictional county demand observation is documented.", source: source("flintmere-demand-b", "2026-07-28"), verification: "corroborated", corroboratingEvidenceIds: [evidenceId("e-flintmere-demand-a")], contradictedByEvidenceIds: [], facts: { demandSignal: "moderate" } }),
  observation({ id: evidenceId("e-harrowbay-demand-a"), countyId: countyId("county-harrowbay"), subject: "demand", observation: "A current fictional county demand observation is documented.", source: source("harrowbay-demand-a"), verification: "corroborated", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { demandSignal: "strong" } }),
  observation({ id: evidenceId("e-harrowbay-demand-b"), countyId: countyId("county-harrowbay"), subject: "demand", observation: "A second fictional county demand observation is documented.", source: source("harrowbay-demand-b"), verification: "corroborated", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { demandSignal: "moderate" } }),
  observation({ id: evidenceId("e-cindernook-demand-a"), countyId: countyId("county-cindernook"), subject: "demand", observation: "A current fictional county demand observation is documented.", source: source("cindernook-demand-a"), verification: "corroborated", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { demandSignal: "strong" } }),
  observation({ id: evidenceId("e-cindernook-demand-b"), countyId: countyId("county-cindernook"), subject: "demand", observation: "A second fictional county demand observation is documented.", source: source("cindernook-demand-b"), verification: "corroborated", corroboratingEvidenceIds: [], contradictedByEvidenceIds: [], facts: { demandSignal: "moderate" } }),
  observation({ id: evidenceId("e-dovetail-demand-a"), countyId: countyId("county-dovetail"), subject: "demand", observation: "A current fictional Dovetail county demand observation is documented.", source: source("dovetail-demand-a"), verification: "corroborated", corroboratingEvidenceIds: [evidenceId("e-dovetail-demand-b")], contradictedByEvidenceIds: [], facts: { demandSignal: "strong" } }),
  observation({ id: evidenceId("e-dovetail-demand-b"), countyId: countyId("county-dovetail"), subject: "demand", observation: "A second fictional Dovetail county demand observation is documented.", source: source("dovetail-demand-b", "2026-07-28"), verification: "corroborated", corroboratingEvidenceIds: [evidenceId("e-dovetail-demand-a")], contradictedByEvidenceIds: [], facts: { demandSignal: "moderate" } }),
];

export const DEMO_SERVICE_AREAS: readonly CemeteryCountyServiceArea[] = DEMO_EVIDENCE.filter((record) => record.subject === "service_area" && record.cemeteryId && record.countyId).map((record) => ({ cemeteryId: record.cemeteryId as CemeteryId, countyId: record.countyId as CountyId, coverageType: "primary", evidenceIds: [record.id] }));
const BASELINE_RULES: readonly CemeteryRule[] = [{ field: "access_policy", operator: "gte", value: DEMO_THRESHOLDS.minimumInventoryWeightedAccessCoverage }, { field: "demand_policy", operator: "exists", value: true }, { field: "service_area", operator: "exists", value: true }];
const CASES = [
  { id: caseId("case-flintmere-holloway"), countyId: countyId("county-flintmere"), cemeteryId: cemeteryId("cemetery-holloway"), stage: "ready_for_outreach" as const },
  { id: caseId("case-harrowbay-cedar"), countyId: countyId("county-harrowbay"), cemeteryId: cemeteryId("cemetery-cedar-vale"), stage: "qualifying" as const },
  { id: caseId("case-cindernook-northgate"), countyId: countyId("county-cindernook"), cemeteryId: cemeteryId("cemetery-northgate"), stage: "qualifying" as const },
  { id: caseId("case-dovetail"), countyId: countyId("county-dovetail"), cemeteryId: cemeteryId("cemetery-dovetail"), stage: "outreach_in_progress" as const },
];

export interface DemoFixtureSet {
  counties: readonly County[]; cemeteries: readonly Cemetery[]; evidence: readonly EvidenceRecord[]; serviceAreas: readonly CemeteryCountyServiceArea[];
  policy: QualificationPolicy; policyAmendment: QualificationPolicy; ruleVersions: readonly CemeteryRuleVersion[]; scopeVersions: readonly CountyRosterScopeVersion[];
  criteria: readonly CriteriaVersion[]; rosters: readonly Roster[]; cases: readonly TransferCase[]; outreachAttempts: readonly OutreachAttempt[]; approvedAmendment: CriteriaVersion;
}
async function ruleVersion(cemetery: CemeteryId): Promise<CemeteryRuleVersion> { const draft: Omit<CemeteryRuleVersion, "immutableHash"> = { id: `rule-${cemetery}-v1` as CemeteryRuleVersion["id"], cemeteryId: cemetery, version: 1, rules: BASELINE_RULES, effectiveAt: DEMO_DATE }; return { ...draft, immutableHash: await hashRuleVersion(draft) }; }
async function scopeVersion(county: County): Promise<CountyRosterScopeVersion> { const draft: Omit<CountyRosterScopeVersion, "immutableHash"> = { id: `scope-${county.demoCode}-v1` as CountyRosterScopeVersion["id"], countyId: county.id, version: 1, registryName: `${county.label} fictional registry`, registryCutoffAt: DEMO_DATE }; return { ...draft, immutableHash: await hashScopeVersion(draft) }; }
async function criteria(caseIdentifier: TransferCaseId): Promise<CriteriaVersion> { const hash = await hashCriteriaVersion({ caseId: caseIdentifier, version: 1, rules: BASELINE_RULES }); return { id: `criteria-${hash}` as CriteriaVersion["id"], caseId: caseIdentifier, version: 1, rules: BASELINE_RULES, createdAt: DEMO_DATE, criteriaHash: hash }; }
function required<T>(value: T | undefined, label: string): T { if (value === undefined) throw new Error(`Fixture missing: ${label}`); return value; }

export async function buildDemoFixtures(): Promise<DemoFixtureSet> {
  const policy = await createInitialPolicy({ thresholds: DEMO_THRESHOLDS, referenceDate: DEMO_DATE, effectiveAt: DEMO_DATE });
  const [ruleVersions, scopeVersions, criteriaVersions] = await Promise.all([Promise.all(DEMO_CEMETERIES.map((item) => ruleVersion(item.id))), Promise.all(DEMO_COUNTIES.map(scopeVersion)), Promise.all(CASES.map((item) => criteria(item.id)))]);
  const entriesByCounty = new Map<CountyId, Roster["entries"]>([
    [countyId("county-flintmere"), [
      { cemeteryId: cemeteryId("cemetery-holloway"), countyId: countyId("county-flintmere"), registryEvidenceIds: [evidenceId("e-holloway-service")] },
      { cemeteryId: cemeteryId("cemetery-juniper"), countyId: countyId("county-flintmere"), registryEvidenceIds: [evidenceId("e-juniper-service")] },
      { cemeteryId: cemeteryId("cemetery-larkspur"), countyId: countyId("county-flintmere"), registryEvidenceIds: [evidenceId("e-larkspur-service")] },
    ]],
    [countyId("county-harrowbay"), [{ cemeteryId: cemeteryId("cemetery-cedar-vale"), countyId: countyId("county-harrowbay"), registryEvidenceIds: [evidenceId("e-cedar-service")] }]],
    [countyId("county-cindernook"), [{ cemeteryId: cemeteryId("cemetery-northgate"), countyId: countyId("county-cindernook"), registryEvidenceIds: [evidenceId("e-northgate-service")] }]],
    [countyId("county-dovetail"), [
      { cemeteryId: cemeteryId("cemetery-dovetail"), countyId: countyId("county-dovetail"), registryEvidenceIds: [evidenceId("e-dovetail-service")] },
      { cemeteryId: cemeteryId("cemetery-dovetail-birch"), countyId: countyId("county-dovetail"), registryEvidenceIds: [evidenceId("e-dovetail-birch-service")] },
      { cemeteryId: cemeteryId("cemetery-dovetail-ember"), countyId: countyId("county-dovetail"), registryEvidenceIds: [evidenceId("e-dovetail-ember-service")] },
      { cemeteryId: cemeteryId("cemetery-dovetail-finch"), countyId: countyId("county-dovetail"), registryEvidenceIds: [evidenceId("e-dovetail-finch-service")] },
    ]],
  ]);
  const rosters = await Promise.all(scopeVersions.map(async (scope) => lockRosterForOutreach(await deriveRoster({ countyId: scope.countyId, scope, generatedAt: DEMO_DATE, registryEntries: required(entriesByCounty.get(scope.countyId), scope.countyId) }), DEMO_DATE)));
  const rosterFor = (county: CountyId) => required(rosters.find((item) => item.countyId === county), county);
  const scopeFor = (county: CountyId) => required(scopeVersions.find((item) => item.countyId === county), county);
  const criteriaFor = (id: TransferCaseId) => required(criteriaVersions.find((item) => item.caseId === id), id);
  const cases = await Promise.all(CASES.map(async (item) => {
    const gateResults = await evaluateQualificationGates({ countyId: item.countyId, roster: rosterFor(item.countyId), scope: scopeFor(item.countyId), evidence: DEMO_EVIDENCE, policy });
    return { id: item.id, countyId: item.countyId, stage: item.stage, candidateCemeteryIds: [item.cemeteryId], criteriaVersionId: criteriaFor(item.id).id, gateResults, blockers: blockersForGates(gateResults, DEMO_DATE) } satisfies TransferCase;
  }));
  const outreachAttempts: readonly OutreachAttempt[] = [{ id: "outreach-holloway-1" as OutreachAttempt["id"], caseId: CASES[0].id, rosterId: rosterFor(countyId("county-flintmere")).id, cemeteryId: cemeteryId("cemetery-holloway"), initiatedAt: DEMO_DATE, channel: "email", status: "attempted" }];
  const policyAmendment = await createPolicyAmendment({ previous: policy, thresholds: { ...DEMO_THRESHOLDS, minimumInventoryWeightedAccessCoverage: 0.65 }, referenceDate: DEMO_DATE, effectiveAt: DEMO_DATE, reason: "Illustrative locked-roster policy review.", requesterId: "researcher-fixture", roster: rosterFor(countyId("county-flintmere")), outreachAttempts, approval: { approverId: "compliance-fixture", rationale: "Independent review of fixture threshold change.", approvedAt: DEMO_DATE } });
  const approvedAmendment = await createCriteriaAmendment({ previous: criteriaFor(CASES[0].id), rules: BASELINE_RULES, reason: "Illustrative post-outreach protocol review.", requesterId: "researcher-fixture", hasOutreach: true, approval: { approverId: "compliance-fixture", rationale: "Independent fixture review.", approvedAt: DEMO_DATE }, createdAt: DEMO_DATE });
  return { counties: DEMO_COUNTIES, cemeteries: DEMO_CEMETERIES, evidence: DEMO_EVIDENCE, serviceAreas: DEMO_SERVICE_AREAS, policy, policyAmendment, ruleVersions, scopeVersions, criteria: criteriaVersions, rosters, cases, outreachAttempts, approvedAmendment };
}

export const DEMO_SCENARIOS = {
  fullyQualified: "Flintmere: committed roster supply is diversified and all county gates pass.",
  legalConflict: "Harrowbay: required_not_held is a county legal disqualification.",
  unknownAccess: "Cindernook: unknown inventory remains denominator-weighted and blocks access.",
  dovetailExpiry: "Dovetail: an all-green baseline becomes access-blocked only after the reference date advances, while outreach stage is preserved.",
} as const;
export function validateDemoFixtures(): void {
  if (DEMO_COUNTIES.length !== 4 || DEMO_COUNTIES.some((county) => !county.fictional || !county.demoCode.startsWith("F-"))) throw new Error("Demo must contain exactly four fictional F- counties.");
  if (DEMO_CEMETERIES.some((cemetery) => !cemetery.fictional)) throw new Error("Demo cemeteries must be fictional.");
  if (DEMO_EVIDENCE.some((record) => !record.source.url.includes("example.test"))) throw new Error("Demo evidence must not use a live source.");
}
