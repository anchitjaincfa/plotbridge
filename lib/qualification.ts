import type {
  CaseBlocker,
  CemeteryId,
  CemeteryRule,
  CemeteryRuleVersion,
  ComputedEvidenceRecord,
  ConfidenceBand,
  CountyId,
  CountyRosterScopeVersion,
  CriteriaVersion,
  EvidenceConfidence,
  EvidenceRecord,
  GateResult,
  QualificationPolicy,
  Roster,
  RosterEntry,
  ScopeVersionId,
  TransferCaseId,
} from "./domain";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Stable serialization is the sole input to all SHA-256 snapshot fingerprints. */
export function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableSerialize(object[key])}`)
    .join(",")}}`;
}

/**
 * A cryptographic snapshot fingerprint. Its tamper evidence depends on comparing
 * it with the value stored in an immutable commit/audit record; SHA-256 alone is
 * not a signature or access-control mechanism.
 */
export async function hashObject(value: unknown): Promise<string> {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) throw new Error("Web Crypto SHA-256 is required for a scope lock.");
  const bytes = new TextEncoder().encode(stableSerialize(value));
  const digest = await cryptoApi.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `sha256-${hex}`;
}

function daysBetween(start: string, end: string): number {
  const startTime = Date.parse(`${start}T00:00:00.000Z`);
  const endTime = Date.parse(`${end}T00:00:00.000Z`);
  return Number.isFinite(startTime) && Number.isFinite(endTime)
    ? Math.max(0, Math.floor((endTime - startTime) / DAY_MS))
    : Number.POSITIVE_INFINITY;
}

function bandFor(score: number): ConfidenceBand {
  if (score >= 80) return "high";
  if (score >= 60) return "medium";
  if (score >= 35) return "low";
  return "insufficient";
}

function confidenceRank(band: ConfidenceBand): number {
  return { insufficient: 0, low: 1, medium: 2, high: 3 }[band];
}

/** Confidence is calculated, never manually set on an observation. */
export function computeEvidenceConfidence(record: EvidenceRecord, policy: QualificationPolicy): EvidenceConfidence {
  if (record.verification === "contradicted" || record.contradictedByEvidenceIds.length > 0) {
    return {
      score: 0,
      band: "insufficient",
      reasons: ["contradicted evidence cannot support a qualification gate"],
    };
  }
  const sourceScore = { official_record: 30, cemetery_material: 24, public_notice: 20, other: 10 }[
    record.source.sourceClass
  ];
  const verificationScore = { verified: 35, corroborated: 27, unverified: 8, contradicted: 0 }[
    record.verification
  ];
  const age = daysBetween(record.source.observedAt, policy.referenceDate);
  const recencyScore = age <= 30 ? 25 : age <= 90 ? 18 : age <= policy.maximumEvidenceAgeDays ? 9 : 0;
  const corroborationScore = Math.min(10, record.corroboratingEvidenceIds.length * 5);
  const score = Math.min(100, sourceScore + verificationScore + recencyScore + corroborationScore);
  return {
    score,
    band: bandFor(score),
    reasons: [
      `${record.source.sourceClass.replaceAll("_", " ")} source`,
      record.verification,
      age <= policy.maximumEvidenceAgeDays ? `${age} days old` : "stale observation",
      ...(corroborationScore > 0 ? ["corroborated"] : []),
    ],
  };
}

export function withComputedConfidence(record: EvidenceRecord, policy: QualificationPolicy): ComputedEvidenceRecord {
  return { ...record, confidence: computeEvidenceConfidence(record, policy) };
}

function isCurrent(record: EvidenceRecord, policy: QualificationPolicy): boolean {
  return daysBetween(record.source.observedAt, policy.referenceDate) <= policy.maximumEvidenceAgeDays;
}

function highestBand(records: readonly EvidenceRecord[], policy: QualificationPolicy): ConfidenceBand {
  return records.reduce<ConfidenceBand>((best, record) => {
    const band = computeEvidenceConfidence(record, policy).band;
    return confidenceRank(band) > confidenceRank(best) ? band : best;
  }, "insufficient");
}

/** Confidence is the primary selector; recency only breaks a confidence tie. */
export function selectEvidenceByConfidenceThenRecency(
  records: readonly EvidenceRecord[],
  policy: QualificationPolicy,
): EvidenceRecord | undefined {
  return [...records].sort((left, right) => {
    const confidenceDifference = computeEvidenceConfidence(right, policy).score - computeEvidenceConfidence(left, policy).score;
    return confidenceDifference || right.source.observedAt.localeCompare(left.source.observedAt);
  })[0];
}

