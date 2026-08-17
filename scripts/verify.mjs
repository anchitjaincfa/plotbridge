#!/usr/bin/env node
/**
 * Dependency-free-at-runtime verification for PlotBridge's safe demo controls.
 * It uses the repository's installed TypeScript compiler to transpile the pure
 * TypeScript modules in memory. No emitted files or local artifacts are created.
 * Run after npm install: node scripts/verify.mjs
 */
import { access, readFile, readdir } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

function check(condition, message) {
  if (!condition) failures.push(message);
}

function equal(actual, expected, message) {
  check(Object.is(actual, expected), `${message}: expected ${String(expected)}, received ${String(actual)}`);
}

async function expectThrows(action, message) {
  try {
    await action();
    failures.push(`${message}: expected an error`);
  } catch {
    // Expected failure proves this guard is active.
  }
}

async function exists(path) {
  try {
    await access(path, fsConstants.F_OK);
    return true;
  } catch {
    return false;
  }
}

async function read(relativePath) {
  return readFile(join(root, relativePath), "utf8");
}

async function collectFiles(relativePath) {
  const start = join(root, relativePath);
  if (!(await exists(start))) return [];
  const entries = await readdir(start, { withFileTypes: true });
  return (await Promise.all(entries.map(async (entry) => {
    const child = join(relativePath, entry.name);
    return entry.isDirectory() ? collectFiles(child) : [child];
  }))).flat();
}

