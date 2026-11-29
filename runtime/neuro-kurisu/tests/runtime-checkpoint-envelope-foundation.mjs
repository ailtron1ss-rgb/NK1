import assert from 'node:assert/strict';
import { OrganismRuntime } from '../src/organism/core/OrganismRuntime.ts';
import { OrganismCore } from '../src/organism/core/OrganismCore.ts';
import {
  createRuntimeCheckpointEnvelope,
  validateRuntimeCheckpointEnvelope,
} from '../src/organism/system/RuntimeCheckpointEnvelope.ts';

const snapshots = {
  world: { schemaVersion: 1, snapshot: { tick: 17 }, transitions: [] },
  openLoop: { version: 1, records: [], sequence: 0 },
  cognitiveSpine: { version: 1, mode: 'balanced' },
  riskAwareRecovery: { version: 1, tick: 17, decisions: 0 },
  cognitiveHealth: null,
  journalOffset: {
    version: 1,
    retainedSegments: 0,
    retainedBytes: 0,
    activeSegmentId: null,
    activeSegmentBytes: 0,
    activeSegmentRecords: 0,
    activeSegmentTailSha256: null,
    fileSynced: true,
    directorySynced: false,
  },
};

const input = {
  generation: 1,
  checkpointId: 'foundation-checkpoint-0001',
  coreTick: 17,
  createdAt: 1795898400000,
  snapshots,
};

const coreProbe = Object.create(OrganismCore.prototype);
coreProbe.persisted = { system: {} };
const runtimeProbe = Object.create(OrganismRuntime.prototype);
runtimeProbe.core = coreProbe;
assert.equal(runtimeProbe.runtimeCheckpointDiagnostics().restoreStatus, 'legacy-no-envelope');

coreProbe.persisted = { system: { runtimeCheckpointEnvelope: null } };
assert.deepEqual(runtimeProbe.runtimeCheckpointDiagnostics(), {
  restoreStatus: 'invalid',
  generation: null,
  reason: 'envelope-shape-invalid',
});

coreProbe.persisted = { system: { runtimeCheckpointEnvelope: createRuntimeCheckpointEnvelope(input) } };
const validDiagnostics = runtimeProbe.runtimeCheckpointDiagnostics();
assert.equal(validDiagnostics.restoreStatus, 'validated');
assert.equal(validDiagnostics.generation, 1);
assert.equal(validDiagnostics.checkpointId, 'foundation-checkpoint-0001');
assert.equal(validDiagnostics.manifestHash, createRuntimeCheckpointEnvelope(input).manifestHash);
assert.equal(validDiagnostics.ownerCount, 5);
assert.equal(validDiagnostics.reason, null);

const envelope = createRuntimeCheckpointEnvelope(input);
assert.equal(envelope.version, 2);
assert.equal(envelope.worldTick, 17);
assert.match(envelope.manifestHash, /^[a-f0-9]{64}$/);

const accepted = validateRuntimeCheckpointEnvelope(envelope);
assert.equal(accepted.ok, true);
assert.deepEqual(accepted.snapshots, snapshots);

const changedManifest = structuredClone(envelope);
changedManifest.createdAt += 1;
assert.deepEqual(validateRuntimeCheckpointEnvelope(changedManifest), {
  ok: false,
  reason: 'envelope-manifest-hash-mismatch',
});

const changedOwner = structuredClone(envelope);
changedOwner.ownerHashes.world = '0'.repeat(64);
assert.equal(validateRuntimeCheckpointEnvelope(changedOwner).ok, false);

const unexpectedField = { ...envelope, injected: true };
assert.equal(validateRuntimeCheckpointEnvelope(unexpectedField).reason, 'envelope-keys-invalid');

const legacy = structuredClone(envelope);
legacy.version = 1;
delete legacy.journalOffset;
delete legacy.manifestHash;
const acceptedLegacy = validateRuntimeCheckpointEnvelope(legacy);
assert.equal(acceptedLegacy.ok, true);
assert.equal(acceptedLegacy.snapshots.journalOffset.directorySynced, false);

const hostile = new Proxy(envelope, {
  ownKeys() { throw new Error('hostile-ownKeys-trap'); },
});
assert.doesNotThrow(() => validateRuntimeCheckpointEnvelope(hostile));
assert.equal(validateRuntimeCheckpointEnvelope(hostile).ok, false);

assert.throws(
  () => createRuntimeCheckpointEnvelope({ ...input, checkpointId: 'short' }),
  /runtime-checkpoint-envelope-input-invalid/,
);

console.log(JSON.stringify({
  runtimeCheckpointEnvelopeFoundation: 'PASS',
  version2RoundTrip: true,
  legacyVersion1Compatibility: true,
  manifestTamperRejected: true,
  ownerTamperRejected: true,
  unknownFieldRejected: true,
  hostileProxyRejected: true,
}, null, 2));
