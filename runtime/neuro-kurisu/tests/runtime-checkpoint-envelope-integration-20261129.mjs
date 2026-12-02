import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { OrganismRuntime } from '../src/organism/core/OrganismRuntime.ts';
import { migratePersistedOrganism } from '../src/organism/persistence/StateMigrations.ts';

test('P23 retry/backoff changes commit through the canonical Runtime checkpoint', async () => {
  const initial = { schemaVersion: 1, entries: [] };
  const changed = {
    schemaVersion: 1,
    entries: [{
      skillId: 'checkpoint-skill',
      evidenceDigest: 'a'.repeat(64),
      attempts: 1,
      retryAfter: 123456789,
      category: 'revision-generation-or-evaluation-failed',
    }],
  };
  const makeProbe = (revise) => {
    const runtime = Object.create(OrganismRuntime.prototype);
    runtime.queue = Promise.resolve();
    runtime.initialized = true;
    runtime.journal = { write: async () => undefined };
    let snapshot = structuredClone(initial);
    runtime.compoundRepairRevisionCoordinator = {
      retryBackoffSnapshot: () => structuredClone(snapshot),
      reviseFromObservedRepairs: async (skillId) => revise(skillId, value => { snapshot = structuredClone(value); }),
    };
    let flushes = 0;
    runtime.core = { flush: async () => { flushes += 1; } };
    return { runtime, flushCount: () => flushes };
  };

  const success = makeProbe((_skillId, setSnapshot) => {
    setSnapshot(changed);
    return { status: 'candidate-staged', skillId: 'checkpoint-skill', candidateId: 'candidate-1', repairEvidenceCount: 1 };
  });
  const result = await success.runtime.reviseCompoundSkillsFromObservedRepairs('checkpoint-skill');
  assert.equal(result.status, 'candidate-staged');
  assert.equal(success.flushCount(), 1, 'successful backoff cleanup must advance the canonical checkpoint');

  const failure = makeProbe((_skillId, setSnapshot) => {
    setSnapshot(changed);
    throw new Error('injected-p23-revision-failure');
  });
  await assert.rejects(
    failure.runtime.reviseCompoundSkillsFromObservedRepairs('checkpoint-skill'),
    /injected-p23-revision-failure/,
  );
  assert.equal(failure.flushCount(), 1, 'failure backoff must be committed before the original error is returned');
});

test('forced Runtime flush writes one validated v3 envelope into the canonical Core state', async () => {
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
    assert.equal(envelope.version, 3);
    assert.equal(envelope.coreTick, persisted.state.tick);
    assert.ok(Number.isSafeInteger(envelope.generation) && envelope.generation >= 1);
    assert.match(envelope.manifestHash, /^[a-f0-9]{64}$/);
    assert.deepEqual(Object.keys(envelope.ownerHashes).sort(), [
      'cognitiveHealth', 'cognitiveSpine', 'openLoop', 'proceduralSkills', 'retryBackoff',
      'riskAwareRecovery', 'synapticMatrix', 'world',
    ]);
    const skillsOwner = JSON.parse(inflateRawSync(Buffer.from(envelope.owners.proceduralSkills.payloadBase64, 'base64')).toString('utf8'));
    const synapticOwner = JSON.parse(inflateRawSync(Buffer.from(envelope.owners.synapticMatrix.payloadBase64, 'base64')).toString('utf8'));
    const retryOwner = JSON.parse(inflateRawSync(Buffer.from(envelope.owners.retryBackoff.payloadBase64, 'base64')).toString('utf8'));
    assert.equal(skillsOwner.version, 8);
    assert.equal(synapticOwner.version, 1);
    assert.equal(retryOwner, null, 'unconfigured retry owner is explicit null');
    assert.equal(envelope.journalOffset.version, 1);
    assert.equal(envelope.journalOffset.fileSynced, true, 'default OperationalJournal cursor must include a file fsync receipt');

    const world = JSON.parse(inflateRawSync(Buffer.from(envelope.owners.world.payloadBase64, 'base64')).toString('utf8'));
    assert.equal(envelope.worldTick, world.snapshot.tick);
    assert.equal(runtime.runtimeCheckpointDiagnostics().restoreStatus, 'validated');
    assert.equal(runtime.runtimeCheckpointDiagnostics().generation, envelope.generation);
    assert.equal(runtime.runtimeCheckpointDiagnostics().manifestHash, envelope.manifestHash);
    const migrated = migratePersistedOrganism(persisted);
    assert.deepEqual(migrated.system.runtimeCheckpointEnvelope, envelope,
      'StateMigrations must preserve a validated canonical v3 envelope');
  } finally {
    await runtime.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});