/** Legal evidence is jurisdiction-scoped, not selected from individual cemetery policy. */
export function evaluateLegalGate(
  countyId: CountyId,
  evidence: readonly EvidenceRecord[],
  policy: QualificationPolicy,
): GateResult {
  const records = evidence.filter(
    (record) => record.subject === "legal" && record.countyId === countyId && isCurrent(record, policy),
  );
  const disqualifying = records.find((record) => record.facts.licensingPosition === "required_not_held");
  if (disqualifying) {
    return {
      gate: "legal",
      status: "block",
      confidence: computeEvidenceConfidence(disqualifying, policy).band,
      evidenceIds: [disqualifying.id],
      reasons: ["jurisdiction requires a license that is not held"],
    };
  }
  const contradiction = records.find(
    (record) => record.verification === "contradicted" || record.contradictedByEvidenceIds.length > 0,
  );
  if (contradiction) {
    return {
      gate: "legal",
      status: "block",
      confidence: "insufficient",
      evidenceIds: [contradiction.id],
      reasons: ["jurisdictional licensing evidence is contradicted"],
    };
  }
  const exempt = records.find((record) => record.facts.licensingPosition === "exempt_with_written_basis");
  if (exempt && !exempt.facts.writtenBasisLocator?.trim()) {
    return {
      gate: "legal",
      status: "block",
      confidence: computeEvidenceConfidence(exempt, policy).band,
      evidenceIds: [exempt.id],
      reasons: ["exempt position requires a current written basis memo"],
    };
  }
  const support = records.find(
    (record) =>
      (record.facts.licensingPosition === "licensed" || record.facts.licensingPosition === "exempt_with_written_basis") &&
      record.verification === "verified" &&
      confidenceRank(computeEvidenceConfidence(record, policy).band) >= confidenceRank("medium"),
  );
  if (support) {
    return {
      gate: "legal",
      status: "pass",
      confidence: computeEvidenceConfidence(support, policy).band,
      evidenceIds: [support.id],
      reasons: [
        support.facts.licensingPosition === "licensed"
          ? "current verified jurisdictional licensing position"
          : "current verified exemption with written basis",
      ],
    };
  }
  return {
    gate: "legal",
    status: "block",
    confidence: highestBand(records, policy),
    evidenceIds: records.map((record) => record.id),
    reasons: ["jurisdictional licensing position is missing or not verified"],
  };
}

/**
 * County access is evaluated against every locked registry roster entry. Unknown
 * entries stay in the denominator; a bounded unknown share is allowed by policy.
 */
export function evaluateAccessGate(
  roster: Roster,
  evidence: readonly EvidenceRecord[],
  policy: QualificationPolicy,
): GateResult {
  if (roster.lockState !== "locked") {
    return {
      gate: "access",
      status: "block",
      confidence: "insufficient",
      evidenceIds: [],
      reasons: ["county roster must be locked before access can be qualified"],
    };
  }
  if (roster.entries.length === 0) {
    return { gate: "access", status: "block", confidence: "insufficient", evidenceIds: [], reasons: ["locked county roster is empty"] };
  }

  let permitted = 0;
  let unknown = 0;
  let confirmedUnits = 0;
  const selectedIds: EvidenceRecord["id"][] = [];
  let contradiction: EvidenceRecord | undefined;

  for (const entry of roster.entries) {
    const records = evidence.filter(
      (record) =>
        record.cemeteryId === entry.cemeteryId &&
        record.subject === "access" &&
        isCurrent(record, policy),
    );
    const entryContradiction = records.find(
      (record) =>
        record.verification === "contradicted" ||
        record.contradictedByEvidenceIds.length > 0 ||
        record.facts.accessDisposition === "contradicted",
    );
    if (entryContradiction) {
      contradiction = entryContradiction;
      selectedIds.push(entryContradiction.id);
      continue;
    }
    const selected = selectEvidenceByConfidenceThenRecency(records, policy);
    if (!selected) {
      unknown += 1;
      continue;
    }
    selectedIds.push(selected.id);
    const disposition =
      selected.verification === "contradicted" || selected.contradictedByEvidenceIds.length > 0
        ? "contradicted"
        : selected.facts.accessDisposition ?? "unknown";
    if (disposition === "contradicted") {
      contradiction = selected;
      continue;
    }
    if (disposition === "permitted") {
      permitted += 1;
      confirmedUnits += selected.facts.inventory?.confirmedUnits ?? 0;
    } else if (disposition === "unknown") {
      unknown += 1;
    }
    // Prohibited entries stay in the denominator but add neither access nor unknown share.
  }

  if (contradiction) {
    return {
      gate: "access",
      status: "block",
      confidence: "insufficient",
      evidenceIds: selectedIds,
      reasons: ["contradictory access evidence blocks the county access gate"],
    };
  }

  const denominator = roster.entries.length;
  const coverage = permitted / denominator;
  const unknownShare = unknown / denominator;
  const confidence = highestBand(
    evidence.filter((record) => selectedIds.includes(record.id)),
    policy,
  );
  const passes =
    coverage >= policy.minimumAccessCoverage &&
    confirmedUnits >= policy.minimumConfirmedUnits &&
    unknownShare <= policy.maximumUnknownShare;
  return {
    gate: "access",
    status: passes ? "pass" : "block",
    confidence,
    evidenceIds: selectedIds,
    reasons: [
      `${permitted}/${denominator} locked roster entries have known permitted access`,
      `${confirmedUnits} confirmed unit(s) selected by confidence then recency`,
      `${Math.round(unknownShare * 100)}% unknown share remains in the denominator`,
      passes
        ? "coverage, confirmed-unit, and bounded-unknown policy thresholds pass"
        : "coverage, confirmed-unit, or bounded-unknown policy threshold is not met",
    ],
  };
}

