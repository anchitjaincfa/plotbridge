# PlotBridge architecture

## Product boundary

PlotBridge is a private county-qualification and transfer-case diligence workspace for cemetery service areas. It is not a live brokerage or a public discovery surface. Research mode stores only sourced observations and their provenance; conclusions are calculated from those observations.

The first public-facing artifact is an illustrative demo only. It uses four fictional counties, `example.test` sources, a persistent fictional-data watermark, and `noindex`. It must never present real locations, live availability, contact content, transaction flows, or private source documents.

The UI must not render capabilities for public listing browse, buyer accounts, matching, price/comparables, payments/commissions, referral payout, or document blobs. Those concepts are outside both the domain model and the route map.

## First implementation increment

The initial release is a read-only Next.js interface backed by TypeScript fixture data and pure domain functions. It contains no write API, external data fetching, authentication integration, file upload, or message-body storage.

Approved first-increment surfaces are:

- workspace overview with case and gate summaries;
- private research views for cemetery, county service area, rules, and evidence provenance;
- transfer-case views with independent stage, gates, blockers, and history;
- deterministic roster and outreach-audit views; and
- methodology and fixture-demo disclosure.

The initial source layout is intentionally small:

- `lib/domain.ts` contains only typed, non-transactional domain data.
- `lib/fixtures.ts` has the four fictional scenarios and validation guard.
- `lib/qualification.ts` has side-effect-free calculations and lock rules.
- `scripts/verify.mjs` is a dependency-free policy regression check.

## Core model

`CemeteryCountyServiceArea` is the many-to-many relationship between a cemetery and a county. Every service-area record carries the evidence IDs that support that link; there is no single-county shortcut on `Cemetery`.

`EvidenceRecord` holds a source reference, observation, verification state, corroboration IDs, contradiction IDs, and optional structured facts. It intentionally has no editable confidence field. `computeEvidenceConfidence` derives a score and band from source class, verification, freshness, corroboration, and contradictions.

`CemeteryRuleVersion` holds objective, machine-evaluable predicates and an immutable hash. A `CriteriaVersion` applies a similarly hashed criteria chain to a case. Both are append-only: a newer version references its parent rather than editing history.

`TransferCase.stage` describes workflow progress only. `blockers` are independently derived from gate results. A case can be in outreach progress while a gate or compliance blocker remains visible.

## Gate policy

Three pure gate functions determine case eligibility:

1. **Legal** passes only with current, verified positive evidence and no current credible negative evidence. A supported negative observation blocks the gate.
2. **Access** uses `confirmedAccessibleUnits / totalUnits`. Unknown units contribute zero to confirmed access; an access record with unknown inventory cannot be treated as fully confirmed. Missing totals and missing confirmation block the gate.
3. **Demand** requires the configured count of current, sourced, non-contradicted signals of moderate or strong strength. No evidence is insufficient evidence.

Evidence older than `maximumEvidenceAgeDays` does not provide current support. Confidence is visible beside each gate so the user can inspect why a result is pass, watch, or block.

## Guard rules

1. Every real research observation must provide publisher, URL, locator, observed date, retrieval date, subject, and verification state.
2. Evidence confidence is derived on read. A contradiction returns an insufficient confidence result and cannot support a gate.
3. Service-area eligibility requires an explicit county join backed by evidence.
4. Legal status never defaults to pass; missing, stale, or contradicted support blocks qualification.
5. Access is inventory-weighted. Unknown inventory counts against confirmed access rather than being ignored.
6. Demand is a declared policy test, not a subjective case-stage transition.
7. A roster is derived solely from passing gates, rule version, criteria hash, and evidence cutoff. It exposes no manual add/remove path.
8. A roster must be locked with its matching criteria hash before outreach metadata can be recorded.
9. After outreach begins, a criteria change is an append-only amendment. It requires a reason and compliance approval, creates a new hash, and requires a fresh roster.
10. Outreach stores timestamp, channel, and status metadata only; it stores neither correspondence content nor attachments.
11. Demo fixtures require exactly four `F-` fictional counties and fictional cemeteries. All demo source URLs stay under `example.test`.
12. Public responses must send `X-Robots-Tag: noindex` and display the fictional-data watermark. The app should enforce these in its layout/route configuration when UI work begins.

## Fixture scenarios

| County | Cemetery | Expected result |
| --- | --- | --- |
| Flintmere (`F-FLM`) | Holloway Memorial | Legal, access, and demand all pass. The derived roster is locked before the illustrative outreach attempt. Holloway also demonstrates a second service area in Harrowbay. |
| Harrowbay (`F-HBR`) | Cedar Vale Grounds | A current verified restrictive legal observation blocks a stale, conflicting positive observation. |
| Cindernook (`F-CRN`) | Northgate Rest | Only 15 of 100 units have confirmed access; the remaining 85 unknown units count against access and block the case. |
| Valebridge (`F-VLE`) | Willow Quay Memorial | Legal and access are supported, but the lone demand signal is stale and unverified, so demand blocks. |

The fixture also contains a compliance-approved illustrative amendment after the locked Flintmere roster. The old roster remains historical and is never overwritten.

## Test matrix

| Layer | Required assertion |
| --- | --- |
| Unit: confidence | Official, verified, fresh, corroborated evidence scores higher; contradictions are insufficient. |
| Unit: legal | Current credible negative evidence blocks; only current verified support passes. |
| Unit: access | Fully confirmed inventory passes; 15 confirmed / 100 total with 85 unknown blocks; missing inventory blocks. |
| Unit: demand | Configured fresh sourced signals pass; stale or weak solitary signals do not. |
| Unit: roster | Identical criteria, cutoff, and gate inputs produce the same hash and entries; any failed gate removes the candidate. |
| Unit: lock | Outreach fails for unlocked, mismatched, or absent roster entries. Post-outreach amendment fails without compliance approval. |
| Integration | Case stage does not remove blockers. A fresh roster is required after an approved criteria amendment. |
| UI | Watermark and noindex are present; research, evidence, case, roster, and outreach traces remain inspectable. |
| Policy | `node scripts/verify.mjs` confirms the four-county fixture boundary, mandatory controls, and prohibited rendered-surface scan. |

## Operations

The repository is private. Changes should be made through reviewed commits and deployed only from the protected default branch. The demo cannot become operational by changing copy alone: an operational mode would require authenticated private storage, provenance review, an approved compliance workflow, and a separate security review.