function dataModule(source) {
  return `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
}

async function loadPureModules() {
  const imported = await import("typescript");
  const typescript = imported.default ?? imported;
  const compilerOptions = {
    target: typescript.ScriptTarget.ES2022,
    module: typescript.ModuleKind.ESNext,
    moduleResolution: typescript.ModuleResolutionKind.Bundler,
  };
  const transpile = (source, name) => {
    const result = typescript.transpileModule(source, { compilerOptions, fileName: name, reportDiagnostics: true });
    const diagnostics = result.diagnostics ?? [];
    if (diagnostics.some((diagnostic) => diagnostic.category === typescript.DiagnosticCategory.Error)) {
      throw new Error(`Unable to transpile ${name}`);
    }
    return result.outputText;
  };

  // qualification.ts only imports types, so its in-memory module has no runtime dependency.
  const qualificationUrl = dataModule(transpile(await read("lib/qualification.ts"), "qualification.ts"));
  const fixtureOutput = transpile(await read("lib/fixtures.ts"), "fixtures.ts")
    .replace(/from ["']\.\/qualification["']/gu, `from ${JSON.stringify(qualificationUrl)}`);
  const fixturesUrl = dataModule(fixtureOutput);
  return { qualification: await import(qualificationUrl), fixtures: await import(fixturesUrl) };
}

function gate(caseRecord, name) {
  const result = caseRecord.gateResults.find((item) => item.gate === name);
  if (!result) throw new Error(`Missing ${name} gate`);
  return result;
}

for (const relativePath of ["lib/domain.ts", "lib/fixtures.ts", "lib/qualification.ts", "docs/ARCHITECTURE.md"]) {
  check(await exists(join(root, relativePath)), `missing required file: ${relativePath}`);
}

if (failures.length === 0) {
  try {
    const { qualification, fixtures } = await loadPureModules();
    fixtures.validateDemoFixtures();
    const set = await fixtures.buildDemoFixtures();

    // Four fictional, source-isolated scenarios.
    equal(set.counties.length, 4, "fixture county count");
    check(set.counties.every((county) => county.fictional && county.demoCode.startsWith("F-")), "fixture counties must be fictional F- codes");
    check(set.evidence.every((record) => record.source.url.includes("example.test")), "fixture evidence must remain fictional");

    // Baseline scenario behavior: pass, jurisdictional legal block, unknown access block, stale-demand block.
    equal(gate(set.cases[0], "legal").status, "pass", "Flintmere legal gate");
    equal(gate(set.cases[0], "access").status, "pass", "Flintmere access gate");
    equal(gate(set.cases[0], "demand").status, "pass", "Flintmere demand gate");
    equal(gate(set.cases[1], "legal").status, "block", "required_not_held must disqualify the county");
    equal(gate(set.cases[2], "access").status, "block", "unknown access must remain in roster denominator");
    equal(gate(set.cases[3], "demand").status, "block", "stale demand must not qualify");

    // Roster membership is registry scope only: Cindernook remains in its locked roster despite a blocked access gate.
    const cindernookRoster = set.rosters.find((roster) => roster.countyId === set.cases[2].countyId);
    check(Boolean(cindernookRoster?.entries.some((entry) => entry.cemeteryId === set.cases[2].candidateCemeteryIds[0])), "blocked qualification must not remove registry roster membership");
    check(set.rosters.every((roster) => roster.lockState === "locked" && roster.scopeHash.startsWith("sha256-")), "rosters must be SHA-256 locked");

    // Canonical serialization makes equivalent object order yield the same crypto fingerprint.
    const firstHash = await qualification.hashObject({ b: [2, 3], a: 1 });
    const secondHash = await qualification.hashObject({ a: 1, b: [2, 3] });
    equal(firstHash, secondHash, "canonical SHA-256 hash stability");

    // Higher confidence wins over a newer lower-confidence inventory observation.
    const hollowayAccess = set.evidence.find((record) => record.id === "e-holloway-access");
    if (!hollowayAccess) throw new Error("Holloway access fixture missing");
    const newerLowerConfidence = {
      ...hollowayAccess,
      id: "e-holloway-access-low",
      source: { ...hollowayAccess.source, observedAt: "2026-08-15" },
      verification: "unverified",
      facts: { ...hollowayAccess.facts, inventory: { confirmedUnits: 1, reportedUnits: 1 } },
    };
    equal(
      qualification.selectEvidenceByConfidenceThenRecency([hollowayAccess, newerLowerConfidence], fixtures.DEMO_POLICY).id,
      hollowayAccess.id,
      "inventory selection must prioritize confidence before recency",
    );

    // A bounded unknown share can pass, but turning a known entry into unknown is monotonic and blocks.
    const aggregateRoster = {
      ...set.rosters[0],
      entries: [
        set.rosters[0].entries[0],
        { cemeteryId: "cemetery-cedar-vale", registryEvidenceIds: [] },
        { cemeteryId: "cemetery-willow-quay", registryEvidenceIds: [] },
        { cemeteryId: "cemetery-northgate", registryEvidenceIds: [] },
      ],
    };
    const boundedPolicy = { ...fixtures.DEMO_POLICY, minimumAccessCoverage: 0.6, minimumConfirmedUnits: 1, maximumUnknownShare: 0.3 };
    equal(qualification.evaluateAccessGate(aggregateRoster, set.evidence, boundedPolicy).status, "pass", "bounded unknown share may pass");
    const moreUnknownEvidence = set.evidence.map((record) =>
      record.id === "e-willow-access" ? { ...record, facts: { ...record.facts, accessDisposition: "unknown" } } : record,
    );
    equal(qualification.evaluateAccessGate(aggregateRoster, moreUnknownEvidence, boundedPolicy).status, "block", "additional unknowns must not improve access");

    // Contradictions, missing exemption basis, and self-approval are hard blocks.
    const nonSelectedContradiction = {
      ...hollowayAccess,
      id: "e-holloway-access-conflict",
      verification: "contradicted",
      facts: { ...hollowayAccess.facts, accessDisposition: "contradicted" },
    };
    const contradictoryEvidence = [...set.evidence, nonSelectedContradiction];
    equal(
      qualification.evaluateAccessGate(set.rosters[0], contradictoryEvidence, fixtures.DEMO_POLICY).status,
      "block",
      "a nonselected contradiction blocks access rather than being deprioritized",
    );
    const noMemoEvidence = set.evidence.map((record) =>
      record.id === "e-valebridge-legal" ? { ...record, facts: { ...record.facts, writtenBasisLocator: "" } } : record,
    );
    equal(qualification.evaluateLegalGate(set.cases[3].countyId, noMemoEvidence, fixtures.DEMO_POLICY).status, "block", "missing exemption memo blocks legal gate");
    await expectThrows(
      () => qualification.createCriteriaAmendment({
        previous: set.criteria[0], rules: set.criteria[0].rules, reason: "Test amendment", requesterId: "same-person", hasOutreach: true,
        approval: { approverId: "same-person", rationale: "Self approval", approvedAt: fixtures.DEMO_DATE }, createdAt: fixtures.DEMO_DATE,
      }),
      "self approval must be rejected",
    );

    // User-facing source is the rendering boundary; docs and guards may describe forbidden features.
    const uiFiles = [...(await collectFiles("app")), ...(await collectFiles("components"))].filter((path) => /\.(tsx|jsx|html)$/u.test(path));
    const prohibitedUiPatterns = [/public\s+listing/iu, /buyer\s+account/iu, /matching/iu, /price\s+comparison/iu, /payment/iu, /commission/iu, /referral\s+payout/iu, /document\s+upload/iu];
    for (const relativePath of uiFiles) {
      const content = await read(relativePath);
      for (const pattern of prohibitedUiPatterns) check(!pattern.test(content), `prohibited rendered capability in ${relativePath}: ${pattern}`);
    }
  } catch (error) {
    failures.push(`behavioral verifier crashed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

if (failures.length > 0) {
  console.error("PlotBridge verification failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("PlotBridge verification passed: safe demo behavior and controls are active.");
}