/** Demand remains cemetery-specific and distinct from county legal/access policy. */
export function evaluateDemandGate(
  cemeteryId: CemeteryId,
  evidence: readonly EvidenceRecord[],
  policy: QualificationPolicy,
): GateResult {
  const demandRecords = evidence.filter(
    (record) => record.cemeteryId === cemeteryId && record.subject === "demand" && isCurrent(record, policy),
  );
  const contradiction = demandRecords.find(
    (record) => record.verification === "contradicted" || record.contradictedByEvidenceIds.length > 0,
  );
  if (contradiction) {
    return {
      gate: "demand",
      status: "block",
      confidence: "insufficient",
      evidenceIds: demandRecords.map((record) => record.id),
      reasons: ["contradictory demand evidence blocks the demand gate"],
    };
  }
  const supporting = demandRecords.filter(
    (record) =>
      (record.facts.demandSignal === "strong" || record.facts.demandSignal === "moderate") &&
      confidenceRank(computeEvidenceConfidence(record, policy).band) >= confidenceRank("medium"),
  );
  const status = supporting.length >= policy.minimumDemandSignals ? "pass" : "block";
  return {
    gate: "demand",
    status,
    confidence: highestBand(supporting, policy),
    evidenceIds: supporting.map((record) => record.id),
    reasons:
      status === "pass"
        ? [`${supporting.length} current sourced demand signal(s)`]
        : [`requires ${policy.minimumDemandSignals} current sourced demand signal(s)`],
  };
}

export function evaluateQualificationGates(input: {
  countyId: CountyId;
  cemeteryId: CemeteryId;
  roster: Roster;
  evidence: readonly EvidenceRecord[];
  policy: QualificationPolicy;
}): readonly GateResult[] {
  return [
    evaluateLegalGate(input.countyId, input.evidence, input.policy),
    evaluateAccessGate(input.roster, input.evidence, input.policy),
    evaluateDemandGate(input.cemeteryId, input.evidence, input.policy),
  ];
}

export function blockersForGates(gates: readonly GateResult[], createdAt: CaseBlocker["createdAt"]): readonly CaseBlocker[] {
  return gates.flatMap((gate) => {
    if (gate.status === "pass") return [];
    const joinedReasons = gate.reasons.join(" ");
    const kind: CaseBlocker["kind"] =
      gate.gate === "legal"
        ? joinedReasons.includes("not held")
          ? "legal_disqualified"
          : joinedReasons.includes("written basis")
            ? "legal_missing_written_basis"
            : "legal_unverified"
        : gate.gate === "access"
          ? joinedReasons.includes("contradict")
            ? "access_contradiction"
            : joinedReasons.includes("unknown")
              ? "access_unknown"
              : "access_below_threshold"
          : "demand_insufficient";
    return [{
      id: `${kind}-${gate.evidenceIds.join("-") || "none"}`,
      kind,
      status: "open",
      createdAt,
      evidenceIds: gate.evidenceIds,
    }];
  });
}

