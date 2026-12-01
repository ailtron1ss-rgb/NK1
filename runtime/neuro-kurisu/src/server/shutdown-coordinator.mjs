const DEFAULT_HTTP_DRAIN_GRACE_MS = 3000;
const DEFAULT_FORCE_EXIT_MS = 30000;
const SIGNAL_EXIT_CODES = Object.freeze({ SIGINT: 130, SIGTERM: 143 });

/**
 * Run every shutdown durability obligation in order and release the process lock
 * only after all asynchronous runtime work has settled.
 *
 * A failure in one stage is recorded but never prevents later cleanup stages.
 */
export async function finalizeRuntimeShutdown({ runtime, lock, runtimeReady }) {
  const failures = [];

  const attempt = async (stage, operation) => {
    try {
      await operation();
    } catch (error) {
      failures.push({ stage, error });
    }
  };

  if (runtimeReady) {
    await attempt("temporal-session-close", () =>
      runtime.core.endTemporalSession("shutdown", true),
    );
  }

  // Keep this distinct from stop(): flush persists stores (including the
  // open-loop sidecar), while stop() performs the final durability receipt,
  // core/world checkpoints, and continuity-ledger close.
  await attempt("runtime-flush", () => runtime.flush());
  await attempt("runtime-stop", () => runtime.stop());
  await attempt("process-lock-release", () => lock.release());

  return { ok: failures.length === 0, failures };
}

/**
 * Stop accepting connections, give in-flight requests at most `graceMs` to
 * finish, then destroy whatever remains. A client holding a request open must
 * never be able to turn a completed durable shutdown into a timeout exit.
 *
 * Idle keep-alive sockets are swept repeatedly: `server.close()` does not
 * resolve while any socket stays open, and a socket that becomes idle after a
 * response finishes would otherwise pin the shutdown until the deadline.
 */
export async function drainHttpServer(
  httpServer,
  { graceMs = DEFAULT_HTTP_DRAIN_GRACE_MS, pollMs = 50, timers = globalThis } = {},
) {
  if (!httpServer || httpServer.listening !== true) return { drained: true, forced: false };

  let markClosed;
  const closed = new Promise((resolve) => {
    markClosed = resolve;
  });
  httpServer.close(() => markClosed());

  let sweepHandle;
  const sweep = () => {
    httpServer.closeIdleConnections?.();
    sweepHandle = timers.setTimeout(sweep, pollMs);
    sweepHandle?.unref?.();
  };
  sweep();

  try {
    const timedOut = await new Promise((resolve) => {
      const handle = timers.setTimeout(() => resolve(true), graceMs);
      handle?.unref?.();
      void closed.then(() => {
        timers.clearTimeout(handle);
        resolve(false);
      });
    });

    if (!timedOut) return { drained: true, forced: false };

    httpServer.closeAllConnections?.();
    // Do not begin persistence while the HTTP server still owns live sockets.
    // The referenced absolute shutdown deadline remains the final bound.
    await closed;
    return { drained: false, forced: true };
  } finally {
    timers.clearTimeout(sweepHandle);
  }
}

/**
 * Build the single idempotent shutdown entry point used by signals, fatal
 * errors and the startup-failure path.
 *
 * The first call stops the listener, runs every durability obligation, and then
 * exits. A repeated call (second Ctrl-C, or a fatal error raised while shutdown
 * is already running) exits immediately so an operator can always abort a
 * wedged shutdown.
 */
export function createShutdownRunner({
  runtime,
  lock,
  getRuntimeReady = () => false,
  httpServer = null,
  exitProcess,
  getExitCode = () => 0,
  logger = console,
  forceExitMs = DEFAULT_FORCE_EXIT_MS,
  httpGraceMs = DEFAULT_HTTP_DRAIN_GRACE_MS,
  timers = globalThis,
} = {}) {
  if (typeof exitProcess !== "function") throw new TypeError("exitProcess must be a function");

  let shuttingDown = false;

  const shutdown = async (reason = "shutdown") => {
    if (shuttingDown) {
      logger.error(`[shutdown] forcing exit: shutdown already in progress (${reason})`);
      exitProcess(SIGNAL_EXIT_CODES[reason] ?? 1);
      return;
    }
    shuttingDown = true;

    const forceExit = timers.setTimeout(() => {
      logger.error(`[shutdown] graceful shutdown timed out after ${forceExitMs}ms`);
      exitProcess(1);
    }, forceExitMs);

    let exitCode = 1;
    try {
      // Stop admitting requests and let already-admitted handlers settle
      // before closing the temporal session or persisting the final state.
      let drainResult = { drained: true, forced: false };
      let drainFailed = false;
      try {
        drainResult = await drainHttpServer(httpServer, { graceMs: httpGraceMs, timers });
      } catch (error) {
        drainFailed = true;
        logger.error("[shutdown] HTTP drain failed:", error?.stack || error);
      }
      if (drainResult.forced) {
        logger.error(
          `[shutdown] destroyed HTTP connections that outlived the ${httpGraceMs}ms grace period`,
        );
      }

      const result = await finalizeRuntimeShutdown({
        runtime,
        lock,
        runtimeReady: getRuntimeReady() === true,
      });
      for (const failure of result.failures) {
        logger.error(
          `[shutdown] stage ${failure.stage} failed:`,
          failure.error?.stack || failure.error,
        );
      }
      // Destroying a request is an incomplete drain even when persistence succeeds.
      exitCode = result.ok && drainResult.drained && !drainFailed ? 0 : 1;

    } catch (error) {
      logger.error("[shutdown] coordinator failed:", error?.stack || error);
    } finally {
      timers.clearTimeout(forceExit);
      // A fatal-error path sets process.exitCode before requesting shutdown;
      // never let a successful cleanup mask that non-zero status.
      exitProcess(Math.max(exitCode, Number(getExitCode()) || 0));
    }
  };

  return { shutdown, isShuttingDown: () => shuttingDown };
}
