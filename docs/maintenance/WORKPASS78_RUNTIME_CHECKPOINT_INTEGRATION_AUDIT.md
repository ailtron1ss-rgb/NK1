# WORKPASS78 — RuntimeCheckpointEnvelope integration audit

Date: 2026-11-30  
Source branch: `workpass78-shutdown-durability-2026-11-30`  
Scope: checkpoint codec, runtime owner stores, startup order, flush/stop order, journal cursor and atomic file store.

## Executive finding

`RuntimeCheckpointEnvelope.ts` is a validated serialization/validation codec, not yet the active persistence transaction. Its presence and successful unit test do not prove that the organism writes, selects, restores, or replays an envelope.

Verified from the current branch:
- `createRuntimeCheckpointEnvelope()` is used by the foundation test only; there is no production call site in the inspected runtime source.
- `validateRuntimeCheckpointEnvelope()` is used for read-only diagnostics through `OrganismRuntime.runtimeCheckpointDiagnostics()` → `OrganismCore.runtimeCheckpointDiagnostics()`.
- Runtime still restores and writes its five represented owners independently.
- The startup sequence makes it unsafe to insert an envelope save at the beginning of `OrganismRuntime.init()`: Core init occurs first, then runtime-owned sidecars are loaded.
- A multi-file transaction cannot be created by merely saving the envelope after current sidecar writes; it needs a defined commit point, generation policy, recovery/rollback rules and one canonical owner.

## 1. Owner inventory — actual code paths

| Envelope owner | In-memory owner | Existing persistence path | Restore | Other writes |
|---|---|---|---|---|
| world | `WorldEnvironment` / `this.environment` | `config.worldStateStore` or `stateFile` with `.world.json` suffix | `OrganismRuntime.init()`, `environment.restore(world)` | `checkpointWorld(true)`, periodic world checkpoint |
| openLoop | `OpenLoopRadar` / `this.openLoopRadar` | `stateFile.open-loops.json` | `openLoopStore.load()` then `openLoopRadar.restore()` | `persistOpenLoopMutation()`, `flush()`, mutation wrappers |
| cognitiveSpine | `CognitiveSpineScheduler` | `stateFile.cognitive-spine.json` | `cognitiveSpineStore.load()` then restore | `persistCognitiveSpineSchedule()` during operation and stop |
| riskAwareRecovery | `UnifiedCognitiveCycle` recovery state | `stateFile.risk-aware-recovery.json` | `riskAwareRecoveryStore.load()` then restore | `persistRiskAwareRecovery()` during operation and stop |
| cognitiveHealth | injected monitor, optional | `stateFile.cognitive-health.json` unless injected store | optional monitor restore | provider/monitor-specific; stop currently does not list a separate cognitive-health durability receipt |

Journal cursor is a separate envelope field. `OperationalJournal.cursor()` serializes behind prior writes, fsyncs the active journal file and attempts directory fsync before returning a cursor. It is not itself an owner snapshot.

## 2. Exact startup order and hazard

In `OrganismRuntime.init()` (lines 649–780):
1. journal init event;
2. `await core.init()`;
3. restore tracker, retry backoff, procedural skills, synaptic matrix;
4. restore Open Loop sidecar;
5. restore optional cognitive-health sidecar;
6. restore cognitive-spine sidecar;
7. restore risk-aware-recovery sidecar;
8. restore other runtime services from Core's system snapshot;
9. restore world sidecar into Environment;
10. initialize embodiment and register runtime tools.

Therefore the Core's first initialization/checkpoint can occur before runtime-owned sidecars are restored. Writing a new envelope during Core init could capture default values and later overwrite the valid sidecar state. The first safe full envelope checkpoint must occur only after all owner restores and validation have completed, with an explicit no-write bootstrap phase.

## 3. Existing write behavior

- Open Loop has mutation-time persistence with rollback on save failure (`persistOpenLoopMutation`, around lines 3372 onward); it also saves in runtime flush.
- Cognitive Spine and Risk-Aware Recovery are independently persisted during runtime and again during stop.
- World uses its own checkpoint path.
- Core has a separate canonical state store and flush boundary.
- Continuity Ledger and Operational Journal are separate append-only persistence mechanisms.

A single envelope cannot become authoritative while these paths continue to mutate independently unless every mutation is either:
(a) included in a coordinated transaction, or
(b) explicitly treated as a write-through sidecar and reconciled by a generation/commit manifest. Otherwise the envelope may be internally valid but stale relative to sidecars.

## 4. FileStateStore durability facts

`FileStateStore` serializes writes per instance, writes a temporary file, fsyncs the temp file, atomically renames it, and optionally fsyncs the parent directory. It maintains a backup and supports JSON and V8 encodings.

Important constraints:
- strict directory fsync defaults to false unless configured or environment-enabled;
- directory fsync can be periodic in non-strict mode;
- a successful `save()` in default mode does not prove that the directory entry is durable across power loss;
- each store has its own save queue, not a transaction across stores;
- backup rotation and recovery are per-file, not a cross-owner atomic commit.

Any envelope commit advertised as durable must use a store configured for strict directory fsync (or an equivalent platform-specific durability contract) and must verify the persisted generation after commit. If the platform cannot fsync directories, the receipt must say so rather than silently claiming power-loss durability.

## 5. Envelope codec constraints found

