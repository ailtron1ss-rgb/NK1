/**
 * Explicit cortical area graph with laminar feedforward/feedback propagation.
 *
 * The atlas lists "explicit cortical area graph" and "laminar dynamics" as
 * missing. This module provides a small, principled hierarchy: sensory areas
 * feed forward to association and executive areas (targeting the granular
 * layer L4), and higher areas send feedback to lower areas (targeting
 * supragranular/infragranular layers L2/3 and L5/6). It is a computational
 * analogue, not a 360-area atlas or a biological cell-type model.
 */
export type CorticalArea = 'V1' | 'A1' | 'S1' | 'PPC' | 'insula' | 'PMC' | 'ACC' | 'PFC' | 'PCC';
export type LaminarProfile = 'sensory' | 'association' | 'executive' | 'limbic';

export interface CorticalAreaNode {
  id: CorticalArea;
  level: number;
  profile: LaminarProfile;
}

export interface CorticalAreaFrame {
  version: 1;
  tick: number;
  areas: Record<CorticalArea, number>;
  integrationIndex01: number;
  feedforward01: number;
  feedback01: number;
  reason: string[];
}

export interface CorticalAreaState {
  version: 1;
  cycles: number;
  meanIntegration01: number;
  lastFrame: CorticalAreaFrame | null;
}

const clamp = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));

const AREAS: ReadonlyArray<CorticalAreaNode> = [
  { id: 'V1', level: 1, profile: 'sensory' },
  { id: 'A1', level: 1, profile: 'sensory' },
  { id: 'S1', level: 1, profile: 'sensory' },
  { id: 'PPC', level: 2, profile: 'association' },
  { id: 'insula', level: 2, profile: 'association' },
  { id: 'PMC', level: 3, profile: 'executive' },
  { id: 'ACC', level: 3, profile: 'limbic' },
  { id: 'PCC', level: 3, profile: 'limbic' },
  { id: 'PFC', level: 4, profile: 'executive' },
];

const AREA_IDS: ReadonlyArray<CorticalArea> = AREAS.map((a) => a.id);

// [from, to] feedforward edges (lower -> higher).
const FEEDFORWARD: ReadonlyArray<readonly [CorticalArea, CorticalArea]> = [
  ['V1', 'PPC'],
  ['A1', 'PPC'],
  ['S1', 'PPC'],
  ['PPC', 'PMC'],
  ['PPC', 'PFC'],
  ['insula', 'ACC'],
  ['insula', 'PFC'],
  ['ACC', 'PFC'],
  ['PCC', 'PFC'],
];

// [from, to] feedback edges (higher -> lower).
const FEEDBACK: ReadonlyArray<readonly [CorticalArea, CorticalArea]> = [
  ['PFC', 'PPC'],
  ['PFC', 'PMC'],
  ['PFC', 'insula'],
  ['ACC', 'insula'],
  ['PMC', 'PPC'],
  ['PPC', 'V1'],
  ['PPC', 'A1'],
  ['PPC', 'S1'],
];

export const defaultCorticalAreaState = (): CorticalAreaState => ({
  version: 1,
  cycles: 0,
  meanIntegration01: 0.5,
  lastFrame: null,
});

export class CorticalAreaGraph {
  private state: CorticalAreaState = defaultCorticalAreaState();

  restore(raw?: Partial<CorticalAreaState> | null): void {
    const d = defaultCorticalAreaState();
    const r = raw ?? {};
    this.state = {
      version: 1,
      cycles: Math.max(0, Math.floor(r.cycles ?? 0)),
      meanIntegration01: clamp(r.meanIntegration01 ?? d.meanIntegration01),
      lastFrame: r.lastFrame ? structuredClone(r.lastFrame) : null,
    };
  }

  snapshot(): CorticalAreaState {
    return structuredClone(this.state);
  }

  nodes(): ReadonlyArray<CorticalAreaNode> {
    return AREAS.map((a) => ({ ...a }));
  }

  propagate(activations: Partial<Record<CorticalArea, number>> = {}, feedbackGain = 0.35, tick = 0, steps = 3): CorticalAreaFrame {
    const input = Object.fromEntries(AREA_IDS.map((id) => [id, clamp(activations[id] ?? 0)])) as Record<CorticalArea, number>;
    let state: Record<CorticalArea, number> = { ...input };
    let feedforward01 = 0;
    let feedback01 = 0;

    // Multi-hop propagation so feedback can travel down the hierarchy (for
    // example PFC -> PPC -> V1) instead of a single edge only.
    const iterations = Math.max(1, Math.min(8, Math.floor(steps)));
    for (let step = 0; step < iterations; step += 1) {
      const next: Record<CorticalArea, number> = { ...state };
      let ffSum = 0;
      let fbSum = 0;
      // L4-targeted feedforward sweep.
      for (const [from, to] of FEEDFORWARD) {
        const add = state[from] * 0.5;
        next[to] = clamp(next[to] + add);
        ffSum += add;
      }
      // L2/3 + L5/6-targeted feedback sweep.
      for (const [from, to] of FEEDBACK) {
        const add = state[from] * feedbackGain;
        next[to] = clamp(next[to] + add);
        fbSum += add;
      }
      state = next;
      if (step === 0) {
        feedforward01 = clamp(ffSum / FEEDFORWARD.length);
        feedback01 = clamp(fbSum / FEEDBACK.length);
      }
    }

    const areas = state;

    // Integration index weights higher-level areas more, so distributed
    // hierarchical integration raises it above isolated sensory drive.
    const weighted = AREAS.reduce((sum, node) => sum + areas[node.id] * node.level, 0);
    const weightTotal = AREAS.reduce((sum, node) => sum + node.level, 0);
    const integrationIndex = clamp(weighted / Math.max(1, weightTotal));

    const reason: string[] = [];
    if (integrationIndex > 0.5) reason.push('hierarchical-integration');
    if (feedforward01 > feedback01) reason.push('feedforward-dominant');
    else if (feedback01 > feedforward01) reason.push('feedback-dominant');
    if (!reason.length) reason.push('cortical-area-steady');

    this.state.cycles += 1;
    this.state.meanIntegration01 = clamp(this.state.meanIntegration01 * 0.95 + integrationIndex * 0.05);

    const frame: CorticalAreaFrame = {
      version: 1,
      tick: Math.max(0, Math.floor(tick)),
      areas,
      integrationIndex01: integrationIndex,
      feedforward01,
      feedback01,
      reason,
    };
    this.state.lastFrame = frame;
    return structuredClone(frame);
  }
}
