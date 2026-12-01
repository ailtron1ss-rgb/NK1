import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import {
  createShutdownRunner,
  drainHttpServer,
  finalizeRuntimeShutdown,
} from "../src/server/shutdown-coordinator.mjs";

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

const silentLogger = () => {
  const errors = [];
  return { errors, logger: { error: (message) => errors.push(String(message)) } };
};

const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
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

// An in-flight request is allowed to finish inside the grace window.
{
  const arrived = deferred();
  const server = http.createServer((request, response) => {
    arrived.resolve();
    setTimeout(() => response.end("finished"), 60);
  });
  const port = await listen(server);
  const inFlight = fetch(`http://127.0.0.1:${port}/slow`).then((response) => response.text());
  await arrived.promise;
  const drain = await drainHttpServer(server, { graceMs: 2000 });
  assert.deepEqual(drain, { drained: true, forced: false });
  assert.equal(await inFlight, "finished");
  assert.equal(server.listening, false);
}

// A request that never completes must not block shutdown past the grace window.
{
  const arrived = deferred();
  const server = http.createServer(() => { arrived.resolve(); });
  let serverClosed = false;
  server.once("close", () => { serverClosed = true; });
  const port = await listen(server);
  const hung = fetch(`http://127.0.0.1:${port}/hang`, { signal: AbortSignal.timeout(2000) })
    .then(() => "unexpected-response", () => "aborted");
  await arrived.promise;
  const drain = await drainHttpServer(server, { graceMs: 50 });
  assert.deepEqual(drain, { drained: false, forced: true });
  assert.equal(await hung, "aborted");
  assert.equal(server.listening, false);
  assert.equal(serverClosed, true, "forced drain must await the HTTP server close callback");
}

// An idle keep-alive socket is closed instead of being counted as in-flight.
{
  const server = http.createServer((request, response) => response.end("ok"));
  const port = await listen(server);
  const socket = net.connect(port, "127.0.0.1");
  await new Promise((resolve) => socket.once("connect", resolve));
  const response = new Promise((resolve) => {
    let data = "";
    socket.on("data", (chunk) => {
      data += chunk;
      if (data.includes("ok")) resolve(data);
    });
  });
  socket.write("GET /keep-alive HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: keep-alive\r\n\r\n");
  assert.match(await response, /200 OK/);
  const drain = await drainHttpServer(server, { graceMs: 1000 });
  assert.deepEqual(drain, { drained: true, forced: false });
  socket.destroy();
}

// A server that never started cannot block shutdown.
{
  const drain = await drainHttpServer(http.createServer(), { graceMs: 10 });
  assert.deepEqual(drain, { drained: true, forced: false });
}

// The listener must be closed before durability work runs, and a fully durable
// shutdown must exit 0.
{
  const server = http.createServer(() => {});
  await listen(server);
  const order = [];
  const codes = [];
  const { logger } = silentLogger();
  const runner = createShutdownRunner({
    runtime: {
      core: { endTemporalSession: async () => { order.push("temporal"); } },
      flush: async () => { order.push("flush"); },
      stop: async () => {
        order.push(server.listening ? "listener-open" : "listener-closed");
        order.push("stop");
      },
    },
    lock: { release: async () => { order.push("lock"); } },
    getRuntimeReady: () => true,
    httpServer: server,
    exitProcess: (code) => { codes.push(code); },
    logger,
    httpGraceMs: 2000,
  });
  await runner.shutdown("SIGTERM");
  assert.deepEqual(order, ["temporal", "flush", "listener-closed", "stop", "lock"]);
  assert.deepEqual(codes, [0]);
  assert.equal(runner.isShuttingDown(), true);
}

// A durability failure must surface as a non-zero exit code.
{
  const codes = [];
  const runner = createShutdownRunner({
    runtime: {
      core: { endTemporalSession: async () => {} },
      flush: async () => {},
      stop: async () => { throw new Error("stop-failed"); },
    },
    lock: { release: async () => {} },
    getRuntimeReady: () => true,
    exitProcess: (code) => { codes.push(code); },
    logger: silentLogger().logger,
  });
  await runner.shutdown("SIGTERM");
  assert.deepEqual(codes, [1]);
}

// A fatal-error path that already set a non-zero status must not be masked by
// an otherwise successful cleanup.
{
  const codes = [];
  const runner = createShutdownRunner({
    runtime: {
      core: { endTemporalSession: async () => {} },
      flush: async () => {},
      stop: async () => {},
    },
    lock: { release: async () => {} },
    getRuntimeReady: () => true,
    getExitCode: () => 1,
    exitProcess: (code) => { codes.push(code); },
    logger: silentLogger().logger,
  });
  await runner.shutdown("uncaught exception");
  assert.deepEqual(codes, [1]);
}

