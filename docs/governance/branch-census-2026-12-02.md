# NK1 branch census refresh — 2026-12-02

Repository: `ailtron1ss-rgb/NK1`  
Snapshot date: 2026-12-02 (GitHub REST API, fully paginated)  
Purpose: current branch inventory and open-PR dependency crosswalk. This is an audit snapshot, not deletion authorization.

## Repository anchors

- Default/release metadata branch: `main` @ `06e01cdd0a8e60ed70991f22e842887f544d1ebf`.
- Integration/source branch: `workpass70-source` @ `599321383b2282bb63d33e0618dd8e271c6a3e4d`.
- GitHub compare reports no common ancestor between `main` and `workpass70-source`. Keep their roles separate; do not merge them as if they were ordinary sibling feature branches.
- Repository rulesets endpoint returned an empty list. Branch-list API reports `protected: false` for every listed ref. The dedicated branch-protection endpoint returned 403 to this integration, so detailed protection settings could not be independently read.

## Current branch inventory

- Branch refs: **1217**.
- Unique HEAD SHAs: **1216**.
- Exact duplicate HEAD groups: **1**.
- Exact duplicate refs involved: **2**.
- Duplicate SHA `54cbd67bd4df8cd134cb260991f6f1c14e2cf218`: `aspect/p0-persistence-integration-20261126` and `integration-p0-durability-consolidation-20261127`.

### Namespace distribution

| Namespace | Refs |
|---|---:|
| `aspect` | 364 |
| `(unprefixed)` | 260 |
| `fix` | 185 |
| `work` | 159 |
| `consolidation` | 69 |
| `feature` | 44 |
| `docs` | 34 |
| `integrate` | 25 |
| `feat` | 19 |
| `neurocore-unified` | 13 |
| `audit` | 6 |
| `research` | 5 |
| `planning` | 4 |
| `revival` | 4 |
| `cline` | 3 |
| `architecture` | 2 |
| `governance` | 2 |
| `optimization` | 2 |
| `rebase` | 2 |
| `automation` | 1 |
| `ci` | 1 |
| `compat` | 1 |
| `experiment` | 1 |
| `jules` | 1 |
| `maintenance` | 1 |
| `memory` | 1 |
| `nk1` | 1 |
| `perf` | 1 |
| `prototype` | 1 |
| `runtime` | 1 |
| `salvage` | 1 |
| `test` | 1 |
| `typescript` | 1 |
| `verify` | 1 |

## Open pull requests and dependencies

- Open PRs: **272**.
- Draft: **217**; ready for review: **55**.
- Open PRs last updated before 2026-11-15: **194**. Staleness is a review queue signal, not proof that the work is obsolete.
- Distinct base branches referenced by open PRs: **51**.

