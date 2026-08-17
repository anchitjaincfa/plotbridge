/** PlotBridge's private diligence domain. It intentionally excludes marketplace and transaction surfaces. */
export type Brand<Value, Name extends string> = Value & { readonly __brand: Name };
export type ID<Name extends string> = Brand<string, Name>;
export type CountyId = ID<"County">;
export type CemeteryId = ID<"Cemetery">;
export type EvidenceId = ID<"Evidence">;
export type RuleVersionId = ID<"RuleVersion">;
export type ScopeVersionId = ID<"ScopeVersion">;
export type PolicyVersionId = ID<"PolicyVersion">;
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
export type UnknownSensitivityBand = "none" | "low" | "moderate" | "high" | "critical";
export type CountyVerdict = "qualified" | "researching" | "blocked";

export type ReasonCode =
  | "LEGAL_REQUIRED_NOT_HELD"
  | "LEGAL_MISSING_ATTESTATION"
  | "LEGAL_MISSING_LOCATOR"
  | "LEGAL_MISSING_WRITTEN_BASIS"
  | "LEGAL_CONTRADICTION"
  | "LEGAL_STALE_OR_MISSING"
  | "ROSTER_UNLOCKED"
  | "ROSTER_BINDING_MISMATCH"
  | "ROSTER_SCOPE_MISMATCH"
  | "ROSTER_CROSS_COUNTY_ENTRY"
  | "ACCESS_CROSS_COUNTY_EVIDENCE"
  | "ACCESS_CONTRADICTION"
  | "ACCESS_INVENTORY_MISSING"
  | "ACCESS_COVERAGE_BELOW_THRESHOLD"
  | "ACCESS_CONFIRMED_UNITS_BELOW_MINIMUM"
  | "ACCESS_UNKNOWN_UNITS_ABOVE_BOUND"
  | "ACCESS_UNKNOWN_SHARE_ABOVE_BOUND"
  | "DEMAND_SIGNAL_INSUFFICIENT"
  | "DEMAND_SUPPLY_BELOW_MINIMUM"
  | "DEMAND_CONCENTRATION_ABOVE_BOUND"
  | "DEMAND_CONTRADICTION"
  | "EVIDENCE_FUTURE_DATED"
  | "EVIDENCE_STALE";

export interface County { id: CountyId; demoCode: `F-${string}`; label: string; fictional: true; }
export interface Cemetery { id: CemeteryId; displayName: string; fictional: true; }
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

export interface EvidenceAuthor { actorId: string; authoredAt: ISODate; }
export interface IndependentAttestation { attesterId: string; attestedAt: ISODate; rationale: string; }
export interface InventoryObservation { confirmedUnits: number | null; reportedUnits: number | null; }
export interface EvidenceFacts {
  serviceAreaCountyId?: CountyId;
  licensingPosition?: LicensingPosition;
  writtenBasisLocator?: string;
  accessDisposition?: AccessDisposition;
  inventory?: InventoryObservation;
  demandSignal?: "strong" | "moderate" | "weak";
}

/** Verified legal support requires non-empty locators plus independent attestation. */
export interface EvidenceRecord {
  id: EvidenceId;
  cemeteryId?: CemeteryId;
  countyId?: CountyId;
  subject: "legal" | "access" | "inventory" | "demand" | "service_area" | "rule";
  observation: string;
  source: SourceReference;
  author: EvidenceAuthor;
  independentAttestation?: IndependentAttestation;
  verification: VerificationState;
  corroboratingEvidenceIds: readonly EvidenceId[];
  contradictedByEvidenceIds: readonly EvidenceId[];
  facts: EvidenceFacts;
}

export interface EvidenceConfidence { score: number; band: ConfidenceBand; reasons: readonly string[]; }
export interface ComputedEvidenceRecord extends EvidenceRecord { confidence: EvidenceConfidence; }
export interface CemeteryRule { field: "access_policy" | "demand_policy" | "service_area"; operator: "equals" | "exists" | "gte"; value: string | number | boolean; }
export interface CemeteryRuleVersion { id: RuleVersionId; cemeteryId: CemeteryId; version: number; rules: readonly CemeteryRule[]; effectiveAt: ISODate; supersedesId?: RuleVersionId; immutableHash: string; }
export interface CountyRosterScopeVersion { id: ScopeVersionId; countyId: CountyId; version: number; registryName: string; registryCutoffAt: ISODate; immutableHash: string; }

