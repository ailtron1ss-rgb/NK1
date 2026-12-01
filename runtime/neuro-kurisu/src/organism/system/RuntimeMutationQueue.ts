import { AsyncLocalStorage } from 'node:async_hooks';

interface RuntimeMutationScope {
  active: boolean;
  pending: Set<Promise<unknown>>;
}

/**
 * FIFO mutation queue shared by organism ticks and HTTP state-changing handlers.
 *
 * Awaited nested queue calls run inside the active transaction instead of
 * deadlocking behind their own parent. Unawaited nested work is tracked and
 * drained before the outer transaction releases the queue. Async descendants
 * that outlive the transaction see an inactive scope and re-enter the FIFO.
 */
export class RuntimeMutationQueue {
  private tail: Promise<void> = Promise.resolve();
  private readonly scope = new AsyncLocalStorage<RuntimeMutationScope>();

  /** Wait until all currently queued mutations have completed. */
  drain(): Promise<void> {
    return this.tail;
  }

  run<T>(work: () => T | Promise<T>): Promise<T> {
    const activeScope = this.scope.getStore();
    if (activeScope?.active) {
      const nested = Promise.resolve().then(work);
      activeScope.pending.add(nested);
      void nested.then(
        () => activeScope.pending.delete(nested),
        () => activeScope.pending.delete(nested),
      );
      return nested;
    }

    const run = this.tail.then(
      () => this.runInScope(work),
      () => this.runInScope(work),
    );
    this.tail = run.then(() => undefined, () => undefined);
    return run;
  }

  private async runInScope<T>(work: () => T | Promise<T>): Promise<T> {
    const scope: RuntimeMutationScope = { active: true, pending: new Set() };
    return this.scope.run(scope, async () => {
      let value!: T;
      let failed = false;
      let failure: unknown;
      try {
        value = await work();
      } catch (error) {
        failed = true;
        failure = error;
      }

      // Drain nested work even when a caller forgot to await it. This keeps
      // mutations from escaping their transaction and overlapping a checkpoint.
      while (scope.pending.size > 0) {
        const batch = [...scope.pending];
        const settled = await Promise.allSettled(batch);
        if (!failed) {
          const rejected = settled.find(
            (item): item is PromiseRejectedResult => item.status === 'rejected',
          );
          if (rejected) {
            failed = true;
            failure = rejected.reason;
          }
        }
      }

      scope.active = false;
      if (failed) throw failure;
      return value;
    });
  }
}