export async function hashRuleVersion(version: Omit<CemeteryRuleVersion, "immutableHash">): Promise<string> {
  return hashObject({
    cemeteryId: version.cemeteryId,
    version: version.version,
    rules: version.rules,
    effectiveAt: version.effectiveAt,
    supersedesId: version.supersedesId ?? null,
  });
}

export async function hashScopeVersion(
  version: Omit<CountyRosterScopeVersion, "immutableHash">,
): Promise<string> {
  return hashObject({
    countyId: version.countyId,
    version: version.version,
    registryName: version.registryName,
    registryCutoffAt: version.registryCutoffAt,
  });
}

export async function hashCriteriaVersion(input: {
  caseId: TransferCaseId;
  version: number;
  rules: readonly CemeteryRule[];
  parentId?: string;
}): Promise<string> {
  return hashObject({
    caseId: input.caseId,
    version: input.version,
    rules: input.rules,
    parentId: input.parentId ?? null,
  });
}

/**
 * Scope derivation does not receive gates or case criteria. The caller provides
 * the objective registry membership snapshot; this function only canonicalizes,
 * deduplicates, fingerprints, and records it.
 */
export async function deriveRoster(input: {
  countyId: CountyId;
  scope: CountyRosterScopeVersion;
  generatedAt: Roster["generatedAt"];
  registryEntries: readonly RosterEntry[];
}): Promise<Roster> {
  if (input.scope.countyId !== input.countyId) throw new Error("Roster county must match registry scope county.");
  const entries = [...input.registryEntries]
    .sort((left, right) => left.cemeteryId.localeCompare(right.cemeteryId))
    .filter((entry, index, all) => index === 0 || entry.cemeteryId !== all[index - 1].cemeteryId)
    .map((entry) => ({ ...entry, registryEvidenceIds: [...entry.registryEvidenceIds].sort() }));
  const id = `roster-${await hashObject({
    countyId: input.countyId,
    scopeHash: input.scope.immutableHash,
    registryCutoffAt: input.scope.registryCutoffAt,
    entries,
  })}` as Roster["id"];
  return {
    id,
    countyId: input.countyId,
    scopeVersionId: input.scope.id,
    scopeHash: input.scope.immutableHash,
    generatedAt: input.generatedAt,
    registryCutoffAt: input.scope.registryCutoffAt,
    entries,
    lockState: "unlocked",
  };
}

export function lockRosterForOutreach(roster: Roster, lockedAt: Roster["generatedAt"]): Roster {
  return roster.lockState === "locked" ? roster : { ...roster, lockState: "locked", lockedAt };
}

export function assertOutreachAllowed(roster: Roster, scopeVersionId: ScopeVersionId, cemeteryId: CemeteryId): void {
  if (roster.lockState !== "locked") throw new Error("Roster must be locked before outreach.");
  if (roster.scopeVersionId !== scopeVersionId || !roster.scopeHash.startsWith("sha256-")) {
    throw new Error("Roster must retain its locked SHA-256 registry scope.");
  }
  if (!roster.entries.some((entry) => entry.cemeteryId === cemeteryId)) {
    throw new Error("Outreach target is not in the locked registry roster.");
  }
}

/** Post-outreach changes are append-only and require an independent approval record. */
export async function createCriteriaAmendment(input: {
  previous: CriteriaVersion;
  rules: readonly CemeteryRule[];
  reason: string;
  requesterId: string;
  hasOutreach: boolean;
  approval?: CriteriaVersion["approval"];
  createdAt: CriteriaVersion["createdAt"];
}): Promise<CriteriaVersion> {
  if (!input.reason.trim()) throw new Error("Criteria amendment requires a rationale.");
  if (input.hasOutreach) {
    if (!input.approval?.approverId || !input.approval.rationale.trim()) {
      throw new Error("Post-outreach amendment requires approver identity and rationale.");
    }
    if (input.approval.approverId === input.requesterId) {
      throw new Error("Requester cannot approve their own post-outreach amendment.");
    }
  }
  const version = input.previous.version + 1;
  const criteriaHash = await hashCriteriaVersion({
    caseId: input.previous.caseId,
    version,
    rules: input.rules,
    parentId: input.previous.id,
  });
  return {
    id: `criteria-${criteriaHash}` as CriteriaVersion["id"],
    caseId: input.previous.caseId,
    version,
    rules: input.rules,
    createdAt: input.createdAt,
    criteriaHash,
    parentId: input.previous.id,
    amendmentReason: input.reason,
    approval: input.approval,
  };
}