// A second signal must abort a wedged shutdown immediately with the signal code.
{
  const stopGate = deferred();
  const codes = [];
  const runner = createShutdownRunner({
    runtime: {
      core: { endTemporalSession: async () => {} },
      flush: async () => {},
      stop: async () => stopGate.promise,
    },
    lock: { release: async () => {} },
    getRuntimeReady: () => true,
    exitProcess: (code) => { codes.push(code); },
    logger: silentLogger().logger,
  });
  const first = runner.shutdown("SIGINT");
  await new Promise((resolve) => setImmediate(resolve));
  await runner.shutdown("SIGINT");
  assert.deepEqual(codes, [130]);
  stopGate.resolve();
  await first;
  assert.deepEqual(codes, [130, 0]);
}

// A forced HTTP drain is reported as an incomplete shutdown, even if persistence succeeds.
{
  const arrived = deferred();
  const server = http.createServer(() => { arrived.resolve(); });
  const port = await listen(server);
  const request = fetch(`http://127.0.0.1:${port}/never-finishes`, { signal: AbortSignal.timeout(2000) })
    .then(() => false, () => true);
  await arrived.promise;
  const codes = [];
  const runner = createShutdownRunner({
    runtime: {
      core: { endTemporalSession: async () => {} },
      flush: async () => {},
      stop: async () => {},
    },
    lock: { release: async () => {} },
    getRuntimeReady: () => true,
    httpServer: server,
    exitProcess: (code) => { codes.push(code); },
    logger: silentLogger().logger,
    httpGraceMs: 30,
  });
  await runner.shutdown("SIGTERM");
  assert.equal(await request, true, "the forced drain must close the stalled client");
  assert.deepEqual(codes, [1], "forced request destruction must not be reported as a clean exit");
  assert.equal(server.listening, false);
}

// The absolute force-exit deadline must keep the event loop alive until shutdown settles.
{
  const stopGate = deferred();
  const handles = [];
  const fakeTimers = {
    setTimeout(fn, ms) {
      const handle = { fn, ms, unrefCalled: false, unref() { this.unrefCalled = true; } };
      handles.push(handle);
      return handle;
    },
    clearTimeout(handle) { if (handle) handle.cleared = true; },
  };
  const runner = createShutdownRunner({
    runtime: {
      core: { endTemporalSession: async () => {} },
      flush: async () => {},
      stop: async () => { await stopGate.promise; },
    },
    lock: { release: async () => {} },
    getRuntimeReady: () => true,
    exitProcess: () => {},
    logger: silentLogger().logger,
    timers: fakeTimers,
  });
  const pending = runner.shutdown("SIGTERM");
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(handles.length, 1, "only the absolute deadline should be scheduled without an HTTP server");
  assert.equal(handles[0].unrefCalled, false, "the absolute deadline must remain referenced");
  stopGate.resolve();
  await pending;
  assert.equal(handles[0].cleared, true);
}

// The absolute deadline still exits non-zero when durability never settles.
{
  const codes = [];
  const runner = createShutdownRunner({
    runtime: {
      core: { endTemporalSession: async () => {} },
      flush: async () => {},
      stop: () => new Promise(() => {}),
    },
    lock: { release: async () => {} },
    getRuntimeReady: () => true,
    exitProcess: (code) => { codes.push(code); },
    logger: silentLogger().logger,
    forceExitMs: 30,
  });
  void runner.shutdown("SIGTERM");
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.deepEqual(codes, [1]);
}


// In-flight requests must drain before the runtime durability boundary begins.
{
  const arrived = deferred();
  const releaseRequest = deferred();
  const order = [];
  const codes = [];
  let responseFinished = false;
  const server = http.createServer(async (_request, response) => {
    arrived.resolve();
    await releaseRequest.promise;
    response.end("finished");
    responseFinished = true;
  });
  const port = await listen(server);
  const response = fetch(`http://127.0.0.1:${port}/durable-write`).then((result) => result.text());
  await arrived.promise;
  const runner = createShutdownRunner({
    runtime: {
      core: { endTemporalSession: async () => { order.push("temporal-close"); } },
      flush: async () => { order.push(responseFinished ? "flush-after-drain" : "flush-before-drain"); },
      stop: async () => { order.push("stop"); },
    },
    lock: { release: async () => { order.push("lock-release"); } },
    getRuntimeReady: () => true,
    httpServer: server,
    exitProcess: (code) => { codes.push(code); },
    logger: silentLogger().logger,
    httpGraceMs: 2000,
  });

  const shutdown = runner.shutdown("SIGTERM");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(order, [], "runtime durability must not start while an admitted request is still active");

  releaseRequest.resolve();
  assert.equal(await response, "finished");
  await shutdown;
  assert.equal(responseFinished, true);
  assert.deepEqual(order, ["temporal-close", "flush-after-drain", "stop", "lock-release"]);
  assert.deepEqual(codes, [0]);
}

console.log("SERVER_SHUTDOWN_COORDINATOR=PASS stop-awaited=true lock-held-through-stop=true failures-surfaced=true cleanup-continues=true listener-closed-before-durability=true http-drain-bounded=true repeat-signal-forced=true fatal-status-preserved=true");

