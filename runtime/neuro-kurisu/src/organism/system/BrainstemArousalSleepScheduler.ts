export type BrainStateMode = 'wake' | 'active' | 'recovery' | 'sleep';
export type BrainSleepStage = 'wake' | 'nrem' | 'rem';

export const BRAINSTEM_NREM_STAGE_TICKS = 24;
export const BRAINSTEM_REM_STAGE_TICKS = 6;

export interface BrainstemArousalInput {
  tick: number;
  sleepPressure01: number;
  arousalDemand01: number;
  energy01: number;
  thermal01: number;
  cognitiveLoad01: number;
  uncertainty01: number;
  memoryPressure01: number;
  circadianWakeDrive01?: number;
  safetyPressure01?: number;
}

export interface BrainstemArousalFrame {
  tick: number;
  mode: BrainStateMode;
  sleepStage: BrainSleepStage;
  sleepStageProgress01: number;
  arousal01: number;
  computeScale01: number;
  plasticityScale01: number;
  consolidationQuota01: number;
  memoryReplayScale01: number;
  wakeInhibition01: number;
  sleepNeed01: number;
  restorative01: number;
  reason: string[];
  transition: string | null;
}

export interface BrainstemArousalState {
  version: 1;
  ticks: number;
  sleepCycles: number;
  completedSleepCycles: number;
  sleepStageTransitions: number;
  sleepStage: BrainSleepStage;
  sleepStageTicks: number;
  recoveryTicks: number;
  protectedTicks: number;
  restorativeTicks: number;
  transitions: number;
  mode: BrainStateMode;
  arousal01: number;
  sleepNeed01: number;
  lastFrame: BrainstemArousalFrame | null;
}

const clamp = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
const safeCounter = (x: unknown) => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0 ? x : 0;

export const defaultBrainstemArousalState = (): BrainstemArousalState => ({
  version: 1,
  ticks: 0,
  sleepCycles: 0,
  completedSleepCycles: 0,
  sleepStageTransitions: 0,
  sleepStage: 'wake',
  sleepStageTicks: 0,
  recoveryTicks: 0,
  protectedTicks: 0,
  restorativeTicks: 0,
  transitions: 0,
  mode: 'wake',
  arousal01: 0.68,
  sleepNeed01: 0.18,
  lastFrame: null,
});

export function brainstemSleepFrameForDecision(
  state: Pick<BrainstemArousalState, 'lastFrame'> | null | undefined,
  decisionTick: number,
): BrainstemArousalFrame | undefined {
  if (!state?.lastFrame || !Number.isSafeInteger(decisionTick) || decisionTick < 0) return undefined;
  return state.lastFrame.tick === decisionTick ? state.lastFrame : undefined;
}

export class BrainstemArousalSleepScheduler {
  private state = defaultBrainstemArousalState();

