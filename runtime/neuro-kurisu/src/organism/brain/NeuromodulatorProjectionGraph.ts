/**
 * Nucleus/projection-level neuromodulatory substrate.
 *
 * Computational analogue of the ascending neuromodulatory systems
 * (VTA/SNc dopamine, locus coeruleus norepinephrine, basal-forebrain
 * acetylcholine, raphe serotonin). It adds the two structural capabilities
 * that the scalar `NeuromodulationSystem` does not own:
 *
 *  1. an explicit source -> target projection matrix, so each modulator
 *     reaches different brain targets with different weights; and
 *  2. pulse/timing semantics: separate attack and release time constants for
 *     the phasic component plus slow tonic tracking and receptor
 *     desensitisation.
 *
 * This is a functional control model, not a biological reconstruction.
 */
export type Modulator = 'dopamine' | 'norepinephrine' | 'acetylcholine' | 'serotonin';
export type BrainTarget =
  | 'cortex'
  | 'hippocampus'
  | 'basalGanglia'
  | 'amygdala'
  | 'thalamus'
  | 'hypothalamus';

export interface ModulatorDrive {
  tonic01: number;
  phasic01: number;
}

export type SourceDrive = Partial<Record<Modulator, Partial<ModulatorDrive>>>;

export interface ModulatorChannel {
  tonic01: number;
  phasic01: number;
  receptor01: number;
}

export interface ProjectionFrame {
  version: 1;
  dtMs: number;
  channels: Record<Modulator, ModulatorChannel>;
  targetGain: Record<BrainTarget, number>;
  reason: string[];
}

export interface ProjectionState {
  version: 1;
  ticks: number;
  channels: Record<Modulator, ModulatorChannel>;
  lastFrame: ProjectionFrame | null;
}

const clamp = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));

const MODULATORS: ReadonlyArray<Modulator> = ['dopamine', 'norepinephrine', 'acetylcholine', 'serotonin'];
const TARGETS: ReadonlyArray<BrainTarget> = ['cortex', 'hippocampus', 'basalGanglia', 'amygdala', 'thalamus', 'hypothalamus'];

/** Attack/release/tonic time constants in milliseconds. */
const TIME_CONSTANTS: Record<Modulator, { attack: number; release: number; tonic: number; desensitise: number }> = {
  dopamine: { attack: 90, release: 220, tonic: 3500, desensitise: 1400 },
  norepinephrine: { attack: 60, release: 300, tonic: 2500, desensitise: 1200 },
  acetylcholine: { attack: 120, release: 400, tonic: 4000, desensitise: 1800 },
  serotonin: { attack: 400, release: 900, tonic: 6000, desensitise: 2400 },
};

/**
 * Projection weights. Each modulator distributes its signal across targets.
 * Rows are normalised to 1 so the target gain stays comparable across
 * modulators.
 */
const PROJECTION: Record<Modulator, Record<BrainTarget, number>> = {
  dopamine: { cortex: 0.22, hippocampus: 0.10, basalGanglia: 0.40, amygdala: 0.12, thalamus: 0.06, hypothalamus: 0.10 },
  norepinephrine: { cortex: 0.34, hippocampus: 0.18, basalGanglia: 0.08, amygdala: 0.18, thalamus: 0.14, hypothalamus: 0.08 },
  acetylcholine: { cortex: 0.40, hippocampus: 0.30, basalGanglia: 0.06, amygdala: 0.06, thalamus: 0.10, hypothalamus: 0.08 },
  serotonin: { cortex: 0.26, hippocampus: 0.18, basalGanglia: 0.12, amygdala: 0.24, thalamus: 0.06, hypothalamus: 0.14 },
};

const DEFAULT_TONIC: Record<Modulator, number> = {
  dopamine: 0.5,
  norepinephrine: 0.42,
  acetylcholine: 0.55,
  serotonin: 0.58,
};

export const defaultProjectionChannels = (): Record<Modulator, ModulatorChannel> =>
  Object.fromEntries(
    MODULATORS.map((modulator) => [modulator, { tonic01: DEFAULT_TONIC[modulator], phasic01: 0, receptor01: 1 }]),
  ) as Record<Modulator, ModulatorChannel>;

