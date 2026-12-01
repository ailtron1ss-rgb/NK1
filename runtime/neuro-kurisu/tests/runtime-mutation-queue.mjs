import assert from 'node:assert/strict';
import test from 'node:test';
import { RuntimeMutationQueue } from '../src/organism/system/RuntimeMutationQueue.ts';

test('runtime mutation queue is FIFO and reentrant for awaited mutations in the active transaction', async () => {
  const queue = new RuntimeMutationQueue();
  const order = [];
  let releaseFirst;
  const firstGate = new Promise(resolve => { releaseFirst = resolve; });

  const first = queue.run(async () => {
    order.push('first:start');
    const nested = await queue.run(async () => {
      order.push('nested:start');
      await Promise.resolve();
      order.push('nested:end');
      return 7;
    });
    assert.equal(nested, 7);
    order.push('first:waiting');
    await firstGate;
    order.push('first:end');
  });

  await new Promise(resolve => setImmediate(resolve));
  const second = queue.run(async () => {
    order.push('second');
    return 11;
  });

  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(order, ['first:start', 'nested:start', 'nested:end', 'first:waiting']);

  releaseFirst();
  await Promise.all([first, second]);
  assert.deepEqual(order, ['first:start', 'nested:start', 'nested:end', 'first:waiting', 'first:end', 'second']);
});

test('a failed mutation does not poison the queue or allow a later mutation to overlap', async () => {
  const queue = new RuntimeMutationQueue();
  const expected = new Error('mutation-failure-fixture');
  await assert.rejects(queue.run(async () => { throw expected; }), error => error === expected);

  const observed = [];
  const result = await queue.run(async () => {
    observed.push('next-mutation');
    return 19;
  });

  assert.equal(result, 19);
  assert.deepEqual(observed, ['next-mutation']);
});

test('async work inherited from a completed transaction cannot bypass the queue later', async () => {
  const queue = new RuntimeMutationQueue();
  const order = [];
  let lateWork;

  await queue.run(async () => {
    order.push('transaction');
    lateWork = new Promise(resolve => {
      setTimeout(() => resolve(queue.run(async () => { order.push('late-task'); })), 0);
    });
  });
  await lateWork;

  assert.deepEqual(order, ['transaction', 'late-task']);
});
