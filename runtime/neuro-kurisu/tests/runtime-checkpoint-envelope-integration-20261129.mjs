import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { createRuntimeCheckpointEnvelope } from '../src/organism/system/RuntimeCheckpointEnvelope.ts';
import { OrganismRuntime } from '../src/organism/core/OrganismRuntime.ts';
import { CognitiveImmuneSystem } from '../src/organism/cognition/CognitiveImmuneSystem.ts';
import { migratePersistedOrganism } from '../src/organism/persistence/StateMigrations.ts';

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
    const migrated = migratePersistedOrganism(persisted);
    assert.deepEqual(migrated.system.runtimeCheckpointEnvelope, envelope,
      'StateMigrations must preserve a validated canonical v2 envelope');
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
    await first.stop();
    first = null;

    const canonical = JSON.parse(await readFile(stateFile, 'utf8'));
    const saved = canonical.system?.runtimeCheckpointEnvelope;
    assert.ok(saved, 'the owner state must be saved before restart');
    const decoded = JSON.parse(inflateRawSync(Buffer.from(saved.owners.openLoop.payloadBase64, 'base64')).toString('utf8'));
    assert.ok(decoded.records.some(record => record.title === 'Envelope restore acceptance record'));

    // The old mirror is intentionally stale. A present valid envelope must win.
    await writeFile(sidecarFile, JSON.stringify({ version: 1, sequence: 0, records: [] }), 'utf8');
    second = new OrganismRuntime({ stateFile, autoRun: false, enableLanguage: false, intervalMs: 5_000 });
    await second.init();
    const restored = await second.openLoopSnapshot();
    assert.ok(restored.records.some(record => record.title === 'Envelope restore acceptance record'),
      'startup must restore OpenLoop from the envelope, not the stale sidecar');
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


test('hash-valid checkpoints are rejected when owner restore silently normalizes or drops data', async () => {
  const seedDirectory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-readback-seed-'));
  const seedStateFile = path.join(seedDirectory, 'organism.json');
  const seedRuntime = new OrganismRuntime({
    stateFile: seedStateFile,
    autoRun: false,
    enableLanguage: false,
    intervalMs: 5_000,
  });
  let baseline;
  try {
    await seedRuntime.init();
    await seedRuntime.flush();
    baseline = JSON.parse(await readFile(seedStateFile, 'utf8'));
  } finally {
    await seedRuntime.stop().catch(() => {});
    await rm(seedDirectory, { recursive: true, force: true });
  }

  const ownerCases = [
    ['world', snapshots => {
      snapshots.world.snapshot.energy = snapshots.world.snapshot.energy === 0.125 ? 0.875 : 0.125;
      snapshots.world.transitions = [{}];
    }],
    ['openLoop', snapshots => {
      snapshots.openLoop.sequence += 1;
      snapshots.openLoop.records = [{}];
    }],
    ['cognitiveSpine', snapshots => {
      snapshots.cognitiveSpine.runs.research += 7;
      snapshots.cognitiveSpine.runs.shadow = 'not-a-counter';
    }],
    ['riskAwareRecovery', snapshots => {
      snapshots.riskAwareRecovery.decisions += 1;
      snapshots.riskAwareRecovery.meanRisk01 = 'not-a-metric';
    }],
  ];

  for (const [owner, corrupt] of ownerCases) {
    const directory = await mkdtemp(path.join(os.tmpdir(), `nk1-runtime-checkpoint-readback-${owner}-`));
    const stateFile = path.join(directory, 'organism.json');
    let runtime;
    try {
      const persisted = structuredClone(baseline);
      const saved = persisted.system?.runtimeCheckpointEnvelope;
      assert.ok(saved, 'seed runtime must produce a canonical checkpoint envelope');
      const decode = name => JSON.parse(
        inflateRawSync(Buffer.from(saved.owners[name].payloadBase64, 'base64')).toString('utf8'),
      );
      const snapshots = {
        world: decode('world'),
        openLoop: decode('openLoop'),
        cognitiveSpine: decode('cognitiveSpine'),
        riskAwareRecovery: decode('riskAwareRecovery'),
        cognitiveHealth: decode('cognitiveHealth'),
        journalOffset: structuredClone(saved.journalOffset),
      };
      corrupt(snapshots);

      // Re-encode through the production factory so hashes and the manifest are
      // valid. Only the owner-specific semantic shape is intentionally malformed.
      persisted.system.runtimeCheckpointEnvelope = createRuntimeCheckpointEnvelope({
        generation: saved.generation + 1,
        checkpointId: `pass11-${owner}-${Date.now()}-restore-readback`,
        coreTick: saved.coreTick,
        createdAt: Date.now(),
        snapshots,
      });
      await writeFile(stateFile, JSON.stringify(persisted), 'utf8');

      runtime = new OrganismRuntime({
        stateFile,
        autoRun: false,
        enableLanguage: false,
        intervalMs: 5_000,
      });
      await assert.rejects(
        runtime.init(),
        new RegExp(`runtime-checkpoint-owner-restore-readback-mismatch:${owner}`),
      );
    } finally {
      if (runtime) await runtime.stop().catch(() => {});
      await rm(directory, { recursive: true, force: true });
    }
  }
});


