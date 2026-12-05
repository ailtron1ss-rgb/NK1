# P0 persistence integration — selective port map
**Date:** 2026-11-28  
**Canonical base:** `workpass70-source@7f9f1bcdb68f3ddc95a07fe0e0be9952d8a80872`  
**Source PR:** #1198 (OPEN, DRAFT; head `54cbd67bd4df8cd134cb260991f6f1c14e2cf218`)  
**Purpose:** record exact current-source compatibility findings before any persistence code is ported.

## Verified canonical state
- Current branch ref resolves to `7f9f1bcdb68f3ddc95a07fe0e0be9952d8a80872`; tree `bf76560f1e5b918e663b89395d452666adcf0651`.
- Prior post-merge exact-head CI for this SHA: 16/16 successful.
- Prior browser UI smoke for this SHA: 53/53 passed; no page/console errors or failed requests. The WebGL run used Chromium SwiftShader, not native Android GPU.
- PR #1198 is still open/draft. Its base is stale and its files overlap the canonical source; it is not safe to merge wholesale.
- `main` and Release assets were not changed in this pass.

## Source inventory and exact file evidence
| File | Source | Blob SHA | Inspection status |
|---|---|---|---|
| `RuntimeCheckpointEnvelope.ts` | PR #1198 head | `8aba54f1bcacef909afba0d4ecb7bb85e4672be8` | Full 263-line file read |
| `OperationalJournal.ts` | canonical | `b1b226bac8a293153375beff10e18115bf68dad8` | Full 8,382-byte file read |
| `RecoveryWatchdog.ts` | canonical | `9ca310a8779256d02705fb90b43ff2c25eba2667` | Full 5,891-byte file read |
| `OrganismRuntime.ts` | canonical | `8841701aece103c462c08423be6a87086fa0fd04` | Connector returned truncated content; not counted as fully analyzed |
| `OrganismCore.ts` | canonical | `a1ce64db351d66011a9ff263c5ba82092a173e36` | Content endpoint returned empty payload; no semantic inspection claimed |
| `ContinuityLedger.ts` | canonical | `738abd7a3629791d0b6ba9ddf4e077d56f3b7de1` | Full file read in prior pass |
| `package.json` | canonical | `8bd6df34081128fffb4779aeddebb5bd1e3e8fad` | Full 303,299-byte file fetched; scripts located |

## Compatibility findings
1. The canonical OperationalJournal already provides a FIFO write queue, `flush()` barrier, and `cursor()` barrier. Cursor reads happen after all earlier queued writes; it fsyncs the active file and attempts parent-directory fsync. It reports `directorySynced=false` when non-strict fsync fails. Therefore the donor cursor feature is not a missing primitive to copy blindly.
2. The donor envelope v2 expects a journal cursor with exact keys and validates segment count/byte bounds, active-segment hashes, payload hashes, compression sizes, owner snapshots and a manifest digest. Its cursor schema is compatible at the type/field level with the current canonical OperationalJournal.
3. The donor envelope captures five owners: World, OpenLoop, CognitiveSpine, RiskAwareRecovery and CognitiveHealth. It also stores a journal cursor. Its validation uses strict exact-key checks and compressed payload caps.
4. The canonical RecoveryWatchdog already separates liveness from durability: construction and heartbeat do not advance `lastCheckpointAt`; only an explicit commit/checkpoint boundary should do so. Its current blob is newer/canonical and must be preserved as the authority.
5. The critical remaining integration point is OrganismCore's atomic save lifecycle and OrganismRuntime's owner capture/restore/projection ordering. These two large files could not be fully retrieved through the current file-content endpoint in this pass. No speculative patch was made to them.
6. The donor branch includes 29 changed paths; 11 overlap canonical files. Its `OrganismCore.ts`, `OrganismRuntime.ts`, `OperationalJournal.ts`, `RecoveryWatchdog.ts`, `ContinuityLedger.ts`, `StateMigrations.ts`, `ActionGateway.ts`, workflow and tests cannot be copied as whole files.
7. Donor's documented 79/79 workflow result belongs to donor code head, not the current canonical SHA. It is not transferred as a canonical acceptance claim.

