/**
 * PlotBridge is a private diligence system. These types intentionally model
 * sourced research, registry scope, qualification, and outreach audit metadata
 * only; they do not describe a public transactional surface.
 */

export type Brand<Value, Name extends string> = Value & { readonly __brand: Name };
export type ID<Name extends string> = Brand<string, Name>;
export type CountyId = ID<"County">;
export type CemeteryId = ID<"Cemetery">;
export type EvidenceId = ID<"Evidence">;
export type RuleVersionId = ID<"RuleVersion">;
export type ScopeVersionId = ID<"ScopeVersion">;
export type CriteriaVersionId = ID<"CriteriaVersion">;
export type RosterId = ID<"Roster">;
export type TransferCaseId = ID<"TransferCase">;
export type OutreachAttemptId = ID<"OutreachAttempt">;

export type ISODate = `${number}-${number}-${number}`;
export type ConfidenceBand = "high" | "medium" | "low" | "insufficient";
export type VerificationState = "verified" | "corroborated" | "unverified" | "contradicted";
export type GateStatus = "pass" | "watch" | "block";
export type CaseStage = "draft" | "qualifying" | "ready_for_outreach" | "outreach_in_progress" | "closed";
export type LicensingPosition = "licensed" | "exempt_with_written_basis" | "required_not_held";
export type AccessDisposition = "permitted" | "prohibited" | "contradicted" | "unknown";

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

/** A cemetery can serve several counties; every relation must have evidence. */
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
  sourceClass: "official_record" | "cemetery_material" | "public_notice" | "other";
}

/** Values refer to the selected source record, never an inferred inventory total. */
export interface InventoryObservation {
  confirmedUnits: number | null;
  reportedUnits: number | null;
}

export interface EvidenceFacts {
  serviceAreaCountyId?: CountyId;
  licensingPosition?: LicensingPosition;
  /** Required when the position is exempt_with_written_basis. */
  writtenBasisLocator?: string;
  accessDisposition?: AccessDisposition;
  inventory?: InventoryObservation;
  demandSignal?: "strong" | "moderate" | "weak";
}

/**
 * `countyId` scopes legal evidence to its jurisdiction. Confidence is not stored
 * here: it is always computed from provenance and verification inputs.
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

/** Local, objectively testable cemetery policy. It never determines roster scope. */
export interface CemeteryRule {
  field: "access_policy" | "demand_policy" | "service_area";
  operator: "equals" | "exists" | "gte";
  value: string | number | boolean;
}

export interface CemeteryRuleVersion {
  id: RuleVersionId;
  cemeteryId: CemeteryId;
  version: number;
  rules: readonly CemeteryRule[];
  effectiveAt: ISODate;
  supersedesId?: RuleVersionId;
  immutableHash: string;
}

/**
 * Scope is a county registry snapshot. Membership may use only objective registry
 * facts and service-area evidence; qualification gates are deliberately absent.
 */
export interface CountyRosterScopeVersion {
  id: ScopeVersionId;
  countyId: CountyId;
  version: number;
  registryName: string;
  registryCutoffAt: ISODate;
  immutableHash: string;
}

export interface GateResult {
  gate: "legal" | "access" | "demand";
  status: GateStatus;
  confidence: ConfidenceBand;
  evidenceIds: readonly EvidenceId[];
  reasons: readonly string[];
}

/** A blocker is independent from stage so progress cannot hide unresolved risk. */
export interface CaseBlocker {
  id: string;
  kind:
    | "legal_unverified"
    | "legal_disqualified"
    | "legal_missing_written_basis"
    | "access_unknown"
    | "access_below_threshold"
    | "access_contradiction"
    | "demand_insufficient"
    | "stale_evidence"
    | "compliance_amendment_required";
  status: "open" | "resolved";
  createdAt: ISODate;
  evidenceIds: readonly EvidenceId[];
}

export interface ComplianceApproval {
  approverId: string;
  rationale: string;
  approvedAt: ISODate;
}

/** Append-only case criteria/protocol version, separate from registry roster scope. */
export interface CriteriaVersion {
  id: CriteriaVersionId;
  caseId: TransferCaseId;
  version: number;
  rules: readonly CemeteryRule[];
  createdAt: ISODate;
  criteriaHash: string;
  parentId?: CriteriaVersionId;
  amendmentReason?: string;
  approval?: ComplianceApproval;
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

/** Registry membership only. Qualification state is intentionally not present. */
export interface RosterEntry {
  cemeteryId: CemeteryId;
  registryEvidenceIds: readonly EvidenceId[];
}

/** A SHA-256 scope fingerprint is locked before outreach. */
export interface Roster {
  id: RosterId;
  countyId: CountyId;
  scopeVersionId: ScopeVersionId;
  scopeHash: string;
  generatedAt: ISODate;
  registryCutoffAt: ISODate;
  entries: readonly RosterEntry[];
  lockState: "unlocked" | "locked";
  lockedAt?: ISODate;
}

/** Audit metadata only; message bodies and attachments are deliberately excluded. */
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
  minimumConfirmedUnits: number;
  maximumUnknownShare: number;
  minimumDemandSignals: number;
  maximumEvidenceAgeDays: number;
  referenceDate: ISODate;
}
