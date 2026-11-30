/**
 * Nucleus-specific thalamic router.
 *
 * The scalar `ThalamocorticalGate` owns coarse channel gain. This module adds
 * the structural capability the atlas lists as missing: explicit thalamic
 * nuclei, first-order vs higher-order relay, cortical feedback and reticular
 * nucleus (TRN) inhibition. It is a computational analogue, not a claim of
 * anatomical equivalence.
 */
export type ThalamicNucleus = 'LGN' | 'MGN' | 'VPL' | 'VPM' | 'pulvinar' | 'MD' | 'anterior' | 'TRN';
export type SensoryStream = 'visual' | 'auditory' | 'somatosensory' | 'attention' | 'executive' | 'limbic';

export interface ThalamicRoutingInput {
  streams?: Partial<Record<SensoryStream, number>>;
  corticalFeedback?: Partial<Record<SensoryStream, number>>;
  arousal01?: number;
  trnDrive01?: number;
  conflict01?: number;
  tick?: number;
}

export interface ThalamicNucleusFrame {
  nucleus: ThalamicNucleus;
  order: 'first' | 'higher' | 'inhibitory';
  drive01: number;
  inhibition01: number;
  relay01: number;
  target: string;
}

export interface ThalamicRoutingFrame {
  version: 1;
  tick: number;
  nuclei: ThalamicNucleusFrame[];
  trn01: number;
  relayed: Record<SensoryStream, number>;
  totalRelay01: number;
  reason: string[];
}

export interface ThalamicRoutingState {
  version: 1;
  cycles: number;
  meanRelay01: number;
  lastFrame: ThalamicRoutingFrame | null;
}

const clamp = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));

interface NucleusSpec {
  nucleus: ThalamicNucleus;
  order: 'first' | 'higher' | 'inhibitory';
  stream: SensoryStream | null;
  target: string;
  trnSensitivity: number;
  feedbackGain: number;
}

const NUCLEI: ReadonlyArray<NucleusSpec> = [
  { nucleus: 'LGN', order: 'first', stream: 'visual', target: 'V1', trnSensitivity: 0.8, feedbackGain: 0.35 },
  { nucleus: 'MGN', order: 'first', stream: 'auditory', target: 'A1', trnSensitivity: 0.8, feedbackGain: 0.35 },
  { nucleus: 'VPL', order: 'first', stream: 'somatosensory', target: 'S1-body', trnSensitivity: 0.75, feedbackGain: 0.3 },
  { nucleus: 'VPM', order: 'first', stream: 'somatosensory', target: 'S1-face', trnSensitivity: 0.75, feedbackGain: 0.3 },
  { nucleus: 'pulvinar', order: 'higher', stream: 'attention', target: 'PPC', trnSensitivity: 0.4, feedbackGain: 0.5 },
  { nucleus: 'MD', order: 'higher', stream: 'executive', target: 'PFC', trnSensitivity: 0.35, feedbackGain: 0.55 },
  { nucleus: 'anterior', order: 'higher', stream: 'limbic', target: 'PCC', trnSensitivity: 0.4, feedbackGain: 0.5 },
  { nucleus: 'TRN', order: 'inhibitory', stream: null, target: 'thalamus', trnSensitivity: 0, feedbackGain: 0 },
];

const STREAMS: ReadonlyArray<SensoryStream> = ['visual', 'auditory', 'somatosensory', 'attention', 'executive', 'limbic'];

export const defaultThalamicRoutingState = (): ThalamicRoutingState => ({
  version: 1,
  cycles: 0,
  meanRelay01: 0.5,
  lastFrame: null,
});

export class ThalamicNucleusRouter {
  private state: ThalamicRoutingState = defaultThalamicRoutingState();

  restore(raw?: Partial<ThalamicRoutingState> | null): void {
    const d = defaultThalamicRoutingState();
    const r = raw ?? {};
    this.state = {
      version: 1,
      cycles: Math.max(0, Math.floor(r.cycles ?? 0)),
      meanRelay01: clamp(r.meanRelay01 ?? d.meanRelay01),
      lastFrame: r.lastFrame ? structuredClone(r.lastFrame) : null,
    };
  }

  snapshot(): ThalamicRoutingState {
    return structuredClone(this.state);
  }

  route(input: ThalamicRoutingInput = {}): ThalamicRoutingFrame {
    const tick = Math.max(0, Math.floor(input.tick ?? 0));
    const arousal = clamp(input.arousal01 ?? 0.5);
    const conflict = clamp(input.conflict01 ?? 0);
    const trn = clamp((input.trnDrive01 ?? 0) * 0.55 + conflict * 0.4 + 0.08);
    const streams = input.streams ?? {};
    const feedback = input.corticalFeedback ?? {};

    // First-order relays share the somatosensory stream; higher-order relays
    // depend more on arousal and cortical feedback.
    const soma = clamp(streams.somatosensory ?? 0);
    const streamValue = (stream: SensoryStream): number => {
      if (stream === 'somatosensory') return soma;
      return clamp(streams[stream] ?? 0);
    };

    const relayed = Object.fromEntries(STREAMS.map((s) => [s, 0])) as Record<SensoryStream, number>;
    const nuclei: ThalamicNucleusFrame[] = NUCLEI.map((spec) => {
      if (spec.order === 'inhibitory') {
        return { nucleus: spec.nucleus, order: spec.order, drive01: trn, inhibition01: 0, relay01: trn, target: spec.target };
      }
      const base = streamValue(spec.stream as SensoryStream);
      const fb = clamp(feedback[spec.stream as SensoryStream] ?? 0);
      const split = spec.nucleus === 'VPL' ? 0.62 : spec.nucleus === 'VPM' ? 0.38 : 1;
      const arousalGain = spec.order === 'higher' ? 0.4 + arousal * 0.6 : 0.55 + arousal * 0.45;
      const drive = clamp(base * split * arousalGain + fb * spec.feedbackGain);
      const inhibition = clamp(trn * spec.trnSensitivity);
      const relay = clamp(drive * (1 - inhibition * 0.85));
      if (spec.stream) relayed[spec.stream] = clamp(relayed[spec.stream] + relay);
      return { nucleus: spec.nucleus, order: spec.order, drive01: drive, inhibition01: inhibition, relay01: relay, target: spec.target };
    });

    const relayNuclei = nuclei.filter((n) => n.order !== 'inhibitory');
    const totalRelay = relayNuclei.length ? relayNuclei.reduce((s, n) => s + n.relay01, 0) / relayNuclei.length : 0;

    const reason: string[] = [];
    if (trn > 0.6) reason.push('trn-inhibition-high');
    if (arousal > 0.7) reason.push('high-arousal-relay');
    else if (arousal < 0.3) reason.push('low-arousal-relay');
    if (totalRelay > 0.6) reason.push('broad-thalamic-relay');
    if (!reason.length) reason.push('thalamic-relay-steady');

    this.state.cycles += 1;
    this.state.meanRelay01 = clamp(this.state.meanRelay01 * 0.95 + totalRelay * 0.05);

    const frame: ThalamicRoutingFrame = {
      version: 1,
      tick,
      nuclei,
      trn01: trn,
      relayed,
      totalRelay01: totalRelay,
      reason,
    };
    this.state.lastFrame = frame;
    return structuredClone(frame);
  }
}
