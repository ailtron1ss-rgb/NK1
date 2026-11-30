# RuntimeCheckpointEnvelope foundation — 2026-11-28

## Scope
This change imports the bounded, versioned checkpoint-envelope codec from PR #1198 as an isolated foundation on top of canonical `workpass70-source`.

## Provenance
- Canonical base: `7f9f1bcdb68f3ddc95a07fe0e0be9952d8a80872`.
- Donor: PR #1198 head `54cbd67bd4df8cd134cb260991f6f1c14e2cf218`.
- Source path: `runtime/neuro-kurisu/src/organism/system/RuntimeCheckpointEnvelope.ts`.
- Source blob: `8aba54f1bcacef909afba0d4ecb7bb85e4672be8`.
- Source size: 18,201 characters; 264 lines as returned by the source fetch.
- Donor module is imported by current `OrganismCore.ts`, the canonical persistence boundary, and exposed through a read-only `runtimeCheckpointDiagnostics()` contract delegated by `OrganismRuntime`. This keeps the runtime dependency budget unchanged and does not change persistence semantics.

## Safety decisions
- Keep canonical `OperationalJournal.ts` and its cursor implementation untouched.
- Keep canonical `RecoveryWatchdog.ts` and its current `checkpointCandidate/commitCheckpoint` lifecycle untouched.
- Do not copy PR #1198's overlapping Core/Runtime files wholesale.
- No Core commit hook, owner sidecar projection, startup restore, recovery receipt, or shutdown ordering has been integrated yet. The diagnostic reports legacy/missing, invalid, or valid envelope state; it does not claim to restore or commit a checkpoint.

## Test coverage
The focused test covers v2 create/validate round trip, v1 compatibility, manifest tampering, owner-hash tampering, unknown fields, hostile Proxy rejection, invalid input rejection, and Runtime diagnostics for missing/invalid/valid envelopes. The workflow uses the repository's Node 24 pin and Actions v7.

## Status
- Module transferred: yes.
- Runtime read-only diagnostic wiring: yes.
- Focused test and workflow: yes.
- Durable Core checkpoint write/restore integration: not yet.
- Canonical merge: not yet; this remains a reviewable PR.
