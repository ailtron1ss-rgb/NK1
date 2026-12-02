import assert from 'node:assert/strict';
import { OrganismCore } from '../src/organism/core/OrganismCore.ts';

function probe(depth = 0) {
  const core = Object.create(OrganismCore.prototype);
  core.persistence = {
    persistenceDepth: depth,
    persistenceBatchMarked: depth > 0,
    persistenceDirty: false,
  };
  core.persistenceBoundaryWaiters = new Set();
  core.persistenceBoundaryExclusive = false;
  core.persistenceBoundaryExclusiveWaiters = 0;
  return core;
}

const core = probe(1);
const order = [];
let releaseExternal;
const externalOperation = core.withExternalPersistenceBoundary(async () => {
  order.push('external-enter');
  await new Promise(resolve => { releaseExternal = resolve; });
  order.push('external-exit');
  return 'durably-persisted';
});

await Promise.resolve();
assert.deepEqual(order, [], 'external operation must wait for an in-flight batch');

await core.endBatch();
await Promise.resolve();
assert.deepEqual(order, ['external-enter'], 'external operation enters only after batch drain');

const batchOperation = core.beginBatch().then(() => {
  order.push('next-batch-enter');
});
await Promise.resolve();
assert.deepEqual(order, ['external-enter'], 'new cognitive batch must not overtake an active durable operation');

releaseExternal();
assert.equal(await externalOperation, 'durably-persisted');
await batchOperation;
assert.deepEqual(order, ['external-enter', 'external-exit', 'next-batch-enter']);
assert.equal(core.persistence.persistenceDepth, 1, 'batch ownership is acquired after durable operation');

await core.endBatch();
assert.equal(core.persistence.persistenceDepth, 0);

const fairness = probe(0);
let releaseFirst;
const first = fairness.withExternalPersistenceBoundary(async () => {
  await new Promise(resolve => { releaseFirst = resolve; });
  return 'first';
});
const second = fairness.withExternalPersistenceBoundary(async () => 'second');
const blockedBatch = fairness.beginBatch();
await Promise.resolve();
assert.equal(fairness.persistence.persistenceDepth, 0, 'batch waits behind queued external operations');
releaseFirst();
assert.equal(await first, 'first');
assert.equal(await second, 'second');
await blockedBatch;
assert.equal(fairness.persistence.persistenceDepth, 1);
await fairness.endBatch();

console.log('PERSISTENCE_BATCH_BOUNDARY=PASS drain=true exclusive=true fairness=true');
