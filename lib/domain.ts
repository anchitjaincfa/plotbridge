/**
 * PlotBridge's core is deliberately a diligence model, not a marketplace model.
 * These types contain only sourced research, qualification, roster, and outreach
 * audit metadata.
 */

export type Brand<Value, Name extends string> = Value & {
  readonly __brand: Name;
};

export type ID<Name extends string> = Brand<string, Name>;
export type CountyId = ID<"County">;
export type CemeteryId = ID<"Cemetery">;
export type EvidenceId = ID<"Evidence">;
export type RuleVersionId = ID<"RuleVersion">;
export type CriteriaVersionId = ID<"CriteriaVersion">;
export type RosterId = ID<"Roster">;
export type TransferCaseId = ID<"TransferCase">;
export type OutreachAttemptId = ID<"OutreachAttempt">;

export type ISODate = `${number}-${number}-${number}`;
export type ConfidenceBand = "high" | "medium" | "low" | "insufficient";
export type VerificationState =
  | "verified"
  | "corroborated"
  | "unverified"
  | "contradicted";
export type GateStatus = "pass" | "watch" | "block";
export type CaseStage =
  | "draft"
  | "qualifying"
  | "ready_for_outreach"
  | "outreach_in_progress"
  | "closed";

export interface County {
  id: CountyId;
  demoCode: `F-${string}`;
  label: string;
  fictional: true;
}

export interface Cemetery {
  id: CemeteryId;
  displayName: string;
  fictional: true;
}

/** A cemetery can serve one or more counties, and every link needs evidence. */
export interface CemeteryCountyServiceArea {
  cemeteryId: CemeteryId;
  countyId: CountyId;
  coverageType: "primary" | "secondary";
  evidenceIds: readonly EvidenceId[];
}

export interface SourceReference {
  publisher: string;
  url: string;
  locator: string;
  observedAt: ISODate;
  retrievedAt: ISODate;
  sourceClass:
    | "official_record"
    | "cemetery_material"
    | "public_notice"
    | "other";
}

export interface InventoryObservation {
  totalUnits: number | null;
  confirmedAccessibleUnits: number | null;
  /** Units that are asserted but not confirmed accessible. */
  unknownUnits: number | null;
}

export interface EvidenceFacts {
  legalEligibility?: "eligible" | "ineligible";
  serviceAreaCountyId?: CountyId;
  inventory?: InventoryObservation;
  demandSignal?: "strong" | "moderate" | "weak";
}

/**
 * Evidence stores source inputs only. Its confidence is calculated on read, which
 * prevents a user from directly promoting an unverified observation.
 */
export interface EvidenceRecord {
  id: EvidenceId;
  cemeteryId?: CemeteryId;
  countyId?: CountyId;
  subject: "legal" | "access" | "inventory" | "demand" | "service_area" | "rule";
  observation: string;
  source: SourceReference;
  verification: VerificationState;
  corroboratingEvidenceIds: readonly EvidenceId[];
  contradictedByEvidenceIds: readonly EvidenceId[];
  facts: EvidenceFacts;
}

export interface EvidenceConfidence {
  score: number;
  band: ConfidenceBand;
  reasons: readonly string[];
}

export interface ComputedEvidenceRecord extends EvidenceRecord {
  confidence: EvidenceConfidence;
}

export interface CemeteryRule {
  field: "transfer_eligibility" | "county_coverage" | "inventory_access" | "demand_signal";
  operator: "equals" | "exists" | "gte";
  value: string | number | boolean;
}

/** Versions are append-only and their normalized contents are hash-locked. */
export interface CemeteryRuleVersion {
  id: RuleVersionId;
  cemeteryId: CemeteryId;
  version: number;
  rules: readonly CemeteryRule[];
  effectiveAt: ISODate;
  supersedesId?: RuleVersionId;
  immutableHash: string;
}

export interface GateResult {
  gate: "legal" | "access" | "demand";
  status: GateStatus;
  confidence: ConfidenceBand;
  evidenceIds: readonly EvidenceId[];
  reasons: readonly string[];
}

/** Blockers are separate from stage so progress never hides unresolved risk. */
export interface CaseBlocker {
  id: string;
  kind:
    | "legal_unverified"
    | "legal_contradiction"
    | "access_unknown"
    | "access_below_threshold"
    | "demand_insufficient"
    | "stale_evidence"
    | "compliance_amendment_required";
  status: "open" | "resolved";
  createdAt: ISODate;
  evidenceIds: readonly EvidenceId[];
}

export interface CriteriaVersion {
  id: CriteriaVersionId;
  caseId: TransferCaseId;
  version: number;
  rules: readonly CemeteryRule[];
  createdAt: ISODate;
  criteriaHash: string;
  parentId?: CriteriaVersionId;
  amendmentReason?: string;
  approvedByComplianceAt?: ISODate;
}

export interface TransferCase {
  id: TransferCaseId;
  countyId: CountyId;
  stage: CaseStage;
  candidateCemeteryIds: readonly CemeteryId[];
  criteriaVersionId: CriteriaVersionId;
  gateResults: readonly GateResult[];
  blockers: readonly CaseBlocker[];
}

export interface RosterEntry {
  cemeteryId: CemeteryId;
  ruleVersionId: RuleVersionId;
  gateResults: readonly GateResult[];
}

/** A roster must be hash-locked before an outreach attempt can be recorded. */
export interface Roster {
  id: RosterId;
  caseId: TransferCaseId;
  criteriaVersionId: CriteriaVersionId;
  criteriaHash: string;
  generatedAt: ISODate;
  evidenceCutoffAt: ISODate;
  entries: readonly RosterEntry[];
  lockState: "unlocked" | "locked";
  lockedAt?: ISODate;
}

/** Metadata only: correspondence bodies and attachments do not belong here. */
export interface OutreachAttempt {
  id: OutreachAttemptId;
  caseId: TransferCaseId;
  rosterId: RosterId;
  cemeteryId: CemeteryId;
  initiatedAt: ISODate;
  channel: "phone" | "email" | "other";
  status: "planned" | "attempted" | "completed" | "declined";
}

export interface QualificationPolicy {
  minimumAccessCoverage: number;
  minimumDemandSignals: number;
  maximumEvidenceAgeDays: number;
  referenceDate: ISODate;
}
