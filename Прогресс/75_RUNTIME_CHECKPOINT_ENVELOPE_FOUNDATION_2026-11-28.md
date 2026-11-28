# RuntimeCheckpointEnvelope foundation — 2026-11-28

## Scope
This change imports the bounded, versioned checkpoint-envelope codec from PR #1198 as an isolated foundation on top of canonical `workpass70-source`. It does **not** yet connect the envelope to `OrganismCore` or `OrganismRuntime`, and it does not replace the current OperationalJournal cursor or RecoveryWatchdog.

## Provenance
- Canonical base: `7f9f1bcdb68f3ddc95a07fe0e0be9952d8a80872`.
- Donor: PR #1198 head `54cbd67bd4df8cd134cb260991f6f1c14e2cf218`.
- Source path: `runtime/neuro-kurisu/src/organism/system/RuntimeCheckpointEnvelope.ts`.
- Source blob: `8aba54f1bcacef909afba0d4ecb7bb85e4672be8`.
- Source size: 18201 UTF-8 characters; 1 lines.
- Current canonical did not contain this module at the selected path.

## Safety decisions
- Keep canonical `OperationalJournal.ts` and its cursor implementation untouched.
- Keep canonical `RecoveryWatchdog.ts` and its current `checkpointCandidate/commitCheckpoint` lifecycle untouched.
- Do not copy PR #1198's overlapping Core/Runtime files wholesale.
- Runtime startup, checkpoint commit boundary, owner projection, recovery receipt, and shutdown ordering remain unintegrated and must be handled in a subsequent focused change.

## Test coverage in this change
The isolated test covers v2 create/validate round trip, v1 compatibility, manifest tampering, owner-hash tampering, unknown fields, hostile Proxy rejection, and invalid input rejection. The focused GitHub Actions workflow runs this test under Node 22.

## Status
- Module transferred: yes.
- Focused test added: yes.
- Focused CI workflow added: yes.
- Runtime wiring: not yet.
- Canonical merge: not yet; this is a reviewable branch/PR change.
