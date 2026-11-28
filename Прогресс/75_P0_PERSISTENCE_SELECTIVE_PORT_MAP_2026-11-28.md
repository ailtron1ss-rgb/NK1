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