## Safe port sequence
- [x] Recheck canonical SHA and donor PR state.
- [x] Read canonical OperationalJournal and RecoveryWatchdog; read donor envelope v2.
- [x] Confirm journal cursor contract compatibility.
- [ ] Retrieve complete current Core and Runtime sources through a reliable source path; record blob SHA and full byte/line coverage.
- [ ] Map Core save hooks, Runtime owner snapshot providers, startup restore preflight, sidecar projection retry, rollback on failed Core commit, and stop receipt.
- [ ] Port the smallest coherent code slice on a dedicated branch; preserve canonical journal/watchdog implementations.
- [ ] Add/port focused regression tests for envelope generation rollback, sidecar projection failure/retry, invalid-envelope fail-closed restore, and journal cursor ordering.
- [ ] Run exact-head focused tests, typecheck, dependency audit and full CI.
- [ ] Independent review; Android/Termux cold-restart and storage-loss soak.

## Explicit exclusions
- No whole-PR merge.
- No deletion of duplicate donor branches.
- No modification to `main`, tags, or Release assets.
- No claim of Android/Termux physical-device acceptance.
- No claim that Core/Runtime files are fully analyzed.

## Next action
Obtain a complete, verifiable copy of canonical `OrganismCore.ts` and `OrganismRuntime.ts` (without substituting the stale donor versions), then perform the save/restore lifecycle mapping before writing production code.


## Update 2026-11-30 — production integration merged

### Canonical result

- Source immediately before integration: `workpass70-source@9f609c8523dc87497c3729befd85b100c71bcc2d`, tree `9ef11997e1da30a7dc8f77c855011516601244d1`.
- PR #1243: [P0 Runtime checkpoint envelope integration](https://github.com/ailtron1ss-rgb/NK1/pull/1243).
- PR head: `a1acc6d9343a12521a0b229ef2d8923c934741e1`, tree `6d878532b9b44cf777f8cded0f4a31ea0f32b023`.
- Compare at merge: 7 commits ahead, 0 behind; 7 paths; +359 / -23.
- Squash result: `cae8d1bc88285a8cf4d06bcddf5a9ff0dcd6438d`; parent is the exact pre-merge source SHA; result tree is the exact PR-head tree `6d878532b9b44cf777f8cded0f4a31ea0f32b023`.
- Current `workpass70-source` now resolves to the merge commit above. `main` remains `06e01cdd0a8e60ed70991f22e842887f544d1ebf`.

### Exact blobs in the merged tree

| Path | Blob SHA |
|---|---|
| `.github/workflows/nk1-runtime-checkpoint-envelope-integration.yml` | `3cb3306a8114ab2ed4d9936ddda22076bda0b2af` |
| `runtime/neuro-kurisu/package.json` | `3f281c8b06b589e08db546cdcb9169abc161ea40` |
| `runtime/neuro-kurisu/src/organism/core/OrganismCore.ts` | `c330f694f8082c27f89287496f5e2549537ae3c0` |
| `runtime/neuro-kurisu/src/organism/core/OrganismRuntime.ts` | `56c818a806613eb6f6891fa24d16d8940fa3775f` |
| `runtime/neuro-kurisu/src/organism/persistence/StateMigrations.ts` | `c98e52ae9916e27de369af9e27ff8fe58b693b21` |
| `runtime/neuro-kurisu/tests/big-pass-324-core-watchdog.mjs` | `c0ca459ecf479e46406fd47d55d5f415b6ddbd20` |
| `runtime/neuro-kurisu/tests/runtime-checkpoint-envelope-integration-20261129.mjs` | `7fb6ca09a17035139b4b97ab0e83075a6f76e43a` |

The complete seven-file patch was inspected. It adds canonical Core save/rollback, five Runtime owner snapshots, journal cursor capture, fail-closed envelope restore, migration preservation, focused acceptance tests and the path-filtered workflow. No donor files were copied wholesale.

### Verification

