# WORKPASS78 — shutdown durability repair and project accounting

Date: 2026-11-30  
Repository: `ailtron1ss-rgb/NK1`  
Base branch/commit: `workpass70-source` / `9f609c8523dc87497c3729befd85b100c71bcc2d`  
Implementation PR #1244: https://github.com/ailtron1ss-rgb/NK1/pull/1244  
Implementation commit validated by CI: `e70812c3108478a8053e88f95f0c321a9fb40aef`  
Validated tree: `b72fe9b34882b141aacff212791824b1e4316f44`

## Source integrity

Work is isolated in `workpass78-shutdown-durability-2026-11-30`. `main` and `workpass70-source` were not modified; PR #1244 remains Draft and unmerged.

The uploaded 2026-10-19 ZIP differs from the current Git source branch in key blob IDs and was not used as a replacement. The exact PR source tree contains 10,831 blobs, 925 directories, 11,756 tree nodes and 294,059,127 source bytes. Recursive Git tree retrieval was not truncated.

A full source snapshot was produced by GitHub Actions from merge-preview commit `3285f27063c912e5a1f362a75ea150bea633b06a`; its tree SHA equals the PR-head tree. ZIP CRC passed. The inner CI ZIP SHA-256 before delivery-document refresh was `4f2b3b48289443edfeef19f0a19b5a739688698cad23866f0b1565c919cc97be`.

## Confirmed defect

In `runtime/neuro-kurisu/src/server/server.mjs`, SIGINT/SIGTERM handling awaited `runtime.flush()` but called asynchronous `runtime.stop()` without await, then released the process lock, closed the HTTP server, and exited with code 0. `OrganismRuntime.stop()` already implements the final durability boundary (queue/scheduler drain, Core and sidecar persistence, forced world checkpoint, continuity-ledger flush/close and durable/partial receipt). The server coordinator failed to wait for that Promise and could conceal a failed final save.

## Change

Added `runtime/neuro-kurisu/src/server/shutdown-coordinator.mjs`:
1. close temporal session when runtime is ready;
2. await `runtime.flush()` for separate runtime stores/sidecars;
3. await `runtime.stop()` for final Core/world/ledger durability;
4. release process lock only after stop settles.

Each stage is attempted even if a prior stage fails; failures are returned for reporting. In `server.mjs`, shutdown is awaited, new HTTP connections are no longer accepted during shutdown, stage failures produce a non-zero exit code, and a 30-second deadline exits with code 1. Runtime-init failure sets its non-zero code before shutdown. The two flush stages are intentionally retained because they cover distinct persistence obligations.

Added `tests/server-shutdown-coordinator.mjs` covering deferred stop/lock ordering, stage ordering, error continuation and runtime-not-ready behavior.

## Validation

For implementation commit `e70812c...` (the PR head when validation ran; later commits changed only maintenance documentation), GitHub Actions reported **21/21 workflows successful**, with 0 failures, 0 cancellations and 0 pending runs. Main workflow:
- `NK1 Unified organism runtime`, run `46365974573`: success;
- shutdown coordinator regression step: success;
- full validated-tree packaging step: success;
- artifact upload step: success.

The wider successful PR workflow set also includes core regression, app UI browser smoke, clean startup smoke, runtime wiring, Module Dependency Audit, P25, memory/learning, NMCN, Mem0, Action Gateway governance, Hexis and other component validations. These are automated validations, not proof of complete product readiness.

## Full-file byte inventory and manual review

A SHA-256 pass was performed on all 10,831 files of the CI source snapshot: **10,831/10,831 (100%)**, covering 294,059,127 bytes. The inventory CSV and summary JSON are delivered in the maintenance folder. UTF-8 line counting found 10,732 text files and 4,323,157 text lines; 99 files were binary or non-UTF-8.

Manual code review is tracked separately:
- COMPLETE: 3 files;
- PARTIAL: 2 files;
- NOT_REVIEWED: 10,826 files.
- In the five-file shutdown focus set, 731/6,931 lines were read in exact ranges (10.55%). Across the full UTF-8 project text, confirmed manually reviewed ranges are 731/4,323,157 (0.0169%). Hashing, indexing, grep and tests are not counted as manual reading.