test('production checkpoints reject a journal cursor without a file fsync receipt', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-journal-fsync-'));
  const stateFile = path.join(directory, 'organism.json');
  const journal = {
    async write() {},
    async flush() {},
    async cursor() {
      return {
        version: 1,
        retainedSegments: 0,
        retainedBytes: 0,
        activeSegmentId: null,
        activeSegmentBytes: 0,
        activeSegmentRecords: 0,
        activeSegmentTailSha256: null,
        fileSynced: false,
        directorySynced: false,
      };
    },
  };
  const runtime = new OrganismRuntime({
    stateFile,
    journal,
    autoRun: false,
    enableLanguage: false,
    intervalMs: 5_000,
  });
  const previousNodeEnv = process.env.NODE_ENV;
  try {
    await runtime.init();
    process.env.NODE_ENV = 'production';
    await assert.rejects(
      runtime.flush(),
      /runtime-checkpoint-operational-journal-not-fsynced/,
    );
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    await runtime.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});

test('production checkpoints reject a journal cursor without a directory fsync receipt', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-journal-directory-fsync-'));
  const stateFile = path.join(directory, 'organism.json');
  const journal = {
    async write() {},
    async flush() {},
    async cursor() {
      return {
        version: 1,
        retainedSegments: 0,
        retainedBytes: 0,
        activeSegmentId: null,
        activeSegmentBytes: 0,
        activeSegmentRecords: 0,
        activeSegmentTailSha256: null,
        fileSynced: true,
        directorySynced: false,
      };
    },
  };
  const runtime = new OrganismRuntime({
    stateFile,
    journal,
    autoRun: false,
    enableLanguage: false,
    intervalMs: 5_000,
  });
  const previousNodeEnv = process.env.NODE_ENV;
  try {
    await runtime.init();
    process.env.NODE_ENV = 'production';
    await assert.rejects(
      runtime.flush(),
      /runtime-checkpoint-operational-journal-directory-not-fsynced/,
    );
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    await runtime.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});