  restore(raw?: Partial<BrainstemArousalState> | null) {
    const defaults = defaultBrainstemArousalState();
    const source = raw ?? {};
    const mode: BrainStateMode =
      source.mode === 'active' || source.mode === 'recovery' || source.mode === 'sleep'
        ? source.mode
        : 'wake';
    const sleepStage: BrainSleepStage = mode !== 'sleep'
      ? 'wake'
      : source.sleepStage === 'rem' ? 'rem' : 'nrem';
    const stageLimit = sleepStage === 'rem' ? BRAINSTEM_REM_STAGE_TICKS : BRAINSTEM_NREM_STAGE_TICKS;
    const safeUnit = (value: unknown, fallback: number) =>
      typeof value === 'number' && Number.isFinite(value) ? clamp(value) : fallback;
    const lastFrame = source.lastFrame && typeof source.lastFrame === 'object'
      ? {
          ...structuredClone(source.lastFrame),
          tick: safeCounter(source.lastFrame.tick),
          mode,
          sleepStage,
          sleepStageProgress01: mode === 'sleep'
            ? clamp(source.lastFrame.sleepStageProgress01 ?? 0)
            : 0,
          arousal01: safeUnit(source.lastFrame.arousal01, defaults.arousal01),
          computeScale01: safeUnit(source.lastFrame.computeScale01, 0),
          plasticityScale01: safeUnit(source.lastFrame.plasticityScale01, 0),
          consolidationQuota01: safeUnit(source.lastFrame.consolidationQuota01, 0),
          memoryReplayScale01: safeUnit(source.lastFrame.memoryReplayScale01, 0),
          wakeInhibition01: safeUnit(source.lastFrame.wakeInhibition01, 0),
          sleepNeed01: safeUnit(source.lastFrame.sleepNeed01, defaults.sleepNeed01),
          restorative01: safeUnit(source.lastFrame.restorative01, 0),
          reason: Array.isArray(source.lastFrame.reason)
            ? source.lastFrame.reason.filter((item): item is string => typeof item === 'string').slice(0, 12)
            : ['restored-state'],
          transition: typeof source.lastFrame.transition === 'string' ? source.lastFrame.transition : null,
        }
      : null;

    this.state = {
      ...defaults,
      version: 1,
      ticks: safeCounter(source.ticks),
      sleepCycles: safeCounter(source.sleepCycles),
      completedSleepCycles: safeCounter(source.completedSleepCycles),
      sleepStageTransitions: safeCounter(source.sleepStageTransitions),
      sleepStage,
      sleepStageTicks: mode === 'sleep' ? Math.min(safeCounter(source.sleepStageTicks), stageLimit - 1) : 0,
      recoveryTicks: safeCounter(source.recoveryTicks),
      protectedTicks: safeCounter(source.protectedTicks),
      restorativeTicks: safeCounter(source.restorativeTicks),
      transitions: safeCounter(source.transitions),
      mode,
      arousal01: safeUnit(source.arousal01, defaults.arousal01),
      sleepNeed01: safeUnit(source.sleepNeed01, defaults.sleepNeed01),
      lastFrame,
    };
  }


  snapshot() {
    return structuredClone(this.state);
  }