- Exact PR head `a1acc6d9343a12521a0b229ef2d8923c934741e1`: 90/90 GitHub Actions check-runs successful.
- Focused PR workflow: [run 46251001706](https://github.com/ailtron1ss-rgb/NK1/actions/runs/46251001706) — success.
- Focused workflow on the actual merge commit: [run 46378238935](https://github.com/ailtron1ss-rgb/NK1/actions/runs/46378238935) — success.
- No submitted reviews or unresolved review threads at merge.
- Scope is five owner snapshots plus a journal cursor in the canonical Core generation. The cursor records file/directory sync results; this does not claim journal replay or physical-device power-loss certification.

### Updated P0 branch/PR register

| PR / branch | Current evidence | Decision |
|---|---|---|
| #1243 / `aspect/p0-runtime-checkpoint-envelope-integration-20261129` | Merged as `cae8d1bc88285a8cf4d06bcddf5a9ff0dcd6438d`; branch tree equals merge tree | Safe cleanup candidate |
| #1242 / `revival/runtime-checkpoint-envelope-foundation-20261128` | Merged as `9f609c8523dc87497c3729befd85b100c71bcc2d`; branch tree equals merge tree | Safe cleanup candidate |
| #1235 / `neurocore-unified/workpass-08-source-candidate-live-20261128` | Merged as `b8b965b31c5e5d89eae834c6bf0a1727284df241`; branch tree equals merge tree | Safe cleanup candidate |
| #1198 / `aspect/p0-persistence-integration-20261126` | 29 changed paths; 12 ahead / 108 behind current source; diverged | Keep; do not merge wholesale |
| `integration-p0-durability-consolidation-20261127` | Same exact HEAD `54cbd67bd4df8cd134cb260991f6f1c14e2cf218` as #1198; same tree `9b67f99b094fc71fe07f44ac1d55dc54572dbbaf` | Exact alias; keep until #1198 unique content is dispositioned |
| #1240 / `revival/p0-runtime-checkpoint-envelope-20261128` | 4 paths; 2 ahead / 2 behind current source; test-first acceptance overlaps #1243 but has separate doc/workflow | Keep for review; compare/retire only after preserving any unique test value |
| #1170 / `aspect/p0-runtime-checkpoint-envelope-20261124` | 14 changed paths; 29 ahead / 108 behind | Keep; inspect projection-fault matrix and unique tests selectively |
| #1174 / `aspect/continuity-runtime-durability-20261125` | 12 changed paths; 23 ahead / 67 behind | Keep; separate ContinuityLedger/ActionGateway work |
| #1217 / `aspect/recovery-watchdog-durable-checkpoint` | 2 changed paths; 8 ahead / 68 behind | Keep; RecoveryWatchdog semantics need exact current-source review |

The codec `RuntimeCheckpointEnvelope.ts` from #1198 is already preserved in canonical source as exact blob `8aba54f1bcacef909afba0d4ecb7bb85e4672be8`. #1243 adds the production save/restore wiring. The donor's other unique ContinuityLedger, OperationalJournal, RecoveryWatchdog, ActionGateway, workflow, documentation and fault-matrix changes have not been declared integrated merely because the envelope codec was ported.

### Branch inventory and cleanup

- Full post-merge inventory: 1,212 branches; 269 open PRs.
- Relative to the previous report: branches +3 (1,209 → 1,212); open PRs +2 (267 → 269).
- Three branch refs above have exact tree equality with their merged PR results and are safe candidates for later cleanup.
- No branch was deleted. The repository's branch-retirement workflow is read-only (PR #1151); no automatic deletion or rewrite was attempted.

### Release artifacts

Published release metadata remains unchanged from 2026-10-19:
- Neuro ZIP: 135,290,615 bytes; GitHub asset digest `c5cf6a63661e28b30f976d03c8839a231341d73a09489b9066f062e29b224286`.
- WorkPass70 Hotfix ZIP: 136,354,713 bytes; GitHub asset digest `9effadfcf0d402b462dd9cf2fd5b5793742039c9260db80578be830952bf52eb`.

Binary ZIP download and re-hash were not available in this run; only the published asset metadata/digests were checked. No Release asset or `main` change is claimed.


### Post-merge CI follow-up — 2026-11-30

The first push-triggered attempt of `OmeStro 20 — Constitution Evolution` failed in the unrelated server ratification assertion: `constitution-evolution-server.mjs:101` expected HTTP 403 but observed HTTP 409 (`ActionGateway did not create a ratification ticket`). Runtime typecheck, app typecheck and the preceding constitutional tests had passed. The same workflow had passed on the PR head before merge.

The failed job was rerun without changing source; attempt 2 succeeded. Final merge-commit push result: **36/36 workflows successful, 0 failed, 0 running**. Focused checkpoint integration on merge SHA also succeeded. The transient first-attempt failure is retained here rather than silently omitted.
