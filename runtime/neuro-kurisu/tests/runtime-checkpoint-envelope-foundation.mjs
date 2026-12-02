import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
  proceduralSkills: {
    version: 8, skills: [], compoundSkills: [], promotions: 0, demotions: 0,
    compoundPromotions: 0, promotionPaused: false, promotionPauseReason: '',
  },
  synapticMatrix: {
    version: 1, adapters: [], decisions: [],
    metrics: { routeDecisions: 0, adapterSelections: 0, baseFallbacks: 0, canonicalRegistryFallbacks: 0, adapterFailures: 0 },
  },
  retryBackoff: { schemaVersion: 1, entries: [] },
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
coreProbe.persisted = { state: { tick: 17 }, system: {} };
const runtimeProbe = Object.create(OrganismRuntime.prototype);
runtimeProbe.core = coreProbe;
assert.equal(runtimeProbe.runtimeCheckpointDiagnostics().restoreStatus, 'legacy-no-envelope');

coreProbe.persisted = { state: { tick: 17 }, system: { runtimeCheckpointEnvelope: null } };
assert.deepEqual(runtimeProbe.runtimeCheckpointDiagnostics(), {
  restoreStatus: 'invalid',
  generation: null,
  reason: 'envelope-shape-invalid',
});

coreProbe.persisted = { state: { tick: 17 }, system: { runtimeCheckpointEnvelope: createRuntimeCheckpointEnvelope(input) } };
const validDiagnostics = runtimeProbe.runtimeCheckpointDiagnostics();
assert.equal(validDiagnostics.restoreStatus, 'validated');
assert.equal(validDiagnostics.generation, 1);
assert.equal(validDiagnostics.checkpointId, 'foundation-checkpoint-0001');
assert.equal(validDiagnostics.manifestHash, createRuntimeCheckpointEnvelope(input).manifestHash);
assert.equal(validDiagnostics.ownerCount, 8);
assert.equal(validDiagnostics.reason, null);

const envelope = createRuntimeCheckpointEnvelope(input);
assert.equal(envelope.version, 3);
assert.equal(envelope.worldTick, 17);
assert.match(envelope.manifestHash, /^[a-f0-9]{64}$/);

const accepted = validateRuntimeCheckpointEnvelope(envelope);
assert.equal(accepted.ok, true);
assert.deepEqual(accepted.snapshots, snapshots);

// Construct a v2 envelope using the original five-owner set. Keep its manifest
// digest byte-compatible while v3 becomes the new writer.
const legacyOwnerNames = ['world', 'openLoop', 'cognitiveSpine', 'riskAwareRecovery', 'cognitiveHealth'];
const version2 = structuredClone(envelope);
version2.version = 2;
version2.owners = Object.fromEntries(legacyOwnerNames.map(name => [name, envelope.owners[name]]));
version2.ownerHashes = Object.fromEntries(legacyOwnerNames.map(name => [name, envelope.ownerHashes[name]]));
version2.payloadBytes = legacyOwnerNames.reduce((sum, name) => sum + version2.owners[name].rawBytes, 0);
version2.compressedBytes = legacyOwnerNames.reduce((sum, name) => sum + version2.owners[name].compressedBytes, 0);
const version2Material = {
  schema: 'nk1-runtime-checkpoint-manifest-v2',
  version: 2,
  generation: version2.generation,
  checkpointId: version2.checkpointId,
  coreTick: version2.coreTick,
  worldTick: version2.worldTick,
  createdAt: version2.createdAt,
  journalOffset: version2.journalOffset,
  owners: legacyOwnerNames.map(name => ({
    name, encoding: version2.owners[name].encoding, rawBytes: version2.owners[name].rawBytes,
    compressedBytes: version2.owners[name].compressedBytes, sha256: version2.ownerHashes[name],
  })),
  payloadBytes: version2.payloadBytes,
  compressedBytes: version2.compressedBytes,
};
version2.manifestHash = createHash('sha256').update(JSON.stringify(version2Material)).digest('hex');
const acceptedV2 = validateRuntimeCheckpointEnvelope(version2);
assert.equal(acceptedV2.ok, true);
assert.deepEqual(acceptedV2.snapshots.world, snapshots.world);
assert.equal(acceptedV2.envelope.version, 2);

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

const legacy = structuredClone(version2);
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
  version3RoundTrip: true,
  version2BackwardCompatibility: true,
  legacyVersion1Compatibility: true,
  manifestTamperRejected: true,
  ownerTamperRejected: true,
  unknownFieldRejected: true,
  hostileProxyRejected: true,
}, null, 2));