test('a checkpoint cannot encode owner state from a later generation than its Core tick', async () => {
  const seedDirectory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-generation-seed-'));
  const seedStateFile = path.join(seedDirectory, 'organism.json');
  const seedRuntime = new OrganismRuntime({
    stateFile: seedStateFile,
    autoRun: false,
    enableLanguage: false,
    intervalMs: 5_000,
    cognitiveHealthSystem: new CognitiveImmuneSystem(),
  });
  let baseline;
  try {
    await seedRuntime.init();
    await seedRuntime.step('generation-consistency-seed', { deliberate: false, spontaneous: true });
    await seedRuntime.flush();
    baseline = JSON.parse(await readFile(seedStateFile, 'utf8'));
  } finally {
    await seedRuntime.stop().catch(() => {});
    await rm(seedDirectory, { recursive: true, force: true });
  }

  const saved = baseline.system?.runtimeCheckpointEnvelope;
  assert.ok(saved, 'seed runtime must produce a canonical checkpoint envelope');
  assert.ok(saved.coreTick >= 1);
  const decode = name => JSON.parse(
    inflateRawSync(Buffer.from(saved.owners[name].payloadBase64, 'base64')).toString('utf8'),
  );
  const ownerSnapshots = () => ({
    world: decode('world'),
    openLoop: decode('openLoop'),
    cognitiveSpine: decode('cognitiveSpine'),
    riskAwareRecovery: decode('riskAwareRecovery'),
    cognitiveHealth: decode('cognitiveHealth'),
    journalOffset: structuredClone(saved.journalOffset),
  });
  const build = snapshots => createRuntimeCheckpointEnvelope({
    generation: saved.generation + 1,
    checkpointId: `pass13-generation-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    coreTick: saved.coreTick,
    createdAt: Date.now(),
    snapshots,
  });

  // Control: the unchanged, same-generation owner set must still encode.
  build(ownerSnapshots());

  const futureCases = [
    ['world', snapshots => { snapshots.world.snapshot.tick = saved.coreTick + 1; }],
    ['cognitiveSpine', snapshots => { snapshots.cognitiveSpine.lastTick = saved.coreTick + 1; }],
    ['riskAwareRecovery', snapshots => { snapshots.riskAwareRecovery.tick = saved.coreTick + 1; }],
    ['cognitiveHealth', snapshots => { snapshots.cognitiveHealth.health.lastTick = saved.coreTick + 1; }],
  ];
  for (const [owner, skew] of futureCases) {
    const snapshots = ownerSnapshots();
    skew(snapshots);
    assert.throws(
      () => build(snapshots),
      new RegExp(`${owner}:owner-tick-ahead-of-core`),
      `${owner} state produced after the Core tick must not be encoded as one generation`,
    );
  }
});

test('restore rejects a hash-valid envelope from a later Core generation than the canonical state', async () => {
  const seedDirectory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-generation-restore-seed-'));
  const seedStateFile = path.join(seedDirectory, 'organism.json');
  const seedRuntime = new OrganismRuntime({
    stateFile: seedStateFile,
    autoRun: false,
    enableLanguage: false,
    intervalMs: 5_000,
  });
  let baseline;
  try {
    await seedRuntime.init();
    await seedRuntime.step('generation-restore-seed', { deliberate: false, spontaneous: true });
    await seedRuntime.flush();
    baseline = JSON.parse(await readFile(seedStateFile, 'utf8'));
  } finally {
    await seedRuntime.stop().catch(() => {});
    await rm(seedDirectory, { recursive: true, force: true });
  }

  const directory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-generation-restore-'));
  const stateFile = path.join(directory, 'organism.json');
  let runtime;
  try {
    const persisted = structuredClone(baseline);
    const saved = persisted.system?.runtimeCheckpointEnvelope;
    assert.ok(saved, 'seed runtime must produce a canonical checkpoint envelope');
    const decode = name => JSON.parse(
      inflateRawSync(Buffer.from(saved.owners[name].payloadBase64, 'base64')).toString('utf8'),
    );
    // Internally consistent (no owner tick is ahead of coreTick) but bound to a Core
    // generation the canonical state never reached.
    persisted.system.runtimeCheckpointEnvelope = createRuntimeCheckpointEnvelope({
      generation: saved.generation + 1,
      checkpointId: `pass13-future-core-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      coreTick: saved.coreTick + 1_000,
      createdAt: Date.now(),
      snapshots: {
        world: decode('world'),
        openLoop: decode('openLoop'),
        cognitiveSpine: decode('cognitiveSpine'),
        riskAwareRecovery: decode('riskAwareRecovery'),
        cognitiveHealth: decode('cognitiveHealth'),
        journalOffset: structuredClone(saved.journalOffset),
      },
    });
    await writeFile(stateFile, JSON.stringify(persisted), 'utf8');

    runtime = new OrganismRuntime({
      stateFile,
      autoRun: false,
      enableLanguage: false,
      intervalMs: 5_000,
    });
    await assert.rejects(
      runtime.init(),
      /runtime-checkpoint-envelope-restore-rejected:envelope-core-tick-ahead-of-canonical-state/,
    );
  } finally {
    if (runtime) await runtime.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});

test('Runtime batches wait until an in-flight canonical checkpoint captures its owner envelope', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-batch-boundary-'));
  const stateFile = path.join(directory, 'organism.json');
  let markCursorEntered;
  const cursorEntered = new Promise(resolve => { markCursorEntered = resolve; });
  let releaseCursor;
  const cursorBarrier = new Promise(resolve => { releaseCursor = resolve; });
  let cursorCalls = 0;
  const journal = {
    async write() {},
    async flush() {},
    async cursor() {
      cursorCalls += 1;
      if (cursorCalls === 2) {
        markCursorEntered();
        await cursorBarrier;
      }
      return {
        version: 1,
        retainedSegments: 0,
        retainedBytes: 0,
        activeSegmentId: null,
        activeSegmentBytes: 0,
        activeSegmentRecords: 0,
        activeSegmentTailSha256: null,
        fileSynced: true,
        directorySynced: true,
      };
    },
  };
  const runtime = new OrganismRuntime({
    stateFile,
    journal,
    autoRun: false,
    enableLanguage: false,
    intervalMs: 5_000,
  });
  let checkpoint;
  let batch;
  try {
    await runtime.init();
    checkpoint = runtime.core.flush();
    await cursorEntered;

    let batchStarted = false;
    batch = runtime.core.beginBatch().then(() => { batchStarted = true; });
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(batchStarted, false,
      'a new Runtime mutation batch must not enter while the canonical checkpoint is awaiting owner snapshots');

    releaseCursor();
    await checkpoint;
    await batch;
    assert.equal(batchStarted, true);
    await runtime.core.endBatch();
  } finally {
    releaseCursor();
    await checkpoint?.catch(() => {});
    await batch?.catch(() => {});
    await runtime.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});

