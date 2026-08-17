#!/usr/bin/env node
/**
 * Executes PlotBridge's pure TypeScript controls in memory after npm install.
 * No emitted JavaScript, checkout, or temporary artifact is created.
 */
import { access, readFile, readdir } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const equal = (actual, expected, message) => check(Object.is(actual, expected), `${message}: expected ${String(expected)}, received ${String(actual)}`);
async function expectThrows(action, message) { try { await action(); failures.push(`${message}: expected error`); } catch { /* expected */ } }
async function exists(path) { try { await access(path, fsConstants.F_OK); return true; } catch { return false; } }
async function read(path) { return readFile(join(root, path), "utf8"); }
async function collectFiles(relativePath) {
  const path = join(root, relativePath);
  if (!(await exists(path))) return [];
  return (await Promise.all((await readdir(path, { withFileTypes: true })).map(async (entry) => entry.isDirectory() ? collectFiles(join(relativePath, entry.name)) : [join(relativePath, entry.name)]))).flat();
}
const dataModule = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;

async function loadModules() {
  const imported = await import("typescript");
  const ts = imported.default ?? imported;
  const options = { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler };
  const transpile = (source, fileName) => {
    const result = ts.transpileModule(source, { compilerOptions: options, fileName, reportDiagnostics: true });
    if ((result.diagnostics ?? []).some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)) throw new Error(`Unable to transpile ${fileName}`);
    return result.outputText;
  };
  const qualificationUrl = dataModule(transpile(await read("lib/qualification.ts"), "qualification.ts"));
  const fixtureOutput = transpile(await read("lib/fixtures.ts"), "fixtures.ts").replace(/from ["']\.\/qualification["']/gu, `from ${JSON.stringify(qualificationUrl)}`);
  return { qualification: await import(qualificationUrl), fixtures: await import(dataModule(fixtureOutput)) };
}
function gate(gates, name) { const result = gates.find((item) => item.gate === name); if (!result) throw new Error(`Missing ${name} gate`); return result; }
async function freshlyEvaluate(qualification, set, caseRecord, referenceDate = set.policy.referenceDate) {
  const roster = set.rosters.find((item) => item.countyId === caseRecord.countyId);
  const scope = set.scopeVersions.find((item) => item.countyId === caseRecord.countyId);
  if (!roster || !scope) throw new Error("Case registry context missing");
  const gates = await qualification.evaluateQualificationGates({ countyId: caseRecord.countyId, roster, scope, evidence: set.evidence, policy: set.policy, referenceDate });
  return { gates, roster, scope };
}

for (const required of ["lib/domain.ts", "lib/qualification.ts", "lib/fixtures.ts", "docs/ARCHITECTURE.md"]) check(await exists(join(root, required)), `missing required file: ${required}`);
if (failures.length === 0) {
  try {
    const { qualification, fixtures } = await loadModules();
    fixtures.validateDemoFixtures();
    const set = await fixtures.buildDemoFixtures();
    equal(set.counties.length, 4, "fictional county count");
    check(set.counties.every((county) => county.fictional && county.demoCode.startsWith("F-")), "all demo counties must be fictional");
    check(set.evidence.every((record) => record.source.url.includes("example.test")), "all demo evidence must be source-isolated");
    const evaluations = await Promise.all(set.cases.map((caseRecord) => freshlyEvaluate(qualification, set, caseRecord)));

    // Versioned threshold policy has a reproducible SHA-256 lock and every gate records it.
    const policyHash = await qualification.hashPolicyVersion({ version: set.policy.version, thresholds: set.policy.thresholds, referenceDate: set.policy.referenceDate, effectiveAt: set.policy.effectiveAt });
    equal(policyHash, set.policy.immutableHash, "initial policy hash");
    check(evaluations.flatMap((item) => item.gates).every((item) => item.policyVersionId === set.policy.id), "every freshly derived gate must stamp policyVersionId");
    equal(set.policyAmendment.parentId, set.policy.id, "policy amendment parent");
    check(set.policyAmendment.approval?.approverId !== "researcher-fixture", "locked-roster policy amendment requires independent approval");
    await expectThrows(() => qualification.createPolicyAmendment({ previous: set.policy, thresholds: set.policy.thresholds, referenceDate: set.policy.referenceDate, effectiveAt: set.policy.effectiveAt, reason: "bad self approval", requesterId: "same", roster: set.rosters[0], outreachAttempts: set.outreachAttempts, approval: { approverId: "same", rationale: "self", approvedAt: fixtures.DEMO_DATE } }), "policy self approval");

    // Registry commitment binds scope, county, and canonical entries before either aggregate gate runs.
    for (const roster of set.rosters) {
      const scope = set.scopeVersions.find((item) => item.id === roster.scopeVersionId);
      if (!scope) throw new Error("scope fixture missing");
      equal(await qualification.verifyRosterBinding({ roster, scope, expectedCountyId: roster.countyId }), undefined, "valid roster commitment");
    }
    const flintmereRoster = set.rosters.find((item) => item.countyId === set.cases[0].countyId);
    const flintmereScope = set.scopeVersions.find((item) => item.countyId === set.cases[0].countyId);
    if (!flintmereRoster || !flintmereScope) throw new Error("Flintmere fixture missing");
    equal(await qualification.verifyRosterBinding({ roster: { ...flintmereRoster, commitmentHash: "sha256-substituted" }, scope: flintmereScope, expectedCountyId: flintmereRoster.countyId }), "ROSTER_BINDING_MISMATCH", "roster substitution rejection");
    equal(await qualification.verifyRosterBinding({ roster: { ...flintmereRoster, entries: [{ ...flintmereRoster.entries[0], countyId: set.cases[1].countyId }, ...flintmereRoster.entries.slice(1)] }, scope: flintmereScope, expectedCountyId: flintmereRoster.countyId }), "ROSTER_CROSS_COUNTY_ENTRY", "cross-county roster rejection");

    // Flintmere passes aggregate inventory-weighted access and diversified county demand.
    const flintmere = set.cases[0];
    const flintmereGates = evaluations[0].gates;
    equal(qualification.computeCountyVerdict(flintmereGates), "qualified", "Flintmere verdict");
    equal(gate(flintmereGates, "access").status, "pass", "Flintmere access");
    equal(gate(flintmereGates, "demand").status, "pass", "Flintmere demand");
    check(gate(flintmereGates, "access").metrics.confirmedPermittedUnits >= 60, "access must expose absolute permitted units");
    check(gate(flintmereGates, "demand").metrics.maxCemeterySupplyConcentration <= 0.4, "demand must enforce supply concentration");
    const cindernookGates = evaluations[2].gates;
    check(gate(cindernookGates, "access").reasonCodes.includes("ACCESS_UNKNOWN_UNITS_ABOVE_BOUND"), "unknown inventory must retain absolute bound");
    equal(gate(cindernookGates, "access").metrics.unknownSensitivity, "critical", "unknown sensitivity band");
    equal(gate(cindernookGates, "access").status, "watch", "unknown-only access evidence must be research watch");
    equal(qualification.computeCountyVerdict(cindernookGates), "researching", "unknown-only county verdict must be researching");
    equal(gate(evaluations[1].gates, "legal").status, "block", "required_not_held remains a hard legal block");

    // Cross-county access cannot be silently selected for an otherwise bound roster.
    const crossCountyAccess = { ...set.evidence.find((item) => item.id === "e-holloway-access"), id: "e-holloway-cross-county", countyId: set.cases[1].countyId };
    const crossGate = await qualification.evaluateAccessGate({ roster: flintmereRoster, scope: flintmereScope, countyId: flintmereRoster.countyId, evidence: [...set.evidence, crossCountyAccess], policy: set.policy });
    check(crossGate.reasonCodes.includes("ACCESS_CROSS_COUNTY_EVIDENCE"), "cross-county access evidence rejection");
    equal(crossGate.status, "block", "cross-county integrity fault remains a hard block");
    const substitutionGate = await qualification.evaluateAccessGate({ roster: { ...flintmereRoster, commitmentHash: "sha256-substituted" }, scope: flintmereScope, countyId: flintmereRoster.countyId, evidence: set.evidence, policy: set.policy });
    equal(substitutionGate.status, "block", "roster substitution remains a hard block");
    const contradictedAccess = { ...set.evidence.find((item) => item.id === "e-holloway-access"), id: "e-holloway-contradicted", verification: "contradicted", contradictedByEvidenceIds: ["e-holloway-access"] };
    const contradictionGate = await qualification.evaluateAccessGate({ roster: flintmereRoster, scope: flintmereScope, countyId: flintmereRoster.countyId, evidence: [...set.evidence, contradictedAccess], policy: set.policy });
    equal(contradictionGate.status, "block", "access contradiction remains a hard block");

    // Verified legal requires locator, author, different attester, and a non-future date.
    const legal = set.evidence.find((item) => item.id === "e-flintmere-legal");
    if (!legal) throw new Error("legal fixture missing");
    const unattested = { ...legal, independentAttestation: { ...legal.independentAttestation, attesterId: legal.author.actorId } };
    equal(qualification.evaluateLegalGate(flintmere.countyId, [unattested], set.policy).status, "block", "self-attested legal record rejection");
    const future = { ...legal, source: { ...legal.source, observedAt: "2027-01-01" } };
    check(qualification.computeEvidenceConfidence(future, set.policy).reasons.includes("future-dated: no recency credit"), "future evidence receives no recency credit");
    equal(qualification.evaluateLegalGate(flintmere.countyId, [future], set.policy).status, "block", "future legal evidence rejection");

    // Dovetail expiry cascade is reference-date based, preserves stage, and is idempotent.
    const dovetail = set.cases[3];
    const dovetailRoster = set.rosters.find((item) => item.countyId === dovetail.countyId);
    const dovetailScope = set.scopeVersions.find((item) => item.countyId === dovetail.countyId);
    if (!dovetailRoster || !dovetailScope) throw new Error("Dovetail fixture missing");
    const dovetailBaseline = evaluations[3].gates;
    check(dovetailBaseline.every((item) => item.status === "pass"), "Dovetail must begin all-green before temporal expiry");
    const expiryOne = await qualification.evaluateCaseAtReferenceDate({ caseRecord: dovetail, roster: dovetailRoster, scope: dovetailScope, evidence: set.evidence, policy: set.policy, referenceDate: "2027-03-01" });
    const expiryTwo = await qualification.evaluateCaseAtReferenceDate({ caseRecord: dovetail, roster: dovetailRoster, scope: dovetailScope, evidence: set.evidence, policy: set.policy, referenceDate: "2027-03-01" });
    equal(expiryOne.stage, dovetail.stage, "expiry must preserve stage");
    equal(qualification.stableSerialize(expiryOne), qualification.stableSerialize(expiryTwo), "expiry re-evaluation idempotence");
    check(expiryOne.blockers.length > 0 && expiryOne.verdict === "blocked", "expiry must create blockers without advancing the case");
    equal(gate(expiryOne.gateResults, "legal").status, "pass", "Dovetail legal remains green at access expiry");
    equal(gate(expiryOne.gateResults, "demand").status, "pass", "Dovetail demand remains green at access expiry");
    equal(gate(expiryOne.gateResults, "access").status, "block", "Dovetail access expires into block");
    check(gate(expiryOne.gateResults, "access").reasonCodes.includes("ACCESS_INVENTORY_MISSING"), "Dovetail expiry must be an access-specific blocker");
    check(gate(expiryOne.gateResults, "access").reasonCodes.includes("EVIDENCE_STALE"), "Dovetail stale evidence must remain a hard blocker");

    // User-facing files remain outside prohibited product boundaries.
    const uiFiles = [...(await collectFiles("app")), ...(await collectFiles("components"))].filter((path) => /\.(tsx|jsx|html)$/u.test(path));
    for (const path of uiFiles) {
      const content = await read(path);
      for (const pattern of [/public\s+listing/iu, /buyer\s+account/iu, /matching/iu, /price\s+comparison/iu, /payment/iu, /commission/iu, /referral\s+payout/iu, /document\s+upload/iu]) check(!pattern.test(content), `prohibited rendered capability in ${path}: ${pattern}`);
    }
  } catch (error) {
    failures.push(`behavioral verifier crashed: ${error instanceof Error ? error.message : String(error)}`);
  }
}
if (failures.length > 0) { console.error("PlotBridge verification failed:"); failures.forEach((failure) => console.error(`- ${failure}`)); process.exitCode = 1; }
else console.log("PlotBridge verification passed: policy, roster, evidence, and temporal controls are active.");
