# NK1 engineering inventory — 2026-12-07

## Verified repository checkpoint

- Canonical working branch: `workpass70-source`
- Exact target HEAD at audit start: `f9e12f112bff8bcb06f2f0bb70e2a0a38d2d75a3`
- `main` was not modified.
- No source/runtime files were changed by this audit.

## Branch census

GitHub REST branch pagination was read across 13 pages (100 entries on pages 1–12, 27 on page 13): **1,227 branch refs**.

- Unique commit HEADs: **1,225**.
- Exact duplicate-HEAD groups:
  - `54cbd67bd4df8cd134cb260991f6f1c14e2cf218`: `aspect/p0-persistence-integration-20261126`, `integration-p0-durability-consolidation-20261127`.
  - `f9e12f112bff8bcb06f2f0bb70e2a0a38d2d75a3`: `consolidation/unified-brain-ci-20261206`, `workpass70-source`.
- Equal HEAD is evidence of identical tips only; it is not authorization to delete either ref.
- The second group confirms that the technical branch created for the prior audit contains no commit beyond the canonical target.

## Library evidence inspected

Two pages of Library metadata were inspected (200 entries: 180 files and 20 folders in the returned pages). Relevant content was read from:

- `WORKPASS95_PART01_IMPLEMENTATION_REPORT_RU.md`
- `NEUROCORE_PART02_DEEP_AUDIT_AND_REPAIR_RU.md`
- `NEUROCORE_PART02_FILE_INVENTORY.csv`
- `PART_03_CROSS_PART_DEPENDENCIES_RU.csv`
- `PART10_ANALYSIS_RESULT.json`
- `WORKPASS95_PART01_TEST_RESULTS.log`
- `PART_07_WORKPASS96_SHA256.txt`

Findings:
- Part 01 reports 24/24 scoped policy-module tests, but explicitly does not claim a full runtime typecheck; dependencies from Parts 08, 15, 18, 21 and 24 remain necessary for cross-part validation.
- Part 02 records 11 changed source files, four new regression tests, zero deleted source files and zero missing source files. Its inventory includes preserved legacy/archive material; it is not a standalone application.
- Part 02 explicitly says `BrainIntegrationSpine.ts` had no active production consumer in the inspected tree. Do not wire it into Core without identifying its owning subsystem contract.
- Part 03's dependency ledger identifies cross-part owners and test-only/research edges. In particular, its replay benchmark is not evidence of a canonical production call site, and the configured memory dataset is absent from the source manifest.
- Part 07 checksum artifact records SHA-256 `9a8787e6e91df9f82ea92d42cb477c3f6dbcc61e6f86f917fcf6db4c56b6c65a` for `NEUROCORE_WORKPASS96_PART_07_OF_24.zip`.

## Unified Brain consolidation review

PR #1252 remains open and draft:
- Donor: `aspect/unified-brain-closed-loop-20261202` at `1285eb8afb07ca66d1bbf54fc9db54e9ce0e5890`.
- Target at audit start: `workpass70-source@f9e12f112bff8bcb06f2f0bb70e2a0a38d2d75a3`.
- Merge base: `599321383b2282bb63d33e0618dd8e271c6a3e4d`.
- Donor is 4 commits ahead and target is 30 commits ahead; compare status is `diverged`.
- GitHub currently reports `mergeable=true`, but donor and target are not equivalent.
- The seven brain implementation modules and `tests/unified-brain-substrate.mjs` exist on the target with different Blob SHAs from the donor. They must be compared semantically, not recopied.
- `tools/branch-convergence-audit.mjs` and its test are absent on the target. Their source is read-only and has focused pure-function tests, but this audit did not execute those tests or establish exact-head CI. They are therefore not promoted here.
- Donor combined-status lookup returned no status entries; this is not a successful CI result.

## Decision and next work

No production merge was made from PR #1252 or the older persistence/governance candidates. The 30-commit base divergence, differing brain-module blobs, changed manifests/Core, and missing exact-head verification make a wholesale merge unsafe.

Next:
1. Compare each of the seven brain modules against the target implementation by exported API, state schema, tick order, persistence and regression behavior.
2. Review `OrganismCore.ts` and both package manifests separately; do not copy donor versions wholesale.
3. Port the branch audit tool only after running its tests against the current repository and correcting any stale assumptions.
4. Re-run exact-head CI after any source integration.

This document is an additive audit record, not a release-readiness claim. No source branch was deleted, no history was rewritten, and no Release was published.
