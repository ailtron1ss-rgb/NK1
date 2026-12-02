/**
 * Nuclei-level hypothalamic drive pathways and autonomic effector model.
 *
 * The scalar `HypothalamicHomeostasisController` owns allostatic load and
 * resource caps. This module adds the two structural capabilities the atlas
 * lists as missing: named hypothalamic nuclei with distinct drive pathways and
 * an autonomic effector model (sympathetic/parasympathetic tone mapped to
 * heart rate, respiration, pupil, sweat and skin temperature).
 *
 * Computational analogue only; the numeric mappings are monotone control
 * heuristics, not physiological measurements.
 */
export type HypothalamicNucleus = 'PVN' | 'SON' | 'ARC' | 'LH' | 'VMH' | 'DMH' | 'SCN';

export interface HypothalamicDriveInput {
  energy01?: number;
  osmolarity01?: number;
  thermal01?: number;
  stress01?: number;
  sleepPressure01?: number;
  circadianPhase01?: number;
  socialNeed01?: number;
  tick?: number;
}

export interface AutonomicFrame {
  sympathetic01: number;
  parasympathetic01: number;
  heartRateBpm: number;
  respirationBpm: number;
  pupil01: number;
  sweat01: number;
  skinTemp01: number;
}

export interface HypothalamicDriveFrame {
  version: 1;
  tick: number;
  nuclei: Record<HypothalamicNucleus, number>;
  autonomic: AutonomicFrame;
  reason: string[];
}

export interface HypothalamicDriveState {
  version: 1;
  ticks: number;
  meanSympathetic01: number;
  meanParasympathetic01: number;
  lastFrame: HypothalamicDriveFrame | null;
}

const clamp = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
const range = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(x) ? x : lo));

export const defaultHypothalamicDriveState = (): HypothalamicDriveState => ({
  version: 1,
  ticks: 0,
  meanSympathetic01: 0.45,
  meanParasympathetic01: 0.5,
  lastFrame: null,
});

export class HypothalamicNucleusDrives {
  private state: HypothalamicDriveState = defaultHypothalamicDriveState();

  restore(raw?: Partial<HypothalamicDriveState> | null): void {
    const d = defaultHypothalamicDriveState();
    const r = raw ?? {};
    this.state = {
      version: 1,
      ticks: Math.max(0, Math.floor(r.ticks ?? 0)),
      meanSympathetic01: clamp(r.meanSympathetic01 ?? d.meanSympathetic01),
      meanParasympathetic01: clamp(r.meanParasympathetic01 ?? d.meanParasympathetic01),
      lastFrame: r.lastFrame ? structuredClone(r.lastFrame) : null,
    };
  }

  snapshot(): HypothalamicDriveState {
    return structuredClone(this.state);
  }

  tick(input: HypothalamicDriveInput = {}): HypothalamicDriveFrame {
    const tick = Math.max(0, Math.floor(input.tick ?? 0));
    const energy = clamp(input.energy01 ?? 0.7);
    const osmolarity = clamp(input.osmolarity01 ?? 0.3);
    const thermal = clamp(input.thermal01 ?? 0.2);
    const stress = clamp(input.stress01 ?? 0.2);
    const sleep = clamp(input.sleepPressure01 ?? 0.3);
    const circadian = clamp(input.circadianPhase01 ?? 0.5);
    const social = clamp(input.socialNeed01 ?? 0.2);

    const nuclei: Record<HypothalamicNucleus, number> = {
      // Paraventricular: stress/HPA axis.
      PVN: clamp(stress * 0.7 + (1 - energy) * 0.2 + thermal * 0.1),
      // Supraoptic: osmotic / fluid balance.
      SON: clamp(osmolarity * 0.85 + (1 - energy) * 0.15),
      // Arcuate: energy deficit / hunger drive.
      ARC: clamp((1 - energy) * 0.8 + sleep * 0.1 + social * 0.1),
      // Lateral: arousal and reward seeking.
      LH: clamp(energy * 0.4 + (1 - sleep) * 0.4 + social * 0.2),
      // Ventromedial: satiety.
      VMH: clamp(energy * 0.85 + (1 - thermal) * 0.15),
      // Dorsomedial: thermoregulation.
      DMH: clamp(thermal * 0.8 + stress * 0.2),
      // Suprachiasmatic: circadian pacemaker (sinusoid around phase).
      SCN: clamp(0.5 + Math.sin(circadian * Math.PI * 2) * 0.4),
    };

    const sympathetic = clamp(nuclei.PVN * 0.55 + nuclei.DMH * 0.3 + (1 - energy) * 0.15 + stress * 0.25);
    const parasympathetic = clamp((1 - stress) * 0.45 + energy * 0.3 + (1 - thermal) * 0.25);

    const autonomic: AutonomicFrame = {
      sympathetic01: sympathetic,
      parasympathetic01: parasympathetic,
      heartRateBpm: range(70 + sympathetic * 55 - parasympathetic * 20, 45, 160),
      respirationBpm: range(12 + sympathetic * 14 + (1 - energy) * 6, 8, 40),
      pupil01: clamp(0.2 + sympathetic * 0.7),
      sweat01: clamp(thermal * 0.6 + sympathetic * 0.5),
      skinTemp01: clamp(0.5 + thermal * 0.4 - parasympathetic * 0.1),
    };

    const reason: string[] = [];
    if (nuclei.PVN > 0.6) reason.push('hpa-stress-response');
    if (nuclei.SON > 0.6) reason.push('osmotic-drive');
    if (nuclei.ARC > 0.6) reason.push('energy-deficit-drive');
    if (nuclei.DMH > 0.6) reason.push('thermoregulatory-drive');
    if (sympathetic > 0.65) reason.push('sympathetic-dominance');
    else if (parasympathetic > 0.65) reason.push('parasympathetic-dominance');
    if (!reason.length) reason.push('autonomic-balance');

    this.state.ticks += 1;
    this.state.meanSympathetic01 = clamp(this.state.meanSympathetic01 * 0.95 + sympathetic * 0.05);
    this.state.meanParasympathetic01 = clamp(this.state.meanParasympathetic01 * 0.95 + parasympathetic * 0.05);

    const frame: HypothalamicDriveFrame = { version: 1, tick, nuclei, autonomic, reason };
    this.state.lastFrame = frame;
    return structuredClone(frame);
  }
}
