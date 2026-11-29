import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { OrganismRuntime } from '../src/organism/core/OrganismRuntime.ts';

test('forced Runtime flush writes one validated v2 envelope into the canonical Core state', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-envelope-'));
  const stateFile = path.join(directory, 'organism.json');
  const runtime = new OrganismRuntime({
    stateFile,
    autoRun: false,
    enableLanguage: false,
    intervalMs: 5_000,
  });
  try {
    await runtime.init();
    await runtime.flush();

    const persisted = JSON.parse(await readFile(stateFile, 'utf8'));
    const envelope = persisted.system?.runtimeCheckpointEnvelope;
    assert.ok(envelope, 'canonical Core JSON must contain the Runtime envelope after a forced flush');
    assert.equal(envelope.version, 2);
    assert.equal(envelope.coreTick, persisted.state.tick);
    assert.ok(Number.isSafeInteger(envelope.generation) && envelope.generation >= 1);
    assert.match(envelope.manifestHash, /^[a-f0-9]{64}$/);
    assert.deepEqual(Object.keys(envelope.ownerHashes).sort(), [
      'cognitiveHealth', 'cognitiveSpine', 'openLoop', 'riskAwareRecovery', 'world',
    ]);
    assert.equal(envelope.journalOffset.version, 1);
    assert.equal(envelope.journalOffset.fileSynced, true, 'default OperationalJournal cursor must include a file fsync receipt');

    const world = JSON.parse(inflateRawSync(Buffer.from(envelope.owners.world.payloadBase64, 'base64')).toString('utf8'));
    assert.equal(envelope.worldTick, world.snapshot.tick);
    assert.equal(runtime.runtimeCheckpointDiagnostics().restoreStatus, 'validated');
    assert.equal(runtime.runtimeCheckpointDiagnostics().generation, envelope.generation);
  } finally {
    await runtime.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});
