#!/usr/bin/env node
/**
 * Dependency-free policy verification for PlotBridge's safe demo boundary.
 * Run with: node scripts/verify.mjs
 *
 * This script deliberately validates source-level invariants without requiring a
 * TypeScript runtime. The application test suite can exercise the exported pure
 * functions separately once a test runner is installed.
 */
import { access, readFile, readdir } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const requiredFiles = [
  "lib/domain.ts",
  "lib/fixtures.ts",
  "lib/qualification.ts",
  "docs/ARCHITECTURE.md",
];
const failures = [];

function expect(condition, message) {
  if (!condition) failures.push(message);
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
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const child = join(relativePath, entry.name);
      if (entry.isDirectory()) return collectFiles(child);
      return [child];
    }),
  );
  return nested.flat();
}

for (const relativePath of requiredFiles) {
  expect(await exists(join(root, relativePath)), `missing required file: ${relativePath}`);
}

if (failures.length === 0) {
  const [domain, fixtures, qualification, architecture] = await Promise.all([
    read("lib/domain.ts"),
    read("lib/fixtures.ts"),
    read("lib/qualification.ts"),
    read("docs/ARCHITECTURE.md"),
  ]);

  // Domain controls: source provenance, separate blockers, and immutable locks.
  for (const token of [
    "interface EvidenceRecord",
    "interface CemeteryCountyServiceArea",
    "interface CemeteryRuleVersion",
    "interface CriteriaVersion",
    "interface Roster",
    "interface OutreachAttempt",
    "blockers: readonly CaseBlocker[]",
    "criteriaHash: string",
    "lockState: \"unlocked\" | \"locked\"",
  ]) {
    expect(domain.includes(token), `domain control missing: ${token}`);
  }

  // Qualification controls: derived confidence, objective gates, deterministic roster,
  // and an explicit post-outreach compliance path.
  for (const token of [
    "computeEvidenceConfidence",
    "contradicted evidence cannot support",
    "evaluateLegalGate",
    "evaluateAccessGate",
    "evaluateDemandGate",
    "unknown unit(s) count as unconfirmed access",
    "deriveRoster",
    "lockRosterForOutreach",
    "assertOutreachAllowed",
    "createCriteriaAmendment",
    "Compliance approval is required after outreach has started.",
  ]) {
    expect(qualification.includes(token), `qualification control missing: ${token}`);
  }

  // Fixture controls: exactly four invented counties and four required scenarios.
  const codes = [...fixtures.matchAll(/demoCode: "(F-[A-Z]{3})"/g)].map((match) => match[1]);
  expect(codes.length === 4, "demo must declare exactly four fictional county codes");
  expect(new Set(codes).size === 4, "demo county codes must be unique");
  expect(!fixtures.includes("fictional: false"), "demo fixtures must not opt out of fictional status");
  expect(fixtures.includes("example.test"), "demo evidence must use fictional example.test sources");
  for (const scenario of ["fullyQualified", "legalConflict", "unknownAccess", "staleDemand"]) {
    expect(fixtures.includes(`${scenario}:`), `fixture scenario missing: ${scenario}`);
  }
  expect(
    fixtures.includes("confirmedAccessibleUnits: 15, unknownUnits: 85"),
    "unknown-access fixture must retain the 15/85 inventory-weighted case",
  );

  // Architecture document must make demo, research, and outreach boundaries explicit.
  for (const heading of ["## Product boundary", "## Guard rules", "## First implementation increment", "## Test matrix"]) {
    expect(architecture.includes(heading), `architecture section missing: ${heading}`);
  }

  // UI copy is the relevant rendering surface. Documentation and enforcement code
  // may describe prohibited functionality, but user-facing app source may not.
  const uiFiles = [
    ...(await collectFiles("app")),
    ...(await collectFiles("components")),
  ].filter((path) => /\.(tsx|jsx|html)$/u.test(path));
  const prohibitedUiPatterns = [
    /public\s+listing/iu,
    /buyer\s+account/iu,
    /matching/iu,
    /price\s+comparison/iu,
    /payment/iu,
    /commission/iu,
    /referral\s+payout/iu,
    /document\s+upload/iu,
  ];
  for (const relativePath of uiFiles) {
    const content = await read(relativePath);
    for (const pattern of prohibitedUiPatterns) {
      expect(!pattern.test(content), `prohibited rendered capability in ${relativePath}: ${pattern}`);
    }
  }
}

if (failures.length > 0) {
  console.error("PlotBridge verification failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("PlotBridge verification passed: safe demo controls are present.");
}