The codec:
- supports V2 with manifest hash, owner hashes and compressed per-owner payloads;
- retains V1 validation compatibility;
- bounds per-owner and total payload sizes;
- validates world tick and each owner shape;
- includes journal offset metadata.

Risks to address before production integration:
1. V1 is accepted with a synthetic journal cursor where `directorySynced=false`; it must be marked legacy/unanchored and must not be promoted to a fully durable V2 commit without replay/reconciliation.
2. V2 validation currently permits a cursor with `directorySynced=false`; this is acceptable for diagnostics but insufficient as a durable-commit acceptance rule. Production commit must require `fileSynced=true` and `directorySynced=true`, or return a weaker durability grade.
3. `cognitiveHealth` is nullable and optional in runtime configuration; absence must be explicit in the owner manifest, not silently confused with a successfully restored empty monitor.
4. The envelope carries a journal cursor but no production code currently replays/validates journal records against that cursor.
5. `coreTick` and `worldTick` need a cross-owner consistency rule; world owner validation only proves its own tick matches the envelope's worldTick.
6. Generation selection, previous-generation retention, atomic replacement, torn-write recovery and fallback policy are not implemented by the codec.
7. Codec compression/hash success is not a durability proof and must never be reported as one.

## 6. Safe implementation protocol (next P0)

Do not add a write call to Core.init or the first half of Runtime.init. Implement in these stages:

### Stage A — read-only coordinator and capture contract
- Add a runtime-owned coordinator after all sidecar restores have completed.
- Capture immutable snapshots from the canonical owners only; no duplicate state owners.
- Capture Core tick, World tick, each owner tick/sequence and the journal cursor under a quiescent runtime queue barrier.
- Require cross-owner consistency and reject partial/unavailable owner capture.
- Keep legacy Core and sidecar restore behavior unchanged in this stage.

### Stage B — shadow envelope write
- Write envelopes to a new generation-specific file, never replacing the legacy stores yet.
- Use temp file → file fsync → atomic rename → parent directory fsync.
- Keep previous committed generation until the new generation is fully verified.
- Read the file back, validate V2, check manifest and owner hashes, confirm generation and journal cursor.
- Report durability as FULL only if file and directory sync both succeed; otherwise PARTIAL/UNCONFIRMED.
- Continue all legacy writes and restores; compare envelope snapshots against the live owner snapshots.

### Stage C — crash/restart proof
- Inject termination before temp write, after temp write, after file fsync, after rename and after directory fsync.
- Verify previous generation remains readable until new generation commits.
- Verify recovery chooses only the latest complete valid generation.
- Verify journal replay starts at the recorded cursor without gaps or duplicate application.
- Verify deterministic next step (decision + world transition + owner state) before/after restart.
- Verify V1 import is read-only migration input and cannot mask absent V2 durability.

### Stage D — controlled authority transfer
- Only after shadow comparison and crash tests pass, make envelope the canonical cross-owner commit record.
- Keep owner sidecars as compatibility/export mirrors until migration is proven; then deprecate one at a time with explicit versioned migration.
- Preserve rollback to previous generation and existing legacy readers until a separate release gate approves removal.

## 7. Review and evidence status

Files fully read in this audit:
- `RuntimeCheckpointEnvelope.ts` — 264 lines;
- `runtime-checkpoint-envelope-foundation.mjs` — 109 lines;
- `FileStateStore.ts` — 260 lines;
- `OperationalJournal.ts` — 212 lines.

Relevant ranges read in `OrganismRuntime.ts`:
- owner fields and constructor paths: 400–460, 590–617;
- startup and restore order: 649–780;
- stop durability obligations: 2921–3125;
- final flush and diagnostics: 3507–3520;
- Open Loop write-through mutations: 3390–3445.

`OrganismRuntime.ts` is 3,586 lines and remains PARTIAL, not complete. `OrganismCore.ts` is 1,408,310 bytes; the repository file API did not return its body in this inspection, so no line-level review of it is claimed. Its blob identity and size were verified from the Git tree only.

No runtime behavior was changed in this audit. This is deliberate: wiring the envelope before solving startup order and sidecar write-through consistency could silently overwrite good state with stale/default state.

## 8. Acceptance gates

- [ ] Canonical owner capture after all restores
- [ ] Quiescent queue barrier and consistent tick vector
- [ ] Strict durable generation commit
- [ ] Read-back validation
- [ ] Journal cursor continuity and replay
- [ ] Torn-write and crash matrix
- [ ] V1 migration and V2 authority rules
- [ ] Deterministic next-step continuation
- [ ] Shadow comparison against existing sidecars
- [ ] Only then controlled authority transfer

Current status: codec foundation implemented; production envelope integration NOT IMPLEMENTED; whole-project readiness remains unquantified.


## Subsequent canonical update — 2026-12-01

This audit is a historical snapshot of `workpass70-source@9f609c8523dc87497c3729befd85b100c71bcc2d`. It must not be read as the current source state. After that snapshot:

- PR #1242 merged the checkpoint-envelope foundation at `9f609c8523dc87497c3729befd85b100c71bcc2d`.
- PR #1243 merged the first production Core/Runtime checkpoint write-and-restore integration at `cae8d1bc88285a8cf4d06bcddf5a9ff0dcd6438d`.

Therefore the historical statements above that there were zero production envelope call sites and that production integration had not started are superseded for the current canonical source. This does **not** establish complete journal replay, cross-process crash-matrix coverage, Android power-loss durability or deterministic next-step recovery; those remain separate acceptance gates.
