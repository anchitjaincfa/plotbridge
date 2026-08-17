import type {
  CaseBlocker,
  CemeteryId,
  CemeteryRule,
  CemeteryRuleVersion,
  ComputedEvidenceRecord,
  ConfidenceBand,
  CriteriaVersion,
  EvidenceConfidence,
  EvidenceRecord,
  GateResult,
  QualificationPolicy,
  Roster,
  RosterEntry,
  TransferCaseId,
} from "./domain";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Stable serialization makes hashes reproducible across clients and runs. */
function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableSerialize).join(",")}]`;
  }
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableSerialize(object[key])}`)
    .join(",")}}`;
}

/** Dependency-free FNV-1a hash; sufficient for a deterministic integrity lock. */
export function hashObject(value: unknown): string {
  let hash = 0x811c9dc5;
  const serialized = stableSerialize(value);
  for (let index = 0; index < serialized.length; index += 1) {
    hash ^= serialized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `pb-${(hash >>> 0).toString(16).padStart(8, "0")}`;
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

/**
 * Confidence is derived from provenance, verification, recency, corroboration,
 * and contradiction. It is never a freely editable evidence field.
 */
export function computeEvidenceConfidence(
  record: EvidenceRecord,
  policy: QualificationPolicy,
): EvidenceConfidence {
  if (
    record.verification === "contradicted" ||
    record.contradictedByEvidenceIds.length > 0
  ) {
    return {
      score: 0,
      band: "insufficient",
      reasons: ["contradicted evidence cannot support a qualification gate"],
    };
  }

  const sourceScore = {
    official_record: 30,
    cemetery_material: 24,
    public_notice: 20,
    other: 10,
  }[record.source.sourceClass];
  const verificationScore = {
    verified: 35,
    corroborated: 27,
    unverified: 8,
    contradicted: 0,
  }[record.verification];
  const age = daysBetween(record.source.observedAt, policy.referenceDate);
  const recencyScore =
    age <= 30 ? 25 : age <= 90 ? 18 : age <= policy.maximumEvidenceAgeDays ? 9 : 0;
  const corroborationScore = Math.min(10, record.corroboratingEvidenceIds.length * 5);
  const score = Math.min(100, sourceScore + verificationScore + recencyScore + corroborationScore);
  const reasons = [
    `${record.source.sourceClass.replaceAll("_", " ")} source`,
    record.verification,
    age <= policy.maximumEvidenceAgeDays ? `${age} days old` : "stale observation",
  ];
  if (corroborationScore > 0) reasons.push("corroborated");

  return { score, band: bandFor(score), reasons };
}

export function withComputedConfidence(
  record: EvidenceRecord,
  policy: QualificationPolicy,
): ComputedEvidenceRecord {
  return { ...record, confidence: computeEvidenceConfidence(record, policy) };
}

function isCurrent(record: EvidenceRecord, policy: QualificationPolicy): boolean {
  return daysBetween(record.source.observedAt, policy.referenceDate) <= policy.maximumEvidenceAgeDays;
}

function evidenceFor(
  evidence: readonly EvidenceRecord[],
  cemeteryId: CemeteryId,
  subject: EvidenceRecord["subject"],
): EvidenceRecord[] {
  return evidence.filter((record) => record.cemeteryId === cemeteryId && record.subject === subject);
}

function confidenceRank(band: ConfidenceBand): number {
  return { insufficient: 0, low: 1, medium: 2, high: 3 }[band];
}

function lowestBand(records: readonly EvidenceRecord[], policy: QualificationPolicy): ConfidenceBand {
  const highest = records.reduce<ConfidenceBand>((result, record) => {
    const band = computeEvidenceConfidence(record, policy).band;
    return confidenceRank(band) > confidenceRank(result) ? band : result;
  }, "insufficient");
  return highest;
}

export function evaluateLegalGate(
  cemeteryId: CemeteryId,
  evidence: readonly EvidenceRecord[],
  policy: QualificationPolicy,
): GateResult {
  const records = evidenceFor(evidence, cemeteryId, "legal");
  const current = records.filter((record) => isCurrent(record, policy));
  const credibleNegative = current.find((record) =>
    record.facts.legalEligibility === "ineligible" &&
    confidenceRank(computeEvidenceConfidence(record, policy).band) >= confidenceRank("medium"),
  );
  if (credibleNegative) {
    return {
      gate: "legal",
      status: "block",
      confidence: computeEvidenceConfidence(credibleNegative, policy).band,
      evidenceIds: [credibleNegative.id],
      reasons: ["current verified evidence indicates ineligibility"],
    };
  }

  const positive = current.find((record) =>
    record.facts.legalEligibility === "eligible" &&
    record.verification === "verified" &&
    computeEvidenceConfidence(record, policy).band === "high",
  );
  if (positive) {
    return {
      gate: "legal",
      status: "pass",
      confidence: "high",
      evidenceIds: [positive.id],
      reasons: ["current verified evidence supports eligibility"],
    };
  }

  return {
    gate: "legal",
    status: "block",
    confidence: lowestBand(records, policy),
    evidenceIds: records.map((record) => record.id),
    reasons: ["eligibility requires current verified evidence without contradiction"],
  };
}

export function evaluateAccessGate(
  cemeteryId: CemeteryId,
  evidence: readonly EvidenceRecord[],
  policy: QualificationPolicy,
): GateResult {
  const records = [...evidenceFor(evidence, cemeteryId, "access"), ...evidenceFor(evidence, cemeteryId, "inventory")]
    .filter((record) => record.facts.inventory)
    .sort((left, right) => right.source.observedAt.localeCompare(left.source.observedAt));
  const record = records[0];
  const inventory = record?.facts.inventory;
  if (!record || !inventory || inventory.totalUnits === null || inventory.totalUnits <= 0 || inventory.confirmedAccessibleUnits === null) {
    return {
      gate: "access",
      status: "block",
      confidence: "insufficient",
      evidenceIds: record ? [record.id] : [],
      reasons: ["access inventory is unknown and therefore counts against qualification"],
    };
  }

  const unknownUnits = inventory.unknownUnits ?? Math.max(0, inventory.totalUnits - inventory.confirmedAccessibleUnits);
  const coverage = inventory.confirmedAccessibleUnits / inventory.totalUnits;
  const evidenceConfidence = computeEvidenceConfidence(record, policy);
  if (coverage >= policy.minimumAccessCoverage && unknownUnits === 0 && evidenceConfidence.band !== "insufficient") {
    return {
      gate: "access",
      status: "pass",
      confidence: evidenceConfidence.band,
      evidenceIds: [record.id],
      reasons: [`${Math.round(coverage * 100)}% inventory-weighted confirmed access`],
    };
  }

  return {
    gate: "access",
    status: coverage >= policy.minimumAccessCoverage ? "watch" : "block",
    confidence: evidenceConfidence.band,
    evidenceIds: [record.id],
    reasons: [
      `${Math.round(coverage * 100)}% inventory-weighted confirmed access`,
      `${unknownUnits} unknown unit(s) count as unconfirmed access`,
    ],
  };
}

export function evaluateDemandGate(
  cemeteryId: CemeteryId,
  evidence: readonly EvidenceRecord[],
  policy: QualificationPolicy,
): GateResult {
  const supporting = evidenceFor(evidence, cemeteryId, "demand").filter((record) => {
    const signal = record.facts.demandSignal;
    return (
      (signal === "strong" || signal === "moderate") &&
      isCurrent(record, policy) &&
      confidenceRank(computeEvidenceConfidence(record, policy).band) >= confidenceRank("medium")
    );
  });
  const status: GateResult["status"] =
    supporting.length >= policy.minimumDemandSignals ? "pass" : "block";
  return {
    gate: "demand",
    status,
    confidence: lowestBand(supporting, policy),
    evidenceIds: supporting.map((record) => record.id),
    reasons:
      status === "pass"
        ? [`${supporting.length} current sourced demand signal(s)`]
        : [`requires ${policy.minimumDemandSignals} current sourced demand signal(s)`],
  };
}

export function evaluateQualificationGates(
  cemeteryId: CemeteryId,
  evidence: readonly EvidenceRecord[],
  policy: QualificationPolicy,
): readonly GateResult[] {
  return [
    evaluateLegalGate(cemeteryId, evidence, policy),
    evaluateAccessGate(cemeteryId, evidence, policy),
    evaluateDemandGate(cemeteryId, evidence, policy),
  ];
}

export function blockersForGates(gates: readonly GateResult[], createdAt: string): readonly CaseBlocker[] {
  return gates.flatMap((gate) => {
    if (gate.status === "pass") return [];
    const kind: CaseBlocker["kind"] =
      gate.gate === "legal"
        ? "legal_unverified"
        : gate.gate === "access"
          ? gate.reasons.some((reason) => reason.includes("unknown"))
            ? "access_unknown"
            : "access_below_threshold"
          : "demand_insufficient";
    return [{
      id: `${kind}-${hashObject({ kind, evidenceIds: gate.evidenceIds })}`,
      kind,
      status: "open",
      createdAt: createdAt as CaseBlocker["createdAt"],
      evidenceIds: gate.evidenceIds,
    }];
  });
}

export function hashRuleVersion(version: Omit<CemeteryRuleVersion, "immutableHash">): string {
  return hashObject({
    cemeteryId: version.cemeteryId,
    version: version.version,
    rules: version.rules,
    effectiveAt: version.effectiveAt,
    supersedesId: version.supersedesId ?? null,
  });
}

export function hashCriteriaVersion(input: {
  caseId: TransferCaseId;
  version: number;
  rules: readonly CemeteryRule[];
  parentId?: string;
}): string {
  return hashObject({
    caseId: input.caseId,
    version: input.version,
    rules: input.rules,
    parentId: input.parentId ?? null,
  });
}

export interface RosterCandidate {
  cemeteryId: CemeteryId;
  ruleVersionId: CemeteryRuleVersion["id"];
  gateResults: readonly GateResult[];
}

/**
 * The roster has no manual selection pathway. Every entry must pass every gate
 * under the supplied, hash-locked criteria version.
 */
export function deriveRoster(input: {
  caseId: TransferCaseId;
  criteria: CriteriaVersion;
  generatedAt: Roster["generatedAt"];
  evidenceCutoffAt: Roster["evidenceCutoffAt"];
  candidates: readonly RosterCandidate[];
}): Roster {
  const entries: readonly RosterEntry[] = input.candidates
    .filter((candidate) => candidate.gateResults.every((gate) => gate.status === "pass"))
    .sort((left, right) => left.cemeteryId.localeCompare(right.cemeteryId))
    .map((candidate) => ({
      cemeteryId: candidate.cemeteryId,
      ruleVersionId: candidate.ruleVersionId,
      gateResults: candidate.gateResults,
    }));
  const id = `roster-${hashObject({
    caseId: input.caseId,
    criteriaHash: input.criteria.criteriaHash,
    evidenceCutoffAt: input.evidenceCutoffAt,
    entries: entries.map((entry) => entry.cemeteryId),
  })}` as Roster["id"];
  return {
    id,
    caseId: input.caseId,
    criteriaVersionId: input.criteria.id,
    criteriaHash: input.criteria.criteriaHash,
    generatedAt: input.generatedAt,
    evidenceCutoffAt: input.evidenceCutoffAt,
    entries,
    lockState: "unlocked",
  };
}

export function lockRosterForOutreach(roster: Roster, lockedAt: Roster["generatedAt"]): Roster {
  if (roster.lockState === "locked") return roster;
  return { ...roster, lockState: "locked", lockedAt };
}

export function assertOutreachAllowed(
  roster: Roster,
  criteria: CriteriaVersion,
  cemeteryId: CemeteryId,
): void {
  if (roster.lockState !== "locked") {
    throw new Error("Roster must be locked before outreach.");
  }
  if (roster.criteriaVersionId !== criteria.id || roster.criteriaHash !== criteria.criteriaHash) {
    throw new Error("Roster and criteria hash must match before outreach.");
  }
  if (!roster.entries.some((entry) => entry.cemeteryId === cemeteryId)) {
    throw new Error("Outreach target is not in the derived roster.");
  }
}

/**
 * A post-outreach change never mutates prior criteria. It must become an
 * append-only compliance-approved amendment and requires roster regeneration.
 */
export function createCriteriaAmendment(input: {
  previous: CriteriaVersion;
  rules: readonly CemeteryRule[];
  reason: string;
  hasOutreach: boolean;
  approvedByComplianceAt?: CriteriaVersion["approvedByComplianceAt"];
  createdAt: CriteriaVersion["createdAt"];
}): CriteriaVersion {
  if (input.hasOutreach && !input.approvedByComplianceAt) {
    throw new Error("Compliance approval is required after outreach has started.");
  }
  const version = input.previous.version + 1;
  const criteriaHash = hashCriteriaVersion({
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
    approvedByComplianceAt: input.approvedByComplianceAt,
  };
}
