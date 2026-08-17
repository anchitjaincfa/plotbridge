import type {
  CaseBlocker,
  CemeteryId,
  CemeteryRule,
  CemeteryRuleVersion,
  ComputedEvidenceRecord,
  ConfidenceBand,
  CountyId,
  CountyRosterScopeVersion,
  CountyVerdict,
  CriteriaVersion,
  EvidenceConfidence,
  EvidenceRecord,
  GateResult,
  PolicyVersionId,
  QualificationPolicy,
  QualificationPolicyVersion,
  QualificationThresholds,
  ReasonCode,
  Roster,
  RosterEntry,
  ScopeVersionId,
  TemporalCaseEvaluation,
  TransferCase,
  TransferCaseId,
  UnknownSensitivityBand,
  OutreachAttempt,
} from "./domain";

const DAY_MS = 24 * 60 * 60 * 1000;

export function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(object[key])}`).join(",")}}`;
}

/** SHA-256 fingerprint; tamper evidence requires comparison with the committed audit value. */
export async function hashObject(value: unknown): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto SHA-256 is required.");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(stableSerialize(value)));
  return `sha256-${Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function dateDeltaDays(date: string, referenceDate: QualificationPolicy["referenceDate"]): number {
  const at = Date.parse(`${date}T00:00:00.000Z`);
  const reference = Date.parse(`${referenceDate}T00:00:00.000Z`);
  return Number.isFinite(at) && Number.isFinite(reference) ? Math.floor((reference - at) / DAY_MS) : Number.NEGATIVE_INFINITY;
}

export function evidenceTemporalState(record: EvidenceRecord, policy: QualificationPolicy, referenceDate = policy.referenceDate): "future" | "current" | "stale" {
  const age = dateDeltaDays(record.source.observedAt, referenceDate);
  if (age < 0) return "future";
  return age <= policy.thresholds.maximumEvidenceAgeDays ? "current" : "stale";
}

export function hasIndependentAttestation(record: EvidenceRecord): boolean {
  return Boolean(
    record.author.actorId.trim() &&
    record.independentAttestation?.attesterId.trim() &&
    record.independentAttestation.attesterId !== record.author.actorId &&
    record.independentAttestation.rationale.trim(),
  );
}

function confidenceRank(band: ConfidenceBand): number { return { insufficient: 0, low: 1, medium: 2, high: 3 }[band]; }
function bandFor(score: number): ConfidenceBand { return score >= 80 ? "high" : score >= 60 ? "medium" : score >= 35 ? "low" : "insufficient"; }
function current(record: EvidenceRecord, policy: QualificationPolicy, referenceDate: QualificationPolicy["referenceDate"]): boolean { return evidenceTemporalState(record, policy, referenceDate) === "current"; }
function unique<T>(values: readonly T[]): T[] { return [...new Set(values)]; }

const HARD_BLOCK_REASON_CODES = new Set<ReasonCode>([
  "LEGAL_REQUIRED_NOT_HELD",
  "LEGAL_MISSING_ATTESTATION",
  "LEGAL_MISSING_LOCATOR",
  "LEGAL_MISSING_WRITTEN_BASIS",
  "LEGAL_CONTRADICTION",
  "LEGAL_STALE_OR_MISSING",
  "ROSTER_UNLOCKED",
  "ROSTER_BINDING_MISMATCH",
  "ROSTER_SCOPE_MISMATCH",
  "ROSTER_CROSS_COUNTY_ENTRY",
  "ACCESS_CROSS_COUNTY_EVIDENCE",
  "ACCESS_CONTRADICTION",
  "DEMAND_CONTRADICTION",
  "EVIDENCE_FUTURE_DATED",
  "EVIDENCE_STALE",
]);

/** Unknown or threshold-gap evidence is actionable research, never silently a pass. */
function statusForReasons(reasonCodes: readonly ReasonCode[]): "pass" | "watch" | "block" {
  if (reasonCodes.length === 0) return "pass";
  return reasonCodes.some((code) => HARD_BLOCK_REASON_CODES.has(code)) ? "block" : "watch";
}

/** Future-dated evidence receives zero recency credit and cannot be current support. */
export function computeEvidenceConfidence(record: EvidenceRecord, policy: QualificationPolicy, referenceDate = policy.referenceDate): EvidenceConfidence {
  if (record.verification === "contradicted" || record.contradictedByEvidenceIds.length > 0) {
    return { score: 0, band: "insufficient", reasons: ["contradicted evidence cannot support a qualification gate"] };
  }
  const temporal = evidenceTemporalState(record, policy, referenceDate);
  const sourceScore = { official_record: 30, cemetery_material: 24, public_notice: 20, other: 10 }[record.source.sourceClass];
  const verified = record.verification === "verified" && hasIndependentAttestation(record);
  const verificationScore = record.verification === "verified" ? (verified ? 35 : 8) : record.verification === "corroborated" ? 27 : 8;
  const age = dateDeltaDays(record.source.observedAt, referenceDate);
  const recencyScore = temporal === "future" || temporal === "stale" ? 0 : age <= 30 ? 25 : age <= 90 ? 18 : 9;
  const corroborationScore = Math.min(10, record.corroboratingEvidenceIds.length * 5);
  const score = Math.min(100, sourceScore + verificationScore + recencyScore + corroborationScore);
  return {
    score,
    band: bandFor(score),
    reasons: [
      `${record.source.sourceClass.replaceAll("_", " ")} source`,
      temporal === "future" ? "future-dated: no recency credit" : temporal === "stale" ? "stale observation" : `${age} days old`,
      verified ? "independently attested" : record.verification === "verified" ? "verified status lacks independent attestation" : record.verification,
      ...(corroborationScore > 0 ? ["corroborated"] : []),
    ],
  };
}

export function withComputedConfidence(record: EvidenceRecord, policy: QualificationPolicy, referenceDate = policy.referenceDate): ComputedEvidenceRecord {
  return { ...record, confidence: computeEvidenceConfidence(record, policy, referenceDate) };
}

export function selectEvidenceByConfidenceThenRecency(records: readonly EvidenceRecord[], policy: QualificationPolicy, referenceDate = policy.referenceDate): EvidenceRecord | undefined {
  return [...records].sort((left, right) => {
    const score = computeEvidenceConfidence(right, policy, referenceDate).score - computeEvidenceConfidence(left, policy, referenceDate).score;
    return score || right.source.observedAt.localeCompare(left.source.observedAt);
  })[0];
}

function highestBand(records: readonly EvidenceRecord[], policy: QualificationPolicy, referenceDate: QualificationPolicy["referenceDate"]): ConfidenceBand {
  return records.reduce<ConfidenceBand>((best, record) => {
    const band = computeEvidenceConfidence(record, policy, referenceDate).band;
    return confidenceRank(band) > confidenceRank(best) ? band : best;
  }, "insufficient");
}

function gate(input: Omit<GateResult, "policyVersionId" | "referenceDate"> & { policy: QualificationPolicy; referenceDate: QualificationPolicy["referenceDate"] }): GateResult {
  return { ...input, policyVersionId: input.policy.id, referenceDate: input.referenceDate };
}

function legalSupportIsValid(record: EvidenceRecord, policy: QualificationPolicy, referenceDate: QualificationPolicy["referenceDate"]): boolean {
  return current(record, policy, referenceDate) &&
    record.verification === "verified" &&
    hasIndependentAttestation(record) &&
    Boolean(record.source.locator.trim());
}

/** Legal is jurisdiction-scoped and requires source locator plus independent attestation. */
export function evaluateLegalGate(countyId: CountyId, evidence: readonly EvidenceRecord[], policy: QualificationPolicy, referenceDate = policy.referenceDate): GateResult {
  const records = evidence.filter((record) => record.subject === "legal" && record.countyId === countyId);
  const future = records.filter((record) => evidenceTemporalState(record, policy, referenceDate) === "future");
  const currentRecords = records.filter((record) => current(record, policy, referenceDate));
  const disqualifying = currentRecords.find((record) => record.facts.licensingPosition === "required_not_held");
  if (disqualifying) return gate({ gate: "legal", status: "block", policy, referenceDate, confidence: computeEvidenceConfidence(disqualifying, policy, referenceDate).band, evidenceIds: [disqualifying.id], reasonCodes: ["LEGAL_REQUIRED_NOT_HELD"], reasons: ["Jurisdiction requires a license that is not held."] });
  const contradiction = currentRecords.find((record) => record.verification === "contradicted" || record.contradictedByEvidenceIds.length > 0);
  if (contradiction) return gate({ gate: "legal", status: "block", policy, referenceDate, confidence: "insufficient", evidenceIds: [contradiction.id], reasonCodes: ["LEGAL_CONTRADICTION"], reasons: ["Jurisdictional licensing evidence is contradicted."] });
  const exempt = currentRecords.find((record) => record.facts.licensingPosition === "exempt_with_written_basis");
  if (exempt && !exempt.facts.writtenBasisLocator?.trim()) return gate({ gate: "legal", status: "block", policy, referenceDate, confidence: computeEvidenceConfidence(exempt, policy, referenceDate).band, evidenceIds: [exempt.id], reasonCodes: ["LEGAL_MISSING_WRITTEN_BASIS"], reasons: ["Exempt position requires a written basis locator."] });
  const valid = currentRecords.find((record) =>
    (record.facts.licensingPosition === "licensed" || record.facts.licensingPosition === "exempt_with_written_basis") && legalSupportIsValid(record, policy, referenceDate),
  );
  if (valid) return gate({ gate: "legal", status: "pass", policy, referenceDate, confidence: computeEvidenceConfidence(valid, policy, referenceDate).band, evidenceIds: [valid.id], reasonCodes: [], reasons: [valid.facts.licensingPosition === "licensed" ? "Current independently attested jurisdictional license." : "Current independently attested exemption with written basis."] });
  const missingLocator = currentRecords.find((record) => !record.source.locator.trim());
  const missingAttestation = currentRecords.find((record) => record.verification === "verified" && !hasIndependentAttestation(record));
  return gate({
    gate: "legal", status: "block", policy, referenceDate, confidence: highestBand(currentRecords, policy, referenceDate), evidenceIds: records.map((record) => record.id),
    reasonCodes: missingLocator ? ["LEGAL_MISSING_LOCATOR"] : missingAttestation ? ["LEGAL_MISSING_ATTESTATION"] : future.length > 0 ? ["EVIDENCE_FUTURE_DATED"] : ["LEGAL_STALE_OR_MISSING"],
    reasons: [missingLocator ? "Legal evidence requires a source locator." : missingAttestation ? "Verified legal evidence requires a different independent attester." : future.length > 0 ? "Future-dated legal evidence cannot support the reference date." : "Jurisdictional legal support is stale, missing, or not verified."],
  });
}

export async function hashPolicyVersion(input: Omit<QualificationPolicyVersion, "id" | "immutableHash">): Promise<string> {
  return hashObject({ version: input.version, thresholds: input.thresholds, referenceDate: input.referenceDate, effectiveAt: input.effectiveAt, parentId: input.parentId ?? null });
}

export async function createInitialPolicy(input: { thresholds: QualificationThresholds; referenceDate: QualificationPolicy["referenceDate"]; effectiveAt: string }): Promise<QualificationPolicyVersion> {
  const draft = { version: 1, thresholds: input.thresholds, referenceDate: input.referenceDate, effectiveAt: input.effectiveAt } as Omit<QualificationPolicyVersion, "id" | "immutableHash">;
  const immutableHash = await hashPolicyVersion(draft);
  return { ...draft, id: `policy-${immutableHash}` as PolicyVersionId, immutableHash };
}

export function policyChangeRequiresApproval(input: { roster: Roster; outreachAttempts: readonly OutreachAttempt[] }): boolean {
  return input.roster.lockState === "locked" || input.outreachAttempts.some((attempt) => attempt.rosterId === input.roster.id);
}

/** Threshold changes are append-only; an independent approval is required once a roster is locked or used. */
export async function createPolicyAmendment(input: {
  previous: QualificationPolicyVersion;
  thresholds: QualificationThresholds;
  referenceDate: QualificationPolicy["referenceDate"];
  effectiveAt: string;
  reason: string;
  requesterId: string;
  roster: Roster;
  outreachAttempts: readonly OutreachAttempt[];
  approval?: QualificationPolicyVersion["approval"];
}): Promise<QualificationPolicyVersion> {
  if (!input.reason.trim()) throw new Error("Policy amendment requires a rationale.");
  if (policyChangeRequiresApproval(input)) {
    if (!input.approval?.approverId || !input.approval.rationale.trim()) throw new Error("Locked roster policy amendment requires approver identity and rationale.");
    if (input.approval.approverId === input.requesterId) throw new Error("Requester cannot approve a locked-roster policy amendment.");
  }
  const draft = {
    version: input.previous.version + 1, thresholds: input.thresholds, referenceDate: input.referenceDate, effectiveAt: input.effectiveAt,
    parentId: input.previous.id, amendmentReason: input.reason, approval: input.approval,
  } as Omit<QualificationPolicyVersion, "id" | "immutableHash">;
  const immutableHash = await hashPolicyVersion(draft);
  return { ...draft, id: `policy-${immutableHash}` as PolicyVersionId, immutableHash };
}

export async function hashRuleVersion(version: Omit<CemeteryRuleVersion, "immutableHash">): Promise<string> { return hashObject({ cemeteryId: version.cemeteryId, version: version.version, rules: version.rules, effectiveAt: version.effectiveAt, supersedesId: version.supersedesId ?? null }); }
export async function hashScopeVersion(version: Omit<CountyRosterScopeVersion, "immutableHash">): Promise<string> { return hashObject({ countyId: version.countyId, version: version.version, registryName: version.registryName, registryCutoffAt: version.registryCutoffAt }); }
export async function hashCriteriaVersion(input: { caseId: TransferCaseId; version: number; rules: readonly CemeteryRule[]; parentId?: string }): Promise<string> { return hashObject({ caseId: input.caseId, version: input.version, rules: input.rules, parentId: input.parentId ?? null }); }

function canonicalEntries(entries: readonly RosterEntry[]): RosterEntry[] {
  return [...entries].sort((left, right) => left.cemeteryId.localeCompare(right.cemeteryId)).map((entry) => ({ ...entry, registryEvidenceIds: [...entry.registryEvidenceIds].sort() }));
}
async function rosterCommitment(countyId: CountyId, scope: CountyRosterScopeVersion, entries: readonly RosterEntry[]): Promise<string> {
  return hashObject({ countyId, scopeVersionId: scope.id, scopeHash: scope.immutableHash, registryCutoffAt: scope.registryCutoffAt, entries: canonicalEntries(entries) });
}

/** Registry scope is objective-only. Every entry must explicitly bind to the roster county. */
export async function deriveRoster(input: { countyId: CountyId; scope: CountyRosterScopeVersion; generatedAt: Roster["generatedAt"]; registryEntries: readonly RosterEntry[] }): Promise<Roster> {
  if (input.scope.countyId !== input.countyId) throw new Error("Roster county must match registry scope county.");
  if (input.registryEntries.some((entry) => entry.countyId !== input.countyId)) throw new Error("Cross-county registry entry cannot be committed.");
  const entries = canonicalEntries(input.registryEntries);
  if (new Set(entries.map((entry) => entry.cemeteryId)).size !== entries.length) throw new Error("Roster contains duplicate registry membership.");
  const commitmentHash = await rosterCommitment(input.countyId, input.scope, entries);
  return { id: `roster-${commitmentHash}` as Roster["id"], countyId: input.countyId, scopeVersionId: input.scope.id, scopeHash: input.scope.immutableHash, commitmentHash, generatedAt: input.generatedAt, registryCutoffAt: input.scope.registryCutoffAt, entries, lockState: "unlocked" };
}
export function lockRosterForOutreach(roster: Roster, lockedAt: Roster["generatedAt"]): Roster { return roster.lockState === "locked" ? roster : { ...roster, lockState: "locked", lockedAt }; }

export async function verifyRosterBinding(input: { roster: Roster; scope: CountyRosterScopeVersion; expectedCountyId: CountyId }): Promise<ReasonCode | undefined> {
  if (input.roster.lockState !== "locked") return "ROSTER_UNLOCKED";
  if (input.scope.countyId !== input.expectedCountyId || input.roster.countyId !== input.expectedCountyId) return "ROSTER_SCOPE_MISMATCH";
  if (input.roster.scopeVersionId !== input.scope.id || input.roster.scopeHash !== input.scope.immutableHash) return "ROSTER_SCOPE_MISMATCH";
  if (input.roster.entries.some((entry) => entry.countyId !== input.expectedCountyId)) return "ROSTER_CROSS_COUNTY_ENTRY";
  const expectedHash = await rosterCommitment(input.roster.countyId, input.scope, input.roster.entries);
  return expectedHash === input.roster.commitmentHash ? undefined : "ROSTER_BINDING_MISMATCH";
}

export function assertOutreachAllowed(roster: Roster, scopeVersionId: ScopeVersionId, cemeteryId: CemeteryId): void {
  if (roster.lockState !== "locked") throw new Error("Roster must be locked before outreach.");
  if (roster.scopeVersionId !== scopeVersionId || !roster.commitmentHash.startsWith("sha256-")) throw new Error("Roster must retain its committed SHA-256 scope binding.");
  if (!roster.entries.some((entry) => entry.cemeteryId === cemeteryId && entry.countyId === roster.countyId)) throw new Error("Outreach target is not in the committed county roster.");
}

export interface CountyInventoryAssessment {
  selectedEvidenceIds: readonly EvidenceRecord["id"][];
  reasonCodes: readonly ReasonCode[];
  totalReportedUnits: number;
  confirmedPermittedUnits: number;
  unknownInventoryUnits: number;
  unknownInventoryShare: number;
  unknownSensitivity: UnknownSensitivityBand;
  supplyByCemetery: ReadonlyMap<CemeteryId, number>;
  confidence: ConfidenceBand;
}
function sensitivity(share: number): UnknownSensitivityBand { return share === 0 ? "none" : share <= 0.1 ? "low" : share <= 0.25 ? "moderate" : share <= 0.5 ? "high" : "critical"; }

/** Collects inventory only from the locked county commitment and rejects cross-county access records. */
export async function assessCountyInventory(input: { roster: Roster; scope: CountyRosterScopeVersion; expectedCountyId: CountyId; evidence: readonly EvidenceRecord[]; policy: QualificationPolicy; referenceDate?: QualificationPolicy["referenceDate"] }): Promise<CountyInventoryAssessment> {
  const referenceDate = input.referenceDate ?? input.policy.referenceDate;
  const bindingError = await verifyRosterBinding({ roster: input.roster, scope: input.scope, expectedCountyId: input.expectedCountyId });
  if (bindingError) return { selectedEvidenceIds: [], reasonCodes: [bindingError], totalReportedUnits: 0, confirmedPermittedUnits: 0, unknownInventoryUnits: 0, unknownInventoryShare: 1, unknownSensitivity: "critical", supplyByCemetery: new Map(), confidence: "insufficient" };
  let totalReportedUnits = 0;
  let confirmedPermittedUnits = 0;
  let unknownInventoryUnits = 0;
  const selected: EvidenceRecord[] = [];
  const reasonCodes: ReasonCode[] = [];
  const supplyByCemetery = new Map<CemeteryId, number>();
  for (const entry of input.roster.entries) {
    const allAccess = input.evidence.filter((record) => record.subject === "access" && record.cemeteryId === entry.cemeteryId);
    if (allAccess.some((record) => record.countyId && record.countyId !== input.expectedCountyId)) reasonCodes.push("ACCESS_CROSS_COUNTY_EVIDENCE");
    const countyAccess = allAccess.filter((record) => record.countyId === input.expectedCountyId);
    if (countyAccess.some((record) => record.verification === "contradicted" || record.contradictedByEvidenceIds.length > 0 || record.facts.accessDisposition === "contradicted")) reasonCodes.push("ACCESS_CONTRADICTION");
    const chosen = selectEvidenceByConfidenceThenRecency(countyAccess.filter((record) => current(record, input.policy, referenceDate)), input.policy, referenceDate);
    if (!chosen) {
      if (countyAccess.some((record) => evidenceTemporalState(record, input.policy, referenceDate) === "stale")) reasonCodes.push("EVIDENCE_STALE");
      reasonCodes.push("ACCESS_INVENTORY_MISSING");
      continue;
    }
    const inventory = chosen.facts.inventory;
    const reportedUnits = inventory?.reportedUnits ?? null;
    const confirmedUnits = inventory?.confirmedUnits ?? null;
    if (reportedUnits === null || confirmedUnits === null) {
      reasonCodes.push("ACCESS_INVENTORY_MISSING");
      continue;
    }
    selected.push(chosen);
    const reported = reportedUnits;
    const confirmed = Math.min(reported, Math.max(0, confirmedUnits));
    totalReportedUnits += reported;
    if (chosen.facts.accessDisposition !== "prohibited") {
      confirmedPermittedUnits += confirmed;
      supplyByCemetery.set(entry.cemeteryId, confirmed);
    }
    if (chosen.facts.accessDisposition === "unknown") unknownInventoryUnits += Math.max(0, reported - confirmed);
    else if (chosen.facts.accessDisposition === "permitted") unknownInventoryUnits += Math.max(0, reported - confirmed);
  }
  const unknownInventoryShare = totalReportedUnits > 0 ? unknownInventoryUnits / totalReportedUnits : 1;
  return { selectedEvidenceIds: selected.map((record) => record.id), reasonCodes: unique(reasonCodes), totalReportedUnits, confirmedPermittedUnits, unknownInventoryUnits, unknownInventoryShare, unknownSensitivity: sensitivity(unknownInventoryShare), supplyByCemetery, confidence: highestBand(selected, input.policy, referenceDate) };
}

export async function evaluateAccessGate(input: { roster: Roster; scope: CountyRosterScopeVersion; countyId: CountyId; evidence: readonly EvidenceRecord[]; policy: QualificationPolicy; referenceDate?: QualificationPolicy["referenceDate"] }): Promise<GateResult> {
  const referenceDate = input.referenceDate ?? input.policy.referenceDate;
  const assessment = await assessCountyInventory({ roster: input.roster, scope: input.scope, expectedCountyId: input.countyId, evidence: input.evidence, policy: input.policy, referenceDate });
  const codes = [...assessment.reasonCodes];
  const thresholds = input.policy.thresholds;
  const coverage = assessment.totalReportedUnits > 0 ? assessment.confirmedPermittedUnits / assessment.totalReportedUnits : 0;
  if (coverage < thresholds.minimumInventoryWeightedAccessCoverage) codes.push("ACCESS_COVERAGE_BELOW_THRESHOLD");
  if (assessment.confirmedPermittedUnits < thresholds.minimumConfirmedPermittedUnits) codes.push("ACCESS_CONFIRMED_UNITS_BELOW_MINIMUM");
  if (assessment.unknownInventoryUnits > thresholds.maximumUnknownInventoryUnits) codes.push("ACCESS_UNKNOWN_UNITS_ABOVE_BOUND");
  if (assessment.unknownInventoryShare > thresholds.maximumUnknownInventoryShare) codes.push("ACCESS_UNKNOWN_SHARE_ABOVE_BOUND");
  const finalCodes = unique(codes);
  const status = statusForReasons(finalCodes);
  return gate({
    gate: "access", status, policy: input.policy, referenceDate, confidence: assessment.confidence, evidenceIds: assessment.selectedEvidenceIds, reasonCodes: finalCodes,
    reasons: status === "pass" ? ["Committed county roster passes inventory-weighted access thresholds."] : [`Committed county access ${status === "watch" ? "needs research for" : "is blocked by"}: ${finalCodes.join(", ")}.`],
    metrics: { inventoryWeightedCoverage: coverage, confirmedPermittedUnits: assessment.confirmedPermittedUnits, unknownInventoryUnits: assessment.unknownInventoryUnits, unknownInventoryShare: assessment.unknownInventoryShare, unknownSensitivity: assessment.unknownSensitivity },
  });
}

/** Demand is county-level and requires locked-roster supply diversity, not a single cemetery signal. */
export async function evaluateDemandGate(input: { roster: Roster; scope: CountyRosterScopeVersion; countyId: CountyId; evidence: readonly EvidenceRecord[]; policy: QualificationPolicy; referenceDate?: QualificationPolicy["referenceDate"] }): Promise<GateResult> {
  const referenceDate = input.referenceDate ?? input.policy.referenceDate;
  const assessment = await assessCountyInventory({ roster: input.roster, scope: input.scope, expectedCountyId: input.countyId, evidence: input.evidence, policy: input.policy, referenceDate });
  const demandRecords = input.evidence.filter((record) => record.subject === "demand" && record.countyId === input.countyId);
  // Demand shares only roster-integrity and contradictory-access faults; a missing access snapshot is an access blocker, not a fabricated demand failure.
  const codes = assessment.reasonCodes.filter((code) => code.startsWith("ROSTER_") || code === "ACCESS_CROSS_COUNTY_EVIDENCE" || code === "ACCESS_CONTRADICTION");
  if (demandRecords.some((record) => record.verification === "contradicted" || record.contradictedByEvidenceIds.length > 0)) codes.push("DEMAND_CONTRADICTION");
  const signals = demandRecords.filter((record) => current(record, input.policy, referenceDate) && (record.facts.demandSignal === "strong" || record.facts.demandSignal === "moderate") && confidenceRank(computeEvidenceConfidence(record, input.policy, referenceDate).band) >= confidenceRank("medium"));
  const maxConcentration = assessment.confirmedPermittedUnits === 0 ? 1 : Math.max(0, ...assessment.supplyByCemetery.values()) / assessment.confirmedPermittedUnits;
  if (signals.length < input.policy.thresholds.minimumDemandSignals) codes.push("DEMAND_SIGNAL_INSUFFICIENT");
  if (assessment.confirmedPermittedUnits < input.policy.thresholds.minimumConfirmedPermittedSupply) codes.push("DEMAND_SUPPLY_BELOW_MINIMUM");
  if (maxConcentration > input.policy.thresholds.maximumCemeterySupplyConcentration) codes.push("DEMAND_CONCENTRATION_ABOVE_BOUND");
  const finalCodes = unique(codes);
  const status = statusForReasons(finalCodes);
  return gate({
    gate: "demand", status, policy: input.policy, referenceDate, confidence: highestBand(signals, input.policy, referenceDate), evidenceIds: unique([...signals.map((record) => record.id), ...assessment.selectedEvidenceIds]), reasonCodes: finalCodes,
    reasons: status === "pass" ? ["County demand, committed supply, and concentration thresholds pass."] : [`County demand ${status === "watch" ? "needs research for" : "is blocked by"}: ${finalCodes.join(", ")}.`],
    metrics: { demandSignals: signals.length, confirmedPermittedSupply: assessment.confirmedPermittedUnits, maxCemeterySupplyConcentration: maxConcentration },
  });
}

export async function evaluateQualificationGates(input: { countyId: CountyId; roster: Roster; scope: CountyRosterScopeVersion; evidence: readonly EvidenceRecord[]; policy: QualificationPolicy; referenceDate?: QualificationPolicy["referenceDate"] }): Promise<readonly GateResult[]> {
  const referenceDate = input.referenceDate ?? input.policy.referenceDate;
  const [access, demand] = await Promise.all([
    evaluateAccessGate({ roster: input.roster, scope: input.scope, countyId: input.countyId, evidence: input.evidence, policy: input.policy, referenceDate }),
    evaluateDemandGate({ roster: input.roster, scope: input.scope, countyId: input.countyId, evidence: input.evidence, policy: input.policy, referenceDate }),
  ]);
  return [evaluateLegalGate(input.countyId, input.evidence, input.policy, referenceDate), access, demand];
}

export function computeCountyVerdict(gates: readonly GateResult[]): CountyVerdict { return gates.some((item) => item.status === "block") ? "blocked" : gates.every((item) => item.status === "pass") ? "qualified" : "researching"; }

export function blockersForGates(gates: readonly GateResult[], createdAt: CaseBlocker["createdAt"]): readonly CaseBlocker[] {
  return gates.flatMap((item) => {
    if (item.status !== "block") return [];
    const codes = item.reasonCodes;
    const kind: CaseBlocker["kind"] = item.gate === "legal" ? codes.includes("LEGAL_REQUIRED_NOT_HELD") ? "legal_disqualified" : codes.includes("LEGAL_MISSING_WRITTEN_BASIS") ? "legal_missing_written_basis" : "legal_unverified" : item.gate === "access" ? codes.includes("ACCESS_CONTRADICTION") ? "access_contradiction" : codes.some((code) => code.includes("UNKNOWN") || code === "ACCESS_INVENTORY_MISSING") ? "access_unknown" : "access_below_threshold" : "demand_insufficient";
    return [{ id: `${kind}-${item.policyVersionId}-${item.gate}`, kind, status: "open", createdAt, evidenceIds: item.evidenceIds, reasonCodes: codes }];
  });
}

/** Reference-date re-evaluation preserves stage and produces deterministic expiry blockers. */
export async function evaluateCaseAtReferenceDate(input: { caseRecord: TransferCase; roster: Roster; scope: CountyRosterScopeVersion; evidence: readonly EvidenceRecord[]; policy: QualificationPolicy; referenceDate: QualificationPolicy["referenceDate"] }): Promise<TemporalCaseEvaluation> {
  const gateResults = await evaluateQualificationGates({ countyId: input.caseRecord.countyId, roster: input.roster, scope: input.scope, evidence: input.evidence, policy: input.policy, referenceDate: input.referenceDate });
  return { stage: input.caseRecord.stage, verdict: computeCountyVerdict(gateResults), gateResults, blockers: blockersForGates(gateResults, input.referenceDate as CaseBlocker["createdAt"]), referenceDate: input.referenceDate as TemporalCaseEvaluation["referenceDate"] };
}

export async function createCriteriaAmendment(input: { previous: CriteriaVersion; rules: readonly CemeteryRule[]; reason: string; requesterId: string; hasOutreach: boolean; approval?: CriteriaVersion["approval"]; createdAt: CriteriaVersion["createdAt"] }): Promise<CriteriaVersion> {
  if (!input.reason.trim()) throw new Error("Criteria amendment requires a rationale.");
  if (input.hasOutreach) {
    if (!input.approval?.approverId || !input.approval.rationale.trim()) throw new Error("Post-outreach amendment requires approver identity and rationale.");
    if (input.approval.approverId === input.requesterId) throw new Error("Requester cannot approve their own post-outreach amendment.");
  }
  const criteriaHash = await hashCriteriaVersion({ caseId: input.previous.caseId, version: input.previous.version + 1, rules: input.rules, parentId: input.previous.id });
  return { id: `criteria-${criteriaHash}` as CriteriaVersion["id"], caseId: input.previous.caseId, version: input.previous.version + 1, rules: input.rules, createdAt: input.createdAt, criteriaHash, parentId: input.previous.id, amendmentReason: input.reason, approval: input.approval };
}