export const defaultProjectionState = (): ProjectionState => ({
  version: 1,
  ticks: 0,
  channels: defaultProjectionChannels(),
  lastFrame: null,
});

const advance = (current: number, target: number, dtMs: number, tauMs: number): number => {
  const k = 1 - Math.exp(-Math.max(0, dtMs) / Math.max(1, tauMs));
  return current + (target - current) * k;
};

export class NeuromodulatorProjectionGraph {
  private state: ProjectionState = defaultProjectionState();

  restore(raw?: Partial<ProjectionState> | null): void {
    const r = raw ?? {};
    const channels = defaultProjectionChannels();
    for (const modulator of MODULATORS) {
      const m = (r.channels as Record<string, Partial<ModulatorChannel>> | undefined)?.[modulator];
      if (m) {
        channels[modulator] = {
          tonic01: clamp(m.tonic01 ?? DEFAULT_TONIC[modulator]),
          phasic01: clamp(m.phasic01 ?? 0),
          receptor01: clamp(m.receptor01 ?? 1),
        };
      }
    }
    this.state = {
      version: 1,
      ticks: Math.max(0, Math.floor(r.ticks ?? 0)),
      channels,
      lastFrame: r.lastFrame ? structuredClone(r.lastFrame) : null,
    };
  }

  snapshot(): ProjectionState {
    return structuredClone(this.state);
  }

  update(drive: SourceDrive = {}, dtMs = 50): ProjectionFrame {
    const dt = Math.max(1, Math.min(5000, Number.isFinite(dtMs) ? dtMs : 50));
    const reason: string[] = [];

    for (const modulator of MODULATORS) {
      const channel = this.state.channels[modulator];
      const tau = TIME_CONSTANTS[modulator];
      const incoming = drive[modulator] ?? {};
      const tonicTarget = clamp(incoming.tonic01 ?? channel.tonic01);
      const phasicTarget = clamp(incoming.phasic01 ?? 0);

      channel.tonic01 = clamp(advance(channel.tonic01, tonicTarget, dt, tau.tonic));

      // Phasic pulses rise quickly and decay slowly, giving burst/timing
      // semantics rather than a symmetric low-pass filter.
      const phasicTau = phasicTarget > channel.phasic01 ? tau.attack : tau.release;
      channel.phasic01 = clamp(advance(channel.phasic01, phasicTarget, dt, phasicTau));

      // Sustained high output desensitises receptors; low output recovers.
      const occupancy = clamp(channel.tonic01 * 0.6 + channel.phasic01 * 0.9);
      const receptorTarget = clamp(1 - occupancy * 0.5);
      channel.receptor01 = clamp(advance(channel.receptor01, receptorTarget, dt, tau.desensitise));

      if (channel.phasic01 > 0.6) reason.push(`${modulator}-phasic-burst`);
      else if (channel.tonic01 > 0.7) reason.push(`${modulator}-tonic-high`);
      else if (channel.tonic01 < 0.3) reason.push(`${modulator}-tonic-low`);
    }

    const targetGain = Object.fromEntries(TARGETS.map((target) => [target, 0])) as Record<BrainTarget, number>;
    for (const target of TARGETS) {
      let gain = 0;
      for (const modulator of MODULATORS) {
        const channel = this.state.channels[modulator];
        const effective = (channel.tonic01 * 0.6 + channel.phasic01 * 1.4) * channel.receptor01;
        gain += effective * PROJECTION[modulator][target];
      }
      targetGain[target] = clamp(gain * 1.7);
    }

    this.state.ticks += 1;
    const frame: ProjectionFrame = {
      version: 1,
      dtMs: dt,
      channels: structuredClone(this.state.channels),
      targetGain,
      reason: reason.length ? reason : ['neuromodulatory-steady-state'],
    };
    this.state.lastFrame = frame;
    return structuredClone(frame);
  }

  /** Read-only projection weight for one modulator/target pair. */
  projectionWeight(modulator: Modulator, target: BrainTarget): number {
    return PROJECTION[modulator][target];
  }
}
