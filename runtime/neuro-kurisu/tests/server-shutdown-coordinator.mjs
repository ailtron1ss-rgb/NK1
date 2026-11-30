import assert from "node:assert/strict";
import { finalizeRuntimeShutdown } from "../src/server/shutdown-coordinator.mjs";

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

{
  const stopGate = deferred();
  const order = [];
  let lockReleased = false;
  const pending = finalizeRuntimeShutdown({
    runtime: {
      core: { endTemporalSession: async () => { order.push("temporal-close"); } },
      flush: async () => { order.push("flush"); },
      stop: async () => { order.push("stop-start"); await stopGate.promise; order.push("stop-finished"); },
    },
    lock: { release: async () => { order.push("lock-release"); lockReleased = true; } },
    runtimeReady: true,
  });

  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(order, ["temporal-close", "flush", "stop-start"]);
  assert.equal(lockReleased, false, "process lock must remain held while stop is pending");

  stopGate.resolve();
  const result = await pending;
  assert.equal(result.ok, true);
  assert.deepEqual(result.failures, []);
  assert.deepEqual(order, ["temporal-close", "flush", "stop-start", "stop-finished", "lock-release"]);
  assert.equal(lockReleased, true);
}

{
  const order = [];
  const temporalError = new Error("temporal-close-failed");
  const flushError = new Error("flush-failed");
  const result = await finalizeRuntimeShutdown({
    runtime: {
      core: { endTemporalSession: async () => { order.push("temporal-close"); throw temporalError; } },
      flush: async () => { order.push("flush"); throw flushError; },
      stop: async () => { order.push("stop"); },
    },
    lock: { release: async () => { order.push("lock-release"); } },
    runtimeReady: true,
  });
  assert.equal(result.ok, false);
  assert.deepEqual(result.failures.map((failure) => failure.stage), ["temporal-session-close", "runtime-flush"]);
  assert.deepEqual(order, ["temporal-close", "flush", "stop", "lock-release"]);
}

{
  const result = await finalizeRuntimeShutdown({
    runtime: {
      core: { endTemporalSession: async () => { throw new Error("must-not-run-before-init"); } },
      flush: async () => {},
      stop: async () => { throw new Error("stop-failed"); },
    },
    lock: { release: async () => {} },
    runtimeReady: false,
  });
  assert.equal(result.ok, false);
  assert.deepEqual(result.failures.map((failure) => failure.stage), ["runtime-stop"]);
}

{
  let released = false;
  const result = await finalizeRuntimeShutdown({
    runtime: {
      core: { endTemporalSession: async () => {} },
      flush: async () => {},
      stop: async () => {},
    },
    lock: { release: async () => { released = true; throw new Error("lock-release-failed"); } },
    runtimeReady: true,
  });
  assert.equal(result.ok, false);
  assert.equal(released, true);
  assert.deepEqual(result.failures.map((failure) => failure.stage), ["process-lock-release"]);
}

console.log("SERVER_SHUTDOWN_COORDINATOR=PASS stop-awaited=true lock-held-through-stop=true failures-surfaced=true cleanup-continues=true");
