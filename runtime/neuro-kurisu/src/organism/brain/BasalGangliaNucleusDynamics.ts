/**
 * Explicit basal-ganglia nucleus dynamics.
 *
 * `BasalGangliaSelectionCircuit` owns the high-level direct/indirect/
 * hyperdirect selection score. This module adds the structural capability the
 * atlas lists as missing: explicit nucleus state (striatum D1/D2, GPe, GPi,
 * STN, SNr, thalamus), a dorsal/ventral striatal territory split and a
 * cortico-basal-ganglia-thalamo-cortical disinhibition loop.
 *
 * Computational analogue only; the equations are monotone control heuristics.
 */
export interface BGNucleusCandidate {
  action: string;
  corticalDrive01: number;
  salience01?: number;
  effort01?: number;
  conflict01?: number;
}

export interface BGNucleusInput {
  candidates?: BGNucleusCandidate[];
  dopamine01?: number;
  conflict01?: number;
  tick?: number;
}

export interface BGNucleusCandidateState {
  action: string;
  d1: number;
  d2: number;
  gpe: number;
  gpi: number;
  stn: number;
  snr: number;
  thalamus: number;
  selection01: number;
}

export interface BGNucleusFrame {
  version: 1;
  tick: number;
  dopamine01: number;
  striatalTerritory: { associative: number; limbic: number; sensorimotor: number };
  candidates: BGNucleusCandidateState[];
  selectedAction: string | null;
  reason: string[];
}

export interface BGNucleusState {
  version: 1;
  cycles: number;
  selections: number;
  meanSelection01: number;
  lastFrame: BGNucleusFrame | null;
}

const clamp = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));

export const defaultBGNucleusState = (): BGNucleusState => ({
  version: 1,
  cycles: 0,
  selections: 0,
  meanSelection01: 0.5,
  lastFrame: null,
});

export class BasalGangliaNucleusDynamics {
  private state: BGNucleusState = defaultBGNucleusState();

  restore(raw?: Partial<BGNucleusState> | null): void {
    const d = defaultBGNucleusState();
    const r = raw ?? {};
    this.state = {
      version: 1,
      cycles: Math.max(0, Math.floor(r.cycles ?? 0)),
      selections: Math.max(0, Math.floor(r.selections ?? 0)),
      meanSelection01: clamp(r.meanSelection01 ?? d.meanSelection01),
      lastFrame: r.lastFrame ? structuredClone(r.lastFrame) : null,
    };
  }

  snapshot(): BGNucleusState {
    return structuredClone(this.state);
  }

  select(input: BGNucleusInput = {}): BGNucleusFrame {
    const tick = Math.max(0, Math.floor(input.tick ?? 0));
    const dopamine = clamp(input.dopamine01 ?? 0.5);
    const conflict = clamp(input.conflict01 ?? 0);
    const candidates = (input.candidates ?? []).slice(0, 16);

    const rows: BGNucleusCandidateState[] = candidates.map((candidate) => {
      const drive = clamp(candidate.corticalDrive01);
      const salience = clamp(candidate.salience01 ?? drive);
      const effort = clamp(candidate.effort01 ?? 0.3);
      const localConflict = clamp(candidate.conflict01 ?? conflict);

      // D1 (direct / go) is facilitated by dopamine; D2 (indirect / no-go)
      // is disinhibited when dopamine is low.
      const d1 = clamp(drive * (0.6 + 0.4 * dopamine) + salience * 0.2);
      const d2 = clamp(drive * (0.6 + 0.4 * (1 - dopamine)) + effort * 0.25 + localConflict * 0.3);
      // GPe is inhibited by D2 striatum.
      const gpe = clamp(1 - d2 * 0.8);
      // STN is conflict/urgency driven.
      const stn = clamp(localConflict * 0.7 + 0.2);
      // GPi integrates STN excitation, D2 inhibition and GPe disinhibition.
      const gpi = clamp(stn * 0.6 + d2 * 0.5 - gpe * 0.3 + 0.2);
      const snr = gpi;
      // Thalamus is released from tonic GPi/SNr inhibition; D1 adds drive.
      const thalamus = clamp(drive * 0.8 - gpi * 0.6 - snr * 0.2 + d1 * 0.4 + 0.1);
      return {
        action: String(candidate.action),
        d1,
        d2,
        gpe,
        gpi,
        stn,
        snr,
        thalamus,
        selection01: thalamus,
      };
    });

    const sorted = [...rows].sort((a, b) => b.selection01 - a.selection01);
    const selected = sorted[0]?.action ?? null;
    const meanSelection = rows.length ? rows.reduce((s, r) => s + r.selection01, 0) / rows.length : 0;

    const associative = rows.length ? rows.reduce((s, r) => s + (r.d1 + r.d2) / 2, 0) / rows.length : 0;
    const limbic = rows.length ? rows.reduce((s, r) => s + r.d1, 0) / rows.length : 0;
    const sensorimotor = rows.length ? rows.reduce((s, r) => s + r.gpi, 0) / rows.length : 0;

    const reason: string[] = [];
    if (dopamine > 0.65) reason.push('dopaminergic-go-bias');
    else if (dopamine < 0.35) reason.push('low-dopamine-no-go-bias');
    if (conflict > 0.6) reason.push('stn-hyperdirect-urgency');
    if (selected) reason.push('nucleus-disinhibition-selection');
    if (!reason.length) reason.push('basal-ganglia-balanced');

    this.state.cycles += 1;
    if (selected) this.state.selections += 1;
    this.state.meanSelection01 = clamp(this.state.meanSelection01 * 0.95 + meanSelection * 0.05);

    const frame: BGNucleusFrame = {
      version: 1,
      tick,
      dopamine01: dopamine,
      striatalTerritory: { associative, limbic, sensorimotor },
      candidates: rows,
      selectedAction: selected,
      reason,
    };
    this.state.lastFrame = frame;
    return structuredClone(frame);
  }
}
