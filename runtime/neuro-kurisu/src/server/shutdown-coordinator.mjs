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