  tick(input: BrainstemArousalInput): BrainstemArousalFrame {
    const sleep = clamp(input.sleepPressure01);
    const demand = clamp(input.arousalDemand01);
    const energy = clamp(input.energy01);
    const thermal = clamp(input.thermal01);
    const load = clamp(input.cognitiveLoad01);
    const uncertainty = clamp(input.uncertainty01);
    const memory = clamp(input.memoryPressure01);
    const circadian = clamp(input.circadianWakeDrive01 ?? 0.65);
    const safety = clamp(input.safetyPressure01 ?? 0);

    const wakeDrive = clamp(
      0.38 * demand + 0.22 * circadian + 0.16 * uncertainty + 0.12 * safety + 0.12 * (1 - sleep),
    );
    const stress = clamp(
      0.42 * sleep + 0.22 * load + 0.18 * thermal + 0.10 * memory + 0.08 * (1 - energy),
    );
    const sleepNeed = clamp(this.state.sleepNeed01 * 0.92 + stress * 0.08 - wakeDrive * 0.035);

    const previous = this.state.mode;
    let mode: BrainStateMode;
    if (sleepNeed > 0.78 || (sleep > 0.86 && energy > 0.12)) mode = 'sleep';
    else if (stress > 0.60 || thermal > 0.76 || energy < 0.28) mode = 'recovery';
    else if (wakeDrive > 0.63 || demand > 0.70) mode = 'active';
    else mode = 'wake';

    if (previous === 'sleep' && sleepNeed > 0.48 && wakeDrive < 0.62) mode = 'sleep';
    if (previous === 'recovery' && stress > 0.43 && thermal < 0.72 && energy > 0.32) mode = 'recovery';

    const transition = mode === previous ? null : `${previous}->${mode}`;

    let sleepStage: BrainSleepStage = 'wake';
    let sleepStageTicks = 0;
    let completedSleepCycles = this.state.completedSleepCycles;
    let sleepStageTransitions = this.state.sleepStageTransitions;

    if (mode === 'sleep') {
      if (previous !== 'sleep' || this.state.sleepStage === 'wake') {
        sleepStage = 'nrem';
        sleepStageTicks = 1;
        sleepStageTransitions += 1;
      } else {
        sleepStage = this.state.sleepStage;
        const stageDuration = sleepStage === 'nrem'
          ? BRAINSTEM_NREM_STAGE_TICKS
          : BRAINSTEM_REM_STAGE_TICKS;
        if (this.state.sleepStageTicks >= stageDuration) {
          if (sleepStage === 'rem') completedSleepCycles += 1;
          sleepStage = sleepStage === 'nrem' ? 'rem' : 'nrem';
          sleepStageTicks = 1;
          sleepStageTransitions += 1;
        } else {
          sleepStageTicks = this.state.sleepStageTicks + 1;
        }
      }
    } else if (this.state.sleepStage !== 'wake') {
      sleepStageTransitions += 1;
    }

    const sleepStageDuration = sleepStage === 'nrem'
      ? BRAINSTEM_NREM_STAGE_TICKS
      : sleepStage === 'rem' ? BRAINSTEM_REM_STAGE_TICKS : 1;
    const sleepStageProgress01 = mode === 'sleep'
      ? clamp(sleepStageTicks / sleepStageDuration)
      : 0;

    const computeScale = mode === 'active' ? 1 : mode === 'wake' ? 0.88 : mode === 'recovery' ? 0.52 : 0.18;
    const plasticityScale = mode === 'active' ? 0.92 : mode === 'wake' ? 0.76 : mode === 'recovery' ? 0.38 : 0.14;
    const baseSleepReplay = clamp(0.58 + 0.32 * sleepNeed);
    const baseSleepConsolidation = clamp(0.62 + 0.28 * sleepNeed);
    const replay = mode === 'sleep'
      ? clamp(baseSleepReplay * (sleepStage === 'nrem' ? 1 : 0.42))
      : mode === 'recovery' ? 0.36 : mode === 'wake' ? 0.12 : 0.05;
    const consolidation = mode === 'sleep'
      ? clamp(baseSleepConsolidation * (sleepStage === 'nrem' ? 1 : 0.62))
      : mode === 'recovery' ? 0.24 : mode === 'active' ? 0.08 : 0.14;

    const arousalTarget = mode === 'active' ? 0.88 : mode === 'wake' ? 0.62 : mode === 'recovery' ? 0.34 : 0.16;
    const arousal = clamp(this.state.arousal01 * 0.82 + arousalTarget * 0.18);
    const restorative = clamp(mode === 'sleep' ? 0.72 + 0.28 * sleepNeed : mode === 'recovery' ? 0.26 + 0.24 * (1 - thermal) : 0);
    const wakeInhibition = mode === 'sleep' ? clamp(0.58 + 0.34 * sleepNeed) : mode === 'recovery' ? 0.28 : mode === 'active' ? 0.04 : 0.10;

    const reason: string[] = [];
    if (sleepNeed > 0.65) reason.push('sleep-homeostasis');
    if (thermal > 0.72) reason.push('thermal-protection');
    if (energy < 0.30) reason.push('energy-protection');
    if (load > 0.70) reason.push('cognitive-recovery');
    if (mode === 'active') reason.push('high-demand-processing');
    if (mode === 'sleep') reason.push(sleepStage === 'nrem' ? 'sleep-stage-nrem' : 'sleep-stage-rem');
    if (!reason.length) reason.push('steady-state');

    this.state.ticks += 1;
    this.state.mode = mode;
    this.state.sleepStage = sleepStage;
    this.state.sleepStageTicks = sleepStageTicks;
    this.state.completedSleepCycles = completedSleepCycles;
    this.state.sleepStageTransitions = sleepStageTransitions;
    this.state.arousal01 = arousal;
    this.state.sleepNeed01 = clamp(sleepNeed + (mode === 'sleep' ? -0.035 : 0.015));
    if (transition) this.state.transitions += 1;
    if (mode === 'sleep') {
      this.state.sleepCycles += 1; // Legacy counter retained for persisted-state compatibility.
      this.state.restorativeTicks += 1;
    }
    if (mode === 'recovery') this.state.recoveryTicks += 1;
    if (mode === 'recovery' || mode === 'sleep') this.state.protectedTicks += 1;

    const frame: BrainstemArousalFrame = {
      tick: safeCounter(input.tick),
      mode,
      sleepStage,
      sleepStageProgress01,
      arousal01: arousal,
      computeScale01: computeScale,
      plasticityScale01: plasticityScale,
      consolidationQuota01: consolidation,
      memoryReplayScale01: replay,
      wakeInhibition01: wakeInhibition,
      sleepNeed01: this.state.sleepNeed01,
      restorative01: restorative,
      reason,
      transition,
    };
    this.state.lastFrame = structuredClone(frame);
    return structuredClone(frame);
  }

  diagnostics() {
    return structuredClone(this.state);
  }
}