test('a validated envelope is authoritative over an older OpenLoop sidecar after restart', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-restore-'));
  const stateFile = path.join(directory, 'organism.json');
  const sidecarFile = `${stateFile}.open-loops.json`;
  let first;
  let second;
  try {
    first = new OrganismRuntime({ stateFile, autoRun: false, enableLanguage: false, intervalMs: 5_000 });
    await first.init();
    await first.registerOpenLoop({
      title: 'Envelope restore acceptance record',
      kind: 'task',
      owner: 'user',
      accepted: true,
      source: 'runtime-checkpoint-integration-test',
      priority: 0.9,
    });
    first.proceduralSkillLibrary.observeOutcome('checkpoint-test-action', 'checkpoint-test-context', 1, 0.1, undefined,
      { verified: true, independent: true });
    first.synapticMatrix.select({
      task: 'language', confidence01: 0.8, uncertainty01: 0.1, resourceRisk01: 0.1,
      baseModelId: 'checkpoint-test-base', baseModelRevisionSha256: 'a'.repeat(64),
      contextTokens: 64, executorAvailable: false,
    });
    await first.flush();
    await first.stop();
    first = null;

    const canonical = JSON.parse(await readFile(stateFile, 'utf8'));
    const saved = canonical.system?.runtimeCheckpointEnvelope;
    assert.ok(saved, 'the owner state must be saved before restart');
    const decoded = JSON.parse(inflateRawSync(Buffer.from(saved.owners.openLoop.payloadBase64, 'base64')).toString('utf8'));
    assert.ok(decoded.records.some(record => record.title === 'Envelope restore acceptance record'));

    // The old mirror is intentionally stale. A present valid envelope must win.
    await writeFile(sidecarFile, JSON.stringify({ version: 1, sequence: 0, records: [] }), 'utf8');
    await writeFile(`${stateFile}.procedural-skills.json`, JSON.stringify({version:8,skills:[],compoundSkills:[],promotions:0,demotions:0,compoundPromotions:0,promotionPaused:false,promotionPauseReason:''}), 'utf8');
    await writeFile(`${stateFile}.synaptic-matrix.json`, JSON.stringify({version:1,adapters:[],decisions:[],metrics:{routeDecisions:0,adapterSelections:0,baseFallbacks:0,canonicalRegistryFallbacks:0,adapterFailures:0}}), 'utf8');
    second = new OrganismRuntime({ stateFile, autoRun: false, enableLanguage: false, intervalMs: 5_000 });
    await second.init();
    const restored = await second.openLoopSnapshot();
    assert.ok(restored.records.some(record => record.title === 'Envelope restore acceptance record'),
      'startup must restore OpenLoop from the envelope, not the stale sidecar');
    const restoredSkill = second.proceduralSkillLibrary.snapshot().skills.find(skill => skill.id === 'checkpoint-test-action|checkpoint-test-context');
    assert.ok(restoredSkill && restoredSkill.uses === 1,
      'startup must restore ProceduralSkillLibrary from canonical envelope, not stale sidecar');
    const restoredSynaptic = second.synapticMatrix.snapshot();
    assert.ok(restoredSynaptic.decisions.some(decision => decision.reason === 'adapter-executor-unavailable'),
      'startup must restore AdaptiveSynapticMatrix from canonical envelope, not stale sidecar');
    const restartedCanonical = JSON.parse(await readFile(stateFile, 'utf8'));
    const restartedEnvelope = restartedCanonical.system?.runtimeCheckpointEnvelope;
    assert.ok(restartedEnvelope);
    assert.ok(restartedEnvelope.generation >= saved.generation,
      'the generation may advance during the first post-restore Core checkpoint');
    assert.equal(second.runtimeCheckpointDiagnostics().generation, restartedEnvelope.generation,
      'Runtime diagnostics must report the generation actually committed to canonical storage');
    const restartedOwner = JSON.parse(inflateRawSync(Buffer.from(restartedEnvelope.owners.openLoop.payloadBase64, 'base64')).toString('utf8'));
    assert.ok(restartedOwner.records.some(record => record.title === 'Envelope restore acceptance record'),
      'the first post-restore Core checkpoint must retain the envelope-restored owner state');
  } finally {
    if (first) await first.stop().catch(() => {});
    if (second) await second.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});

test('a failed canonical Core save rolls back the candidate envelope generation', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-rollback-'));
  const stateFile = path.join(directory, 'organism.json');
  let persisted = null;
  let rejectWrites = false;
  const stateStore = {
    async load() { return persisted === null ? null : structuredClone(persisted); },
    async save(value) {
      if (rejectWrites) throw new Error('injected-canonical-store-failure');
      persisted = structuredClone(value);
    },
  };
  let runtime;
  try {
    runtime = new OrganismRuntime({
      stateFile,
      worldStateFile: path.join(directory, 'world.json'),
      stateStore,
      autoRun: false,
      enableLanguage: false,
      intervalMs: 5_000,
    });
    await runtime.init();
    await runtime.flush();
    const previous = structuredClone(persisted.system.runtimeCheckpointEnvelope);
    assert.ok(previous);
    rejectWrites = true;
    await assert.rejects(runtime.core.flush(), /injected-canonical-store-failure/);
    assert.deepEqual(
      runtime.runtimeCheckpointDiagnostics().generation,
      previous.generation,
      'in-memory diagnostics must report the previous committed generation after failure',
    );
    assert.deepEqual(
      persisted.system.runtimeCheckpointEnvelope,
      previous,
      'the durable canonical store must retain the previous envelope after failed save',
    );
  } finally {
    rejectWrites = false;
    if (runtime) await runtime.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});
