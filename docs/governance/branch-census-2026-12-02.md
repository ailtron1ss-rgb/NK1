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
