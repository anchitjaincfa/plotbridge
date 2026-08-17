# PlotBridge product and delivery plan

## Purpose

PlotBridge is a high-trust diligence workspace for evaluating cemetery-transfer options. It is not a marketplace, a pricing engine, a legal-advice product, or a repository for correspondence bodies. Its purpose is to turn sourced research into an explainable, reviewable qualification decision before any outreach occurs.

The first release uses fictional counties, cemeteries, and source material. That boundary keeps the demo safe while the evidence, eligibility, inventory-access, demand, roster, and outreach-audit workflows are proven.

## Product principles

- Evidence before conclusions: every material assertion links to a dated source record.
- Explainable gates: a user can see why a candidate passed, is being watched, or is blocked.
- Conservative under uncertainty: unknown or contradictory evidence creates a watch or block state; it never upgrades a candidate.
- Versioned decisions: criteria and cemetery rules are append-only, hash-locked versions.
- Outreach only after qualification: a locked roster is required before an outreach attempt is recorded.
- Minimal sensitive data: preserve audit metadata, not message bodies, attachments, or unnecessary personal data.
- Human accountability: the product supports review and documentation; it does not replace legal, compliance, or cemetery-operator judgment.

## Primary users and jobs

| User | Job to be done |
| --- | --- |
| Diligence analyst | Build a sourced view of eligibility, county coverage, inventory access, and demand for a candidate cemetery. |
| Compliance reviewer | Understand the exact rules, evidence, confidence, and unresolved blockers behind a decision. |
| Operations lead | Move a transfer case from draft to a qualified, locked outreach roster without bypassing controls. |
| Auditor | Reconstruct what was known, which version of criteria applied, and when outreach was initiated. |

## End-to-end workflow

1. Create a draft transfer case for a fictional county and nominate candidate cemeteries.
2. Define versioned qualification criteria, including access coverage, demand, and evidence-freshness thresholds.
3. Capture evidence records with source publisher, URL, locator, observed date, retrieved date, subject, facts, and verification state.
4. Review contradictory and corroborating evidence; compute an evidence confidence band with reasons.
5. Evaluate legal, access, and demand gates for every candidate. Open blockers remain visible independently of case stage.
6. Produce a candidate roster from the current criteria and evidence cutoff. Lock the roster only when it is fit for outreach.
7. Record outreach metadata against the locked roster. Keep bodies and attachments out of the product data model.
8. Export or inspect the complete decision trail for review.

## Functional scope

### Case workspace

- Case list with stage, county, candidate count, blocker count, and latest evidence age.
- Case detail with a clear progress rail: draft, qualifying, ready for outreach, outreach in progress, and closed.
- A persistent blocker panel; status changes cannot hide unresolved risk.
- Criteria history with a visible hash, amendment reason, approver, and effective date.

### Research and evidence

- Cemetery and county directory for fictional records only.
- Evidence capture form with validation for source provenance and observation dates.
- Source cards that distinguish official records, cemetery materials, public notices, and other sources.
- Verification states for verified, corroborated, unverified, and contradicted observations.
- Evidence freshness indicators based on a policy-defined reference date and maximum age.
- Confidence score, confidence band, and human-readable reason list calculated from source state rather than manually entered.

### Qualification

- Rule builder for transfer eligibility, county coverage, inventory access, and demand signals.
- Deterministic legal, access, and demand gate evaluation with pass, watch, and block results.
- Candidate comparison view that shows evidence coverage, unknowns, contradictions, gate status, and blockers side by side.
- Explicit handling for claimed inventory that is not confirmed accessible.
- No automatic approval: a high score may inform review but cannot bypass a blocker or a required human decision.

### Roster and outreach controls

- Generate a roster from one criteria version and a fixed evidence cutoff.
- Lock state and lock timestamp displayed prominently.
- Prevent new outreach attempts until a roster is locked.
- Record outreach channel, timestamp, status, and target cemetery as audit metadata only.
- Make stale evidence or amended criteria visible as reasons to regenerate the roster.

### Audit and trust features

- Immutable identifiers and hashes for rule versions, criteria versions, and locked rosters.
- Timeline of case changes, evidence additions, rule amendments, roster generation, locks, and outreach events.
- Evidence references on every gate result and blocker.
- Clear empty, loading, incomplete-data, and contradiction states; the interface must never imply that missing data is a pass.

## Data and decision model

The TypeScript domain layer is the source of truth for the demo model:

- County and Cemetery are explicitly fictional.
- EvidenceRecord stores source inputs and EvidenceConfidence is computed on read.
- CemeteryRuleVersion and CriteriaVersion are append-only; a change creates a new version rather than mutating history.
- TransferCase keeps stage, gates, and blockers separate so unresolved risk remains visible.
- Roster binds a case to one criteria hash and one evidence cutoff before it can be locked.
- OutreachAttempt references the case, roster, and cemetery but intentionally omits correspondence content.

The UI should use seeded in-memory fixtures first. A later persistence layer must preserve these invariants, support migration/versioning, and prohibit direct mutation of locked or historical records.

## Technical approach

- Next.js with TypeScript, strict compiler settings, path aliases, and React strict mode.
- Server-first rendering for the initial dashboard and deterministic fixture data; client components only where interaction is needed.
- Pure domain functions for confidence, freshness, gates, blockers, and roster locking. These functions must be testable without UI state.
- Accessible semantic HTML, keyboard navigation, visible focus, adequate contrast, descriptive labels, and non-color-only status indicators.
- Responsive layouts that retain the evidence-to-decision relationship on small screens.
- No third-party tracking or real external-source scraping in the fictional demo.

## Quality, safety, and privacy requirements

- Validate source URLs and dates; retain source class and locators for auditability.
- Render all user-provided text as text, never HTML.
- Never treat a missing, stale, or contradicted record as a verified fact.
- Keep legal/compliance language descriptive and show that final review is human-owned.
- Do not store customer, decedent, family, correspondence, attachment, payment, or real cemetery data in the demo.
- Add unit coverage for all deterministic domain functions and interaction coverage for critical no-bypass paths.
- Run lint, type verification, and production build in continuous integration. Until a committed lockfile is generated remotely, CI uses npm install with lifecycle scripts disabled; switch to npm ci once the lockfile is checked in.

## Delivery sequence

1. Foundation: project configuration, domain types, static shell, fixture repository, and baseline CI.
2. Decision engine: confidence, freshness, gate, blocker, criteria-version, roster, and lock functions with tests.
3. Analyst workspace: dashboard, case list, case detail, evidence capture, and candidate comparison.
4. Compliance controls: rule/criteria history, contradiction handling, blocker visibility, timeline, and no-bypass checks.
5. Roster and outreach: generation, locking, eligibility guard, metadata-only outreach log, and audit views.
6. Hardening: accessibility pass, responsive QA, error states, seeded demo reset, dependency lockfile, CI upgrade to npm ci, and deployment review.

## Definition of done for the demo

The demo is complete when a reviewer can start with a fictional case, inspect sourced evidence, understand every gate and blocker, create a hash-bound roster, lock it, record only permitted outreach metadata, and reconstruct the decision trail. The remote build must pass lint, verification, and production build checks and deploy from the private repository without a local checkout.