| Base branch | Open PRs |
|---|---:|
| `workpass70-source` | 145 |
| `main` | 32 |
| `integration` | 13 |
| `work/nk1-final-release-gate-2026-10-26-r3` | 8 |
| `aspect/neurok-engineering-os-20261103` | 5 |
| `audit/repository-wiring-contracts-2026-10-25` | 5 |
| `nk1-workpass508-retrieval-abstention-evidence-2026-10-27` | 4 |
| `fix/outcome-projection-index-restore-2026-10-26` | 4 |
| `workpass334-inner-imperative-homeostasis-2026-10-24` | 4 |
| `workpass206-runtime-evaluator-wiring` | 4 |
| `nk1-hexis-canonical-apply-2026-10-27` | 3 |
| `feature/visual-embodiment` | 2 |
| `fix/mega-cognitive-progress-tracking-2026-10-26-r3` | 2 |
| `workpass332-live-runtime-kernel-2026-10-24` | 2 |
| `workpass331-unified-cognitive-kernel-2026-10-24` | 2 |
| `operation-omega-hexis-2026-10-24` | 2 |
| `aspect/http-perimeter-and-closure-growth-20261125` | 1 |
| `aspect/p0-runtime-checkpoint-envelope-20261124` | 1 |
| `aspect/spineonly-selfauthorship-current-20261124` | 1 |
| `aspect/selfauthorship-verified-execution-current-20261124` | 1 |
| `aspect/p0-plugin-input-quarantine-20261124` | 1 |
| `workpass72-completion-mega-architecture` | 1 |
| `aspect/self-improvement-patch-receipts-20261103` | 1 |
| `feature/memory` | 1 |
| `fix/experience-continuum-proof-authority-2026-11-02` | 1 |
| `fix/hexis-belief-dedupe-contract-2026-10-27` | 1 |
| `work/nk1-big-pass-373-cross-ledger-rollback-2026-10-26` | 1 |
| `fix/hexis-hmx-atomic-staging-on-idempotent-2026-10-26` | 1 |
| `work/hexis-evidence-adapter-2026-10-26` | 1 |
| `fix/workpass357-parent-lineage-proxy-restore-2026-10-26-r2` | 1 |
| `hexis-h1-memory-evidence-lineage-2026-10-26` | 1 |
| `fix/workpass356-strict-tool-receipt-ingress-2026-10-26` | 1 |
| `workpass372-unified-cycle-ingress` | 1 |
| `workpass371-canonical-kernel-ingress` | 1 |
| `workpass370-atomic-kernel-cycles` | 1 |
| `fix/workpass355-safe-snapshot-restore-2026-10-26` | 1 |
| `workpass369-atomic-operational-cycle` | 1 |
| `workpass368-receipt-replay-fail-closed` | 1 |
| `audit/b276-execution-attribution-2026-10-26` | 1 |
| `workpass367-receipt-reference-lineage` | 1 |
| `workpass368-receipt-ref-lineage` | 1 |
| `workpass367-receipt-lineage-verification` | 1 |
| `workpass354-completion-anchor-provenance` | 1 |
| `workpass330-temporal-memory-integrity` | 1 |
| `fix/cognitive-interrupt-severity-normalization-2026-10-25` | 1 |
| `fix/runtime-typecheck-dependency-contracts-2026-10-25` | 1 |
| `workpass329-hexis-assimilation` | 1 |
| `work/node24-project-pin-rebased-20261025` | 1 |
| `nk1-ready-unified-cycle-restore-integrity-20261025` | 1 |
| `feature/learning` | 1 |
| `feature/personality` | 1 |

The accompanying JSONL snapshot records each current branch's exact HEAD SHA, `protected` field, open PRs using it as a head, and open PRs using it as a base. It does not infer historical PR absence or branch age.

## Version/status-name candidates

A lexical scan found **299** branch names containing markers such as `-vN`, `-rN`, `-rebased`, `-current`, `-final`, `-consolidated`, `-source-sync`, `-stack`, or `-refresh`. These map to **242** normalized name families, **38** of which contain multiple refs. These are comparison queues only. Similar names do not prove duplicate content.

## Retirement safety

1. Preserve every branch referenced by an open PR, either as head or as base, until that PR/dependency is resolved.
2. Do not delete based on branch name, age, closed PR state, or merged label alone.
3. For each candidate, compare merge-base and full commit ancestry against the correct canonical source; inspect changed paths/blobs and unique tests/docs; check all PR history and dependent bases.
4. An exact same-HEAD alias is only a candidate if one keeper remains and no open PR or external dependency requires the alias.
5. The repository already has a draft read-only retirement remediation in PR #1158. Its stated purpose is to remove the previous workflow's DELETE path and make retirement audit GET-only. Do not restore automatic deletion.
6. No branch refs or pull requests were changed by this census refresh.

## Snapshot limitations

- This JSONL is a fully paginated inventory of current branch refs plus current open-PR head/base associations.
- It is not a full historical PR crosswalk; closed and merged PR history still needs to be joined for each candidate family.
- Commit timestamps and complete commit lists are not embedded here. Fetch them for selected candidates before retirement.

## File-tree and content similarity audit — 2026-12-02

A second-stage inspection fetched complete recursive Git trees for 24 branch heads across 6 multi-version families. Comparison used full relative file paths, file counts, blob SHA identity (exact file content), and per-path sizes. These are actual repository trees, not filename-only guesses.

Across the six sampled families there were 37 pairwise comparisons:
- File-path Jaccard similarity ranged from 99.81% to 100%.
- Exact blob matches among shared paths ranged from 99.68% to 99.98%.
- Mean values across rounded pair results were approximately 99.95% path overlap and 99.91% exact-content match.
- Each sampled family contains multiple refs with almost the same ~9,600–10,000-file repository snapshot. Most differences are concentrated in a small set of files, while some branches add whole tests, workflows, docs, or modules.