export interface QualificationThresholds {
  minimumInventoryWeightedAccessCoverage: number;
  minimumConfirmedPermittedUnits: number;
  maximumUnknownInventoryUnits: number;
  maximumUnknownInventoryShare: number;
  minimumDemandSignals: number;
  minimumConfirmedPermittedSupply: number;
  maximumCemeterySupplyConcentration: number;
  maximumEvidenceAgeDays: number;
}

/** Every threshold is part of an append-only SHA-256 policy version. */
export interface QualificationPolicyVersion {
  id: PolicyVersionId;
  version: number;
  thresholds: QualificationThresholds;
  referenceDate: ISODate;
  effectiveAt: ISODate;
  immutableHash: string;
  parentId?: PolicyVersionId;
  amendmentReason?: string;
  approval?: ComplianceApproval;
}
/** Compatibility alias: callers should use a versioned policy, never loose thresholds. */
export type QualificationPolicy = QualificationPolicyVersion;

export interface GateResult {
  gate: "legal" | "access" | "demand";
  status: GateStatus;
  policyVersionId: PolicyVersionId;
  referenceDate: ISODate;
  confidence: ConfidenceBand;
  evidenceIds: readonly EvidenceId[];
  reasonCodes: readonly ReasonCode[];
  reasons: readonly string[];
  metrics?: Readonly<Record<string, number | string>>;
}

export interface CaseBlocker {
  id: string;
  kind: "legal_unverified" | "legal_disqualified" | "legal_missing_written_basis" | "access_unknown" | "access_below_threshold" | "access_contradiction" | "demand_insufficient" | "stale_evidence" | "compliance_amendment_required";
  status: "open" | "resolved";
  createdAt: ISODate;
  evidenceIds: readonly EvidenceId[];
  reasonCodes: readonly ReasonCode[];
}
export interface ComplianceApproval { approverId: string; rationale: string; approvedAt: ISODate; }
export interface CriteriaVersion { id: CriteriaVersionId; caseId: TransferCaseId; version: number; rules: readonly CemeteryRule[]; createdAt: ISODate; criteriaHash: string; parentId?: CriteriaVersionId; amendmentReason?: string; approval?: ComplianceApproval; }
/** Case stores durable workflow facts only. Gates and blockers are always freshly derived. */
export interface TransferCase { id: TransferCaseId; countyId: CountyId; stage: CaseStage; candidateCemeteryIds: readonly CemeteryId[]; criteriaVersionId: CriteriaVersionId; }

/** Registry membership only; county is repeated here to make cross-county substitution rejectable. */
export interface RosterEntry { cemeteryId: CemeteryId; countyId: CountyId; registryEvidenceIds: readonly EvidenceId[]; }
/** `commitmentHash` binds county, scope, cutoff, and canonical entries before outreach. */
export interface Roster {
  id: RosterId;
  countyId: CountyId;
  scopeVersionId: ScopeVersionId;
  scopeHash: string;
  commitmentHash: string;
  generatedAt: ISODate;
  registryCutoffAt: ISODate;
  entries: readonly RosterEntry[];
  lockState: "unlocked" | "locked";
  lockedAt?: ISODate;
}
export interface OutreachAttempt { id: OutreachAttemptId; caseId: TransferCaseId; rosterId: RosterId; cemeteryId: CemeteryId; initiatedAt: ISODate; channel: "phone" | "email" | "other"; status: "planned" | "attempted" | "completed" | "declined"; }
export interface TemporalCaseEvaluation { stage: CaseStage; verdict: CountyVerdict; gateResults: readonly GateResult[]; blockers: readonly CaseBlocker[]; referenceDate: ISODate; }
