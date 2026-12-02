/**
 * Efferent interoceptive control loop: insula -> anterior cingulate -> body.
 *
 * `InteroceptiveStateEstimator` owns afferent body-state estimation. This
 * module adds the missing efferent pathway and the insula-to-cingulate control
 * topology: the estimated state drives an autonomic command that predicts a
 * change in the body, closing the loop with a measurable loop error.
 *
 * Computational analogue only.
 */
export interface InteroceptiveEfferentInput {
  predictionError01?: number;
  salience01?: number;
  allostaticLoad01?: number;
  energy01?: number;
  thermal01?: number;
  tick?: number;
}

export interface InteroceptiveEfferentFrame {
  version: 1;
  tick: number;
  insula01: number;
  acc01: number;
  efferentSympathetic01: number;
  efferentParasympathetic01: number;
  predictedEnergy01: number;
  predictedThermal01: number;
  loopError01: number;
  reason: string[];
}

export interface InteroceptiveEfferentState {
  version: 1;
  ticks: number;
  meanLoopError01: number;
  lastFrame: InteroceptiveEfferentFrame | null;
}

const clamp = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));

export const defaultInteroceptiveEfferentState = (): InteroceptiveEfferentState => ({
  version: 1,
  ticks: 0,
  meanLoopError01: 0.2,
  lastFrame: null,
});

export class InteroceptiveEfferentLoop {
  private state: InteroceptiveEfferentState = defaultInteroceptiveEfferentState();

  restore(raw?: Partial<InteroceptiveEfferentState> | null): void {
    const d = defaultInteroceptiveEfferentState();
    const r = raw ?? {};
    this.state = {
      version: 1,
      ticks: Math.max(0, Math.floor(r.ticks ?? 0)),
      meanLoopError01: clamp(r.meanLoopError01 ?? d.meanLoopError01),
      lastFrame: r.lastFrame ? structuredClone(r.lastFrame) : null,
    };
  }

  snapshot(): InteroceptiveEfferentState {
    return structuredClone(this.state);
  }

  step(input: InteroceptiveEfferentInput = {}): InteroceptiveEfferentFrame {
    const tick = Math.max(0, Math.floor(input.tick ?? 0));
    const predictionError = clamp(input.predictionError01 ?? 0.2);
    const salience = clamp(input.salience01 ?? 0.3);
    const allostaticLoad = clamp(input.allostaticLoad01 ?? 0.2);
    const energy = clamp(input.energy01 ?? 0.7);
    const thermal = clamp(input.thermal01 ?? 0.2);

    const insula = clamp(predictionError * salience);
    // Anterior cingulate weights the need for control against current load.
    const acc = clamp(insula * 0.6 + allostaticLoad * 0.4);
    const efferentSympathetic = clamp(acc * 0.7 + thermal * 0.3);
    const efferentParasympathetic = clamp((1 - acc) * 0.6 + energy * 0.2);

    // Sympathetic command spends energy and warms the body slightly;
    // parasympathetic command restores energy and cools it.
    const predictedEnergy = clamp(energy - efferentSympathetic * 0.05 + efferentParasympathetic * 0.02);
    const predictedThermal = clamp(thermal - efferentParasympathetic * 0.04 + efferentSympathetic * 0.02);

    const targetTone = clamp((efferentSympathetic + (1 - efferentParasympathetic)) / 2);
    const loopError = clamp(Math.abs(targetTone - allostaticLoad));

    const reason: string[] = [];
    if (loopError > 0.45) reason.push('efferent-loop-error-high');
    if (efferentSympathetic > 0.6) reason.push('sympathetic-efferent-command');
    else if (efferentParasympathetic > 0.6) reason.push('parasympathetic-efferent-command');
    if (!reason.length) reason.push('interoceptive-loop-balanced');

    this.state.ticks += 1;
    this.state.meanLoopError01 = clamp(this.state.meanLoopError01 * 0.95 + loopError * 0.05);

    const frame: InteroceptiveEfferentFrame = {
      version: 1,
      tick,
      insula01: insula,
      acc01: acc,
      efferentSympathetic01: efferentSympathetic,
      efferentParasympathetic01: efferentParasympathetic,
      predictedEnergy01: predictedEnergy,
      predictedThermal01: predictedThermal,
      loopError01: loopError,
      reason,
    };
    this.state.lastFrame = frame;
    return structuredClone(frame);
  }
}