| Version family | Refs inspected | Files per tree | Path overlap | Exact blob match among shared paths | Changed paths vs anchor |
|---|---:|---:|---:|---:|---:|
| Ed25519 approval-encoding closure | 5 | 9,693–9,694 | 99.97–100% | 99.89–99.96% | 5–10 |
| Browser affect coherence | 4 | 9,888–9,907 | 99.81–99.98% | 99.93–99.97% | 9–26 |
| Strict Ed25519 approval encoding | 4 | 9,671–9,673 | 99.98–100% | 99.89–99.98% | 2–13 |
| Unified substrate runtime integration | 4 | 9,695–9,710 | 99.82–99.98% | 99.68–99.93% | 41–48 |
| VRM normalized motor | 4 | 9,918–9,920 | 99.98–100% | 99.93–99.96% | 4–9 |
| Affect restore integrity | 3 | 9,960–9,970 | 99.90–99.97% | 99.88–99.93% | 11–14 |

### What source inspection revealed

1. Ed25519 approval-encoding closure is not five interchangeable copies. The r3 tree has a materially stricter SkillRevisionGate.ts than r4: malformed persisted rows are validated as unknown data, numeric thresholds are rejected when out of bounds, and cross-family holdout pairs are explicitly rejected and counted. The r4 version uses looser coercion/clamping and simpler validation. The r3 test exercises malformed rows, invalid options, replayed receipts, and cross-family pairs. This is a concrete example where the shorter implementation is not necessarily better. Workflow/docs differences still need selective retention.

2. Browser affect coherence contains additive subsystems. The final tree adds an Inspect AI evidence evaluator with exporter, tests, and documentation. rebased2 contains those additions plus a LongMemEval memory adapter, benchmark runner, tests, workflow, and package changes. rebased differs in a smaller set of browser voice/license-evidence files. The extra modules are not duplicate noise; they are candidate features to preserve while reconciling changed avatar prosody and workflow files.

3. Strict Ed25519 approval encoding has a near-identical late pair. r4 and r5 differ in only two paths in the inspected tree. The later tree also contains tools/supervised-service-specs.mjs and its test, absent from earlier r2/r3 snapshots. Changed persistence, supervisor, and candidate-store files still require behavioral review before selecting a canonical implementation.

4. Unified substrate runtime integration has the widest divergence in this sample. Its four trees still share at least 9,694 file paths, but 41–48 paths differ against the r4 anchor. Differences include core learning/promotion code, runtime wiring, workflows, tests, and WORKPASS documentation. Treat this family as a layered integration candidate, not something to collapse by keeping the newest suffix.

5. VRM normalized motor has a clear additive implementation candidate. rebased2 and source-sync introduce app/src/components/avatar/embodimentUiBridge.ts and app/scripts/embodiment-ui-bridge.test.mjs; AvatarStage.tsx wires semantic body projection and renderer handoff into the UI. The bridge explicitly declares renderer capabilities and unsupported channels. Tests cover state projection, clamping, renderer capabilities, handoff, and monotonic crossfade. Preserve this unique work pending execution of its tests.

6. Affect restore integrity is a feature-layer family, not merely three snapshots. The rebased tree adds InteroceptivePrecisionAllocator, B306 outcome-attribution workflow/tests, and cross-lingual memory bridge tests, while changing MemoryOS2.ts, OrganismCore.ts, and interoceptive components. These additions need evaluation and selective integration, not disposal as a rebased duplicate.

### Quantified scope and limits

- The lexical candidate scan identifies 38 multi-ref name families containing 95 refs out of 1,217 total refs.
- Full tree-level comparison is complete for 6 of those 38 families / 24 refs. In these six, all 24 refs are structurally near-identical snapshots, but the differences include real feature additions and code-quality regressions/improvements.
- Therefore 95 is a candidate pool, not a count of proven duplicates. The other 32 families still need tree and source inspection. Branches with unrelated names may also be semantically similar and are not included in this lexical pool.
- The six-family sample suggests one canonical line per feature family plus selective porting of unique files/stronger implementations. It does not justify deleting any branch yet.
- Estimated long-term active working set: 15–30 branches (one integration line plus roughly 10–20 focused feature/maintenance lines). This is a target architecture, not a deletion count. Unique unmerged work must first be integrated or explicitly archived.

### Next audit actions

1. Complete tree-level comparison for the remaining 32 multi-ref families.
2. Review changed source files and tests by invariants, validation strictness, failure handling, and executable test coverage, not file size or branch suffix.
3. Build a file-level merge map: keep / port / superseded / unresolved, with source branch and exact path for each item.
4. Join all open and closed PRs, head/base dependencies, and commit ancestry before any retirement decision.
5. Produce a proposed keeper branch and merge order per family. No automatic branch deletion or forced merge is authorized by this audit.
