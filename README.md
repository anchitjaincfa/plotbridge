# PlotBridge

A high-trust county qualification and transfer-case diligence platform.

> **Demonstration status:** This repository ships fictional scenarios and a non-indexed interface. It is not a marketplace, brokerage, appraisal service, law firm, escrow provider, cemetery agent, or live transaction system.

## What it does

PlotBridge makes pre-pilot research reviewable before any operational program is considered:

- records only sourced observations and versioned cemetery rules;
- derives a county roster from objective registry scope, then locks it before outreach;
- calculates legal, access, and demand gates with provenance, freshness, and uncertainty;
- keeps workflow stage independent from safety blockers;
- preserves audit metadata without storing document blobs or correspondence content;
- shows four deliberately fictional scenarios, including refusal and automatic suspension paths.

## Safety boundary

The deployed demonstration contains no:

- public listings, buyer accounts, matching, pricing or comparables;
- payment, commission, referral, or payout features;
- real cemetery/county fixtures, personal data, document uploads, or contact releases;
- scarcity mechanics, tracking pixels, or an override for evidence-based gates.

See [the full plan](docs/PLAN.md) and [architecture](docs/ARCHITECTURE.md) for decision rules, guardrails, the acceptance matrix, and the roadmap to a private research instance.

## Development and verification

The project is intended to be built remotely through GitHub and Vercel.

```sh
npm install --ignore-scripts
npm run verify
npm run build
```

The CI workflow runs the same checks remotely. No source build artifacts are required on a local machine.