test('accepted CognitiveHealth observations commit to the canonical Runtime envelope before sidecar mirroring', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-cognitive-health-'));
  const stateFile = path.join(directory, 'organism.json');
  const cognitiveHealthSystem = new CognitiveImmuneSystem();
  let sidecarSnapshot = null;
  const cognitiveHealthStore = {
    async load() { return null; },
    async save(value) { sidecarSnapshot = structuredClone(value); },
  };
  const runtime = new OrganismRuntime({
    stateFile,
    autoRun: false,
    enableLanguage: false,
    intervalMs: 5_000,
    cognitiveHealthSystem,
    cognitiveHealthStore,
  });
  try {
    await runtime.init();
    await runtime.step('cognitive-health-persist-seed', { deliberate: false, spontaneous: true });
    const coreTick = runtime.core.snapshot().state.tick;
    const previousGeneration = runtime.runtimeCheckpointDiagnostics().generation;
    const inspected = await runtime.inspectCognitiveHealth({ tick: coreTick });
    assert.equal(inspected.observationAccepted, true);

    const persisted = JSON.parse(await readFile(stateFile, 'utf8'));
    const envelope = persisted.system?.runtimeCheckpointEnvelope;
    assert.ok(envelope, 'canonical Core storage must contain the Runtime checkpoint envelope');
    assert.ok(envelope.generation > previousGeneration,
      'accepted CognitiveHealth state must advance the canonical checkpoint generation');
    const cognitiveHealth = JSON.parse(
      inflateRawSync(Buffer.from(envelope.owners.cognitiveHealth.payloadBase64, 'base64')).toString('utf8'),
    );
    assert.deepEqual(cognitiveHealth, cognitiveHealthSystem.snapshot(),
      'the canonical envelope must contain the accepted CognitiveHealth owner snapshot');
    assert.deepEqual(sidecarSnapshot, cognitiveHealth,
      'the legacy CognitiveHealth sidecar must mirror the already-committed canonical owner');
  } finally {
    await runtime.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});

test('failed canonical CognitiveHealth commit rolls back the owner and does not advance its sidecar', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'nk1-runtime-checkpoint-cognitive-health-rollback-'));
  const stateFile = path.join(directory, 'organism.json');
  const cognitiveHealthSystem = new CognitiveImmuneSystem();
  let persisted = null;
  let rejectWrites = false;
  const stateStore = {
    async load() { return persisted === null ? null : structuredClone(persisted); },
    async save(value) {
      if (rejectWrites) throw new Error('injected-cognitive-health-core-save-failure');
      persisted = structuredClone(value);
    },
  };
  let sidecarWrites = 0;
  let sidecarSnapshot = null;
  const cognitiveHealthStore = {
    async load() { return null; },
    async save(value) {
      sidecarWrites += 1;
      sidecarSnapshot = structuredClone(value);
    },
  };
  const runtime = new OrganismRuntime({
    stateFile,
    stateStore,
    autoRun: false,
    enableLanguage: false,
    intervalMs: 5_000,
    cognitiveHealthSystem,
    cognitiveHealthStore,
  });
  try {
    await runtime.init();
    await runtime.step('cognitive-health-rollback-seed', { deliberate: false, spontaneous: true });
    const coreTick = runtime.core.snapshot().state.tick;
    const previousOwner = cognitiveHealthSystem.snapshot();
    const previousEnvelope = structuredClone(persisted.system.runtimeCheckpointEnvelope);
    const previousSidecarWrites = sidecarWrites;
    rejectWrites = true;

    await assert.rejects(
      runtime.inspectCognitiveHealth({ tick: coreTick }),
      /injected-cognitive-health-core-save-failure/,
    );

    assert.deepEqual(cognitiveHealthSystem.snapshot(), previousOwner,
      'a rejected canonical Core commit must restore the prior in-memory health owner');
    assert.deepEqual(persisted.system.runtimeCheckpointEnvelope, previousEnvelope,
      'a rejected canonical Core commit must retain the previous durable owner envelope');
    assert.equal(sidecarWrites, previousSidecarWrites,
      'the legacy sidecar must not advance before the canonical owner commit');
    assert.equal(sidecarSnapshot, null);
  } finally {
    rejectWrites = false;
    await runtime.stop().catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
});

