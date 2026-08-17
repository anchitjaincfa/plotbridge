# PlotBridge architecture

## Product boundary

PlotBridge is a private cemetery-transfer diligence workspace. It evaluates sourced county research against committed rules and registry scope. The demo is fictional, uses four `F-` counties and `example.test` sources, and must be served with a fictional-data watermark and `noindex`.

It is not a public discovery or transaction product. The application must not render public listings, identity/account matching, price or comparable analysis, payments, commissions, referral payouts, or document-blob capabilities.

## Committed qualification model

A qualification decision is the product of five independently inspectable inputs:

1. **County registry scope.** `CountyRosterScopeVersion` identifies the county registry snapshot.
2. **Committed roster.** `Roster` contains objective registry entries only. Each entry repeats its county. `commitmentHash` is SHA-256 over county, scope/version hash, registry cutoff, and canonicalized entries.
3. **Versioned policy.** `QualificationPolicyVersion` holds all thresholds plus a SHA-256 immutable hash. A gate always stamps the policy version it used.
4. **Sourced evidence.** Every record has an author, source locator, and an optional independent attestation. Verified legal support needs a distinct attester and a non-empty locator.
5. **Reference date.** The engine can be re-run at a later date without mutating the case stage or history.

Hashes are cryptographic fingerprints, not signatures. They become tamper-evident when compared with the value retained in an immutable commit or audit record.

## Guard rules

- `TransferCase` persists only durable workflow fields. Gate results and blockers are never cached on the case; callers derive them fresh from the current committed roster, evidence, policy version, and reference date.
- Roster derivation has no gate or case-criteria input. A blocked candidate stays in the registry roster.
- A roster is locked before outreach. `verifyRosterBinding` recomputes the commitment hash and rejects substituted scope, county, or entries.
- A cross-county roster entry cannot be derived. Cross-county access evidence blocks county access rather than being silently selected.
- Policy threshold changes are append-only. If the roster is locked or referenced by outreach, an amendment requires a reason plus approval identity/rationale from someone other than the requester.
- Legal is county-scoped. `required_not_held` blocks. A license or exemption requires current, independently attested evidence; exemptions also require a written-basis locator.
- Contradictory access or demand evidence blocks the corresponding gate even if another record would otherwise score higher.
- Future-dated evidence receives zero recency credit and cannot qualify the current reference date.

## County gates

### Legal

`evaluateLegalGate` uses only records for the target county. It returns structured reason codes such as `LEGAL_REQUIRED_NOT_HELD`, `LEGAL_MISSING_ATTESTATION`, and `EVIDENCE_FUTURE_DATED`.

### Inventory-weighted access

`evaluateAccessGate` evaluates all entries in the committed county roster. For selected county-local access evidence it computes:

`confirmed permitted units / total reported inventory`

Unknown inventory stays in the denominator. The policy requires coverage, minimum confirmed units, a maximum unknown-unit count, and a maximum unknown-inventory share. The output includes an `unknownSensitivity` band: `none`, `low`, `moderate`, `high`, or `critical`.

### County demand and supply diversity

`evaluateDemandGate` is county-level, not a single-cemetery check. It requires configured current demand signals, at least 60 confirmed permitted supply units in the demo policy, and no cemetery contributing more than 40% of the county's confirmed permitted supply. It reuses the same committed-roster inventory assessment as access.

## Temporal behavior

`evaluateCaseAtReferenceDate` recalculates gates and blockers for a supplied reference date. It does not modify `TransferCase.stage`. The Dovetail fixture begins in `outreach_in_progress`; moving the reference date beyond evidence freshness opens blockers and produces a blocked verdict while preserving that stage. Repeating the same call is deterministic and idempotent.

## First-increment APIs

- `createInitialPolicy`, `createPolicyAmendment`, `hashPolicyVersion`
- `deriveRoster`, `verifyRosterBinding`, `lockRosterForOutreach`
- `evaluateLegalGate`, `evaluateAccessGate`, `evaluateDemandGate`, `evaluateQualificationGates`
- `assessCountyInventory`, `computeCountyVerdict`, `evaluateCaseAtReferenceDate`
- `buildDemoFixtures()` returns the authoritative locked policy, scopes, rosters, cases, evidence, and fictional scenarios for the UI.

## Test matrix

| Control | Behavioral check |
| --- | --- |
| Policy lock | SHA stability, gate policy stamp, append-only parent, independent approval after roster lock/outreach |
| Roster binding | Valid commitment passes; substituted hash, cross-county entry, and cross-county access evidence reject |
| Access | Inventory-weighted coverage, absolute confirmed units, unknown-unit/share bounds, sensitivity band |
| Demand | Locked county supply at least threshold, signals, and maximum per-cemetery concentration |
| Legal evidence | Independent attestation, locator, exemption basis, required-not-held, and future-date behavior |
| Temporal cascade | Dovetail expiry creates blockers, preserves case stage, and returns identical result when repeated |
| Demo boundary | Four fictional counties, fictional sources, and rendered-capability scan |

Run `node scripts/verify.mjs` after dependencies are installed to execute this behavior matrix in memory. It uses TypeScript transpilation in memory and writes no artifact.