The full SHA-256 inventory is byte validation, not manual review. Large source files remain PARTIAL and are not labelled complete.

## Next P0

Next work is the actual persistence checkpoint integration, not cosmetic compression: map canonical state owners and commit/restore points; integrate `RuntimeCheckpointEnvelope` with atomic durable writes, journal cursor and recovery; preserve legacy v1 reads; add tamper, partial-write, crash and restart tests; prove deterministic next-step continuation. Full source manual review and target-device/browser acceptance remain open. No whole-project readiness percentage is claimed because a defensible behavioral denominator has not yet been established.

## Follow-up pass — bounded shutdown and fatal-error durability

The first implementation still had three defects on the same boundary:

1. `await serverClosed` was unbounded. `server.close()` resolves only after every socket closes, so a keep-alive client (or a socket that became idle after its response finished) could hold the callback past the 30-second deadline. The process then exited with code 1 even though durability had succeeded, reporting a durable shutdown as a failure.
2. A repeated SIGINT/SIGTERM was ignored because `shuttingDown` returned early, so an operator could not abort a wedged shutdown.
3. There was no `uncaughtException`/`unhandledRejection` path: a fatal runtime error terminated the process without running the durability boundary at all.

Changes:

- `drainHttpServer()` closes the listener, sweeps idle keep-alive sockets until none remain, and destroys whatever is still open after the grace window (default 3 s). It returns `{ drained, forced }` and is bounded independently of the absolute 30 s deadline.
- `createShutdownRunner()` is the single idempotent shutdown entry point. The first call closes the listener before durability work starts, runs `finalizeRuntimeShutdown()`, waits for the bounded drain, and exits 0 only when every durability stage succeeded and no fatal status was already set. A repeated call exits immediately with 130/143; the force-exit deadline still exits 1.
- `server.mjs` now wires the runner for SIGINT, SIGTERM, `uncaughtException` and `unhandledRejection`. The startup-failure path uses the same runner, so a partially initialized runtime is still flushed and the lock is still released.

Validation in this environment:

- `node --experimental-strip-types tests/server-shutdown-coordinator.mjs` → PASS (4 original plus 8 new behavioral cases against a real `node:http` server).
- `node scripts/typecheck-runtime.mjs` → `TYPECHECK=DEGRADED` (syntax-only; the TypeScript compiler is not installed locally). `npx -p typescript@5.9.3 tsc -p tsconfig.clean.json --noEmit` → PASS.
- `node --experimental-strip-types tests/server-smoke.mjs` → `SERVER_SMOKE=PASS`.
- Manual SIGTERM against the real server process: exit code 0 in 344 ms.
- GitHub Actions for this follow-up head commit: pending at the time of writing; earlier head ran 21/21 successful workflows.

Still not verified: browser/Live2D E2E, real Android/Termux audio, long soak, production build with database migration.

## Change boundaries

No release version, schema, dependency or lockfile changes. No source files were deleted. PR #1244 remains Draft and has not been merged.


## Review hardening — 2026-12-01

The exact pre-hardening PR head `8f15b4b6dc6b26732f3a16c851d04d3c9b648204` had 25/25 completed GitHub check-runs successful. A line-level review found two shutdown edge cases not covered by that green run:

- The absolute force-exit timer was unreferenced. If all other event-loop handles disappeared while a durability promise remained pending, Node could exit before the intended deadline callback. The timer now remains referenced until the shutdown promise settles.
- After the HTTP grace period, `closeAllConnections()` was called but its server-close callback was not awaited. Runtime persistence could therefore begin before the listener's connection-close boundary completed. The forced path now awaits that callback, and the runner returns exit code 1 for a forced/incomplete drain even if persistence itself succeeds.

The regression suite now checks the close callback, non-zero status for forced request destruction, and the referenced deadline. The unified runtime workflow's `pull_request.paths` now includes `runtime/neuro-kurisu/src/server/**` and `docs/maintenance/WORKPASS78_*`; otherwise later server-only changes could skip the workflow.

These hardening changes are pending CI on the new PR head. The 25/25 result above applies only to the pre-hardening head.
