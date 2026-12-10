export type B2507SleepStage = 'wake' | 'nrem' | 'rem';

export interface B2507State {
  version: 1;
  enabled: boolean;
  tick: number;
  awakeCycles: number;
  replayCycles: number;
  deepCycles: number;
  budget: 0 | 1 | 2 | 4 | 8;
  mode: 'awake' | 'replay' | 'deep';
  sleepPressure01: number;
  consolidationPressure01: number;
  sleepStage: B2507SleepStage;
  lastReason: string;
}

export interface B2507Input {
  tick: number;
  uncertainty01: number;
  predictionError01: number;
  novelty01: number;
  energy01: number;
  cognitiveLoad01: number;
  thermal01: number;
  resting01?: number;
  sleepStage?: B2507SleepStage;
  memoryReplayScale01?: number;
  consolidationQuota01?: number;
}

export interface B2507Output {
  mode: 'awake' | 'replay' | 'deep';
  budget: 0 | 1 | 2 | 4 | 8;
  pressure01: number;
  reason: string;
  sleepStage: B2507SleepStage;
}

const clamp = (x: number, a = 0, b = 1) =>
  Math.max(a, Math.min(b, Number.isFinite(x) ? x : (a + b) / 2));

export const defaultB2507State = (): B2507State => ({
  version: 1,
  enabled: true,
  tick: 0,
  awakeCycles: 0,
  replayCycles: 0,
  deepCycles: 0,
  budget: 1,
  mode: 'awake',
  sleepPressure01: 0,
  consolidationPressure01: 0,
  sleepStage: 'wake',
  lastReason: 'startup',
});

export class B2507ConsolidationScheduler {
  readonly systemName = 'cognition:b2507-consolidation-scheduler' as const;
  private state = defaultB2507State();

  snapshot() {
    return structuredClone(this.state);
  }

  restore(raw?: Partial<B2507State> | null) {
    const r = raw ?? {};
    const sleepStage = r.sleepStage === 'nrem' || r.sleepStage === 'rem' ? r.sleepStage : 'wake';
    this.state = {
      ...defaultB2507State(),
      ...structuredClone(r),
      version: 1,
      sleepStage,
    };
  }

  setEnabled(value: boolean) {
    this.state.enabled = !!value;
  }

  plan(input: B2507Input): B2507Output {
    const sleepStage: B2507SleepStage =
      input.sleepStage === 'nrem' || input.sleepStage === 'rem' ? input.sleepStage : 'wake';
    const resting = Boolean(input.resting01) || sleepStage !== 'wake';

    if (!this.state.enabled) {
      return { mode: 'awake', budget: 0, pressure01: 0, reason: 'disabled', sleepStage: 'wake' };
    }

    const pressure = clamp(
      0.30 * input.predictionError01 +
      0.26 * input.uncertainty01 +
      0.20 * input.novelty01 +
      0.16 * (1 - input.energy01) +
      0.08 * input.cognitiveLoad01,
    );
    const thermalBlock = input.thermal01 > 0.78;
    let mode: 'awake' | 'replay' | 'deep' = 'awake';
    let budget: 0 | 1 | 2 | 4 | 8 = 0;
    let reason = 'low-pressure';

    if (thermalBlock || input.energy01 < 0.22) {
      mode = 'awake';
      budget = 0;
      reason = 'resource-guard';
    } else if (resting && pressure > 0.42) {
      mode = pressure > 0.68 ? 'deep' : 'replay';
      budget = pressure > 0.68 ? 8 : 4;
      reason = sleepStage === 'rem' ? 'rem-bounded-replay' : 'rest-consolidation';
    } else if (pressure > 0.62 && input.energy01 > 0.45 && input.cognitiveLoad01 < 0.72) {
      mode = 'replay';
      budget = 4;
      reason = 'high-surprise';
    } else if (pressure > 0.45) {
      mode = 'replay';
      budget = 2;
      reason = 'moderate-surprise';
    }

    const normalizeQuota = (value: number | undefined): number => {
      if (value === undefined) return 1; // Legacy callers retain the historical uncapped budget.
      return Number.isFinite(value) ? clamp(value) : 0;
    };
    const replayScale = normalizeQuota(input.memoryReplayScale01);
    const consolidationQuota = normalizeQuota(input.consolidationQuota01);
    const stageBudgetCeiling = Math.floor(Math.min(replayScale, consolidationQuota) * 8);
    const allowedBudgets = [0, 1, 2, 4, 8] as const;
    const plannedBudget = budget;
    budget = allowedBudgets
      .filter(candidate => candidate <= Math.min(budget, stageBudgetCeiling))
      .at(-1) ?? 0;
    if (sleepStage === 'rem' && budget > 2) {
      budget = 2;
      reason = 'rem-bounded-replay';
    }
    if (plannedBudget > 0 && budget === 0 && !thermalBlock && input.energy01 >= 0.22) {
      mode = 'awake';
      reason = 'brainstem-quota-zero';
    }

    this.state.tick = input.tick;
    this.state.sleepPressure01 = clamp(this.state.sleepPressure01 * 0.94 + 0.06 * pressure);
    this.state.consolidationPressure01 = clamp(this.state.consolidationPressure01 * 0.92 + 0.08 * pressure);
    this.state.mode = mode;
    this.state.budget = budget;
    this.state.sleepStage = sleepStage;
    this.state.lastReason = reason;

    if (mode === 'awake') this.state.awakeCycles++;
    if (mode === 'replay') this.state.replayCycles++;
    if (mode === 'deep') this.state.deepCycles++;

    return { mode, budget, pressure01: pressure, reason: this.state.lastReason, sleepStage };
  }

  diagnostics() {
    return {
      enabled: this.state.enabled,
      tick: this.state.tick,
      awakeCycles: this.state.awakeCycles,
      replayCycles: this.state.replayCycles,
      deepCycles: this.state.deepCycles,
      budget: this.state.budget,
      mode: this.state.mode,
      sleepPressure01: this.state.sleepPressure01,
      consolidationPressure01: this.state.consolidationPressure01,
      sleepStage: this.state.sleepStage,
      lastReason: this.state.lastReason,
    };
  }
}
