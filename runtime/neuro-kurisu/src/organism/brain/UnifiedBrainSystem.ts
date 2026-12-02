/**
 * Unified structural brain layer.
 *
 * This composes the nucleus/projection-level substrates that were previously
 * missing from the organism: neuromodulatory projections, thalamic nuclei,
 * hypothalamic nuclei + autonomic effectors, basal-ganglia nuclei,
 * interoceptive efferent control and the cortical area graph.
 *
 * It owns no capability that already has a canonical scalar owner. Instead it
 * consumes the existing scalar signals (P64 signals, thalamic arousal,
 * homeostasis) and produces the structural, nucleus-resolved frame plus the
 * cross-system coupling that makes them one brain rather than separate silos.
 *
 * Computational analogue only. No claim of subjective consciousness.
 */
import { NeuromodulatorProjectionGraph, type ProjectionFrame, type ProjectionState } from './NeuromodulatorProjectionGraph.ts';
import { ThalamicNucleusRouter, type ThalamicRoutingFrame, type ThalamicRoutingState, type SensoryStream } from './ThalamicNucleusRouter.ts';
import { HypothalamicNucleusDrives, type HypothalamicDriveFrame, type HypothalamicDriveState } from './HypothalamicNucleusDrives.ts';
import { BasalGangliaNucleusDynamics, type BGNucleusFrame, type BGNucleusState, type BGNucleusCandidate } from './BasalGangliaNucleusDynamics.ts';
import { InteroceptiveEfferentLoop, type InteroceptiveEfferentFrame, type InteroceptiveEfferentState } from './InteroceptiveEfferentLoop.ts';
import { CorticalAreaGraph, type CorticalAreaFrame, type CorticalAreaState, type CorticalArea } from './CorticalAreaGraph.ts';

export interface UnifiedBrainCandidate {
  action: string;
  score: number;
  predictedUtility?: number;
  confidence01?: number;
}

export interface UnifiedBrainInput {
  tick: number;
  dtMs?: number;
  dopamine01?: number;
  norepinephrine01?: number;
  acetylcholine01?: number;
  serotonin01?: number;
  rewardPredictionError01?: number;
  novelty01?: number;
  uncertainty01?: number;
  socialNeed01?: number;
  bodyEnergy01?: number;
  thermal01?: number;
  cognitiveLoad01?: number;
  sleepPressure01?: number;
  osmolarity01?: number;
  circadianPhase01?: number;
  conflict01?: number;
  arousal01?: number;
  trnDrive01?: number;
  streams?: Partial<Record<SensoryStream, number>>;
  corticalFeedback?: Partial<Record<SensoryStream, number>>;
  interoceptivePredictionError01?: number;
  interoceptiveSalience01?: number;
  allostaticLoad01?: number;
  candidates?: UnifiedBrainCandidate[];
  corticalActivations?: Partial<Record<CorticalArea, number>>;
}

export interface UnifiedBrainCoupling {
  dopaminergicSelection01: number;
  noradrenergicArousal01: number;
  autonomicInteroception01: number;
  insulaToHypothalamus01: number;
  corticalIntegration01: number;
  allostaticNeuromodulation01: number;
}

export interface UnifiedBrainFrame {
  version: 1;
  tick: number;
  neuromodulation: ProjectionFrame;
  thalamicNuclei: ThalamicRoutingFrame;
  hypothalamicNuclei: HypothalamicDriveFrame;
  basalGangliaNuclei: BGNucleusFrame;
  interoceptiveEfferent: InteroceptiveEfferentFrame;
  corticalAreas: CorticalAreaFrame;
  coupling: UnifiedBrainCoupling;
  reason: string[];
}

export interface UnifiedBrainState {
  version: 1;
  ticks: number;
  neuromodulation: ProjectionState;
  thalamicNuclei: ThalamicRoutingState;
  hypothalamicNuclei: HypothalamicDriveState;
  basalGangliaNuclei: BGNucleusState;
  interoceptiveEfferent: InteroceptiveEfferentState;
  corticalAreas: CorticalAreaState;
  lastFrame: UnifiedBrainFrame | null;
}

const clamp = (x: number) => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));

export class UnifiedBrainSystem {
  private readonly neuromodulation = new NeuromodulatorProjectionGraph();
  private readonly thalamicNuclei = new ThalamicNucleusRouter();
  private readonly hypothalamicNuclei = new HypothalamicNucleusDrives();
  private readonly basalGangliaNuclei = new BasalGangliaNucleusDynamics();
  private readonly interoceptiveEfferent = new InteroceptiveEfferentLoop();
  private readonly corticalAreas = new CorticalAreaGraph();
  private ticks = 0;
  private lastFrame: UnifiedBrainFrame | null = null;

  restore(raw?: Partial<UnifiedBrainState> | null): void {
    const r = raw ?? {};
    this.neuromodulation.restore(r.neuromodulation);
    this.thalamicNuclei.restore(r.thalamicNuclei);
    this.hypothalamicNuclei.restore(r.hypothalamicNuclei);
    this.basalGangliaNuclei.restore(r.basalGangliaNuclei);
    this.interoceptiveEfferent.restore(r.interoceptiveEfferent);
    this.corticalAreas.restore(r.corticalAreas);
    this.ticks = Math.max(0, Math.floor(r.ticks ?? 0));
    this.lastFrame = r.lastFrame ? structuredClone(r.lastFrame) : null;
  }

  snapshot(): UnifiedBrainState {
    return {
      version: 1,
      ticks: this.ticks,
      neuromodulation: this.neuromodulation.snapshot(),
      thalamicNuclei: this.thalamicNuclei.snapshot(),
      hypothalamicNuclei: this.hypothalamicNuclei.snapshot(),
      basalGangliaNuclei: this.basalGangliaNuclei.snapshot(),
      interoceptiveEfferent: this.interoceptiveEfferent.snapshot(),
      corticalAreas: this.corticalAreas.snapshot(),
      lastFrame: this.lastFrame ? structuredClone(this.lastFrame) : null,
    };
  }

  tick(input: UnifiedBrainInput): UnifiedBrainFrame {
    const rawTick = input.tick ?? 0;
    const previousTick = this.lastFrame && Number.isFinite(this.lastFrame.tick)
      ? Math.max(0, Math.floor(this.lastFrame.tick))
      : 0;
    const tick = Number.isFinite(rawTick) ? Math.max(0, Math.floor(rawTick)) : previousTick;
    const rawDtMs = input.dtMs ?? 50;
    const dtMs = Number.isFinite(rawDtMs) ? Math.max(1, Math.min(5000, rawDtMs)) : 50;
    const novelty = clamp(input.novelty01 ?? 0.3);
    const uncertainty = clamp(input.uncertainty01 ?? 0.3);
    const conflict = clamp(input.conflict01 ?? 0.2);
    const energy = clamp(input.bodyEnergy01 ?? 0.7);
    const thermal = clamp(input.thermal01 ?? 0.2);
    const social = clamp(input.socialNeed01 ?? 0.2);

    const dopamine = clamp(input.dopamine01 ?? 0.5);
    const norepinephrine = clamp(input.norepinephrine01 ?? 0.42);
    const acetylcholine = clamp(input.acetylcholine01 ?? 0.55);
    const serotonin = clamp(input.serotonin01 ?? 0.58);
    const rpe = clamp(input.rewardPredictionError01 ?? uncertainty);

    // Hypothalamic nuclei and the efferent interoceptive loop run first so
    // their autonomic output can modulate the ascending neuromodulatory
    // systems on the same tick. This closes the loop instead of leaving
    // interoception as a parallel, read-only silo.
    const hypothalamicNuclei = this.hypothalamicNuclei.tick({
      tick,
      energy01: energy,
      thermal01: thermal,
      osmolarity01: input.osmolarity01,
      stress01: clamp(conflict * 0.6 + uncertainty * 0.4),
      sleepPressure01: input.sleepPressure01,
      circadianPhase01: input.circadianPhase01,
      socialNeed01: social,
    });

    const interoceptiveEfferent = this.interoceptiveEfferent.step({
      tick,
      predictionError01: clamp(input.interoceptivePredictionError01 ?? uncertainty),
      salience01: clamp(input.interoceptiveSalience01 ?? Math.max(uncertainty, conflict)),
      allostaticLoad01: clamp(input.allostaticLoad01 ?? clamp((1 - energy) * 0.6 + thermal * 0.4)),
      energy01: energy,
      thermal01: thermal,
    });

    const allostaticLoad = clamp(input.allostaticLoad01 ?? clamp((1 - energy) * 0.6 + thermal * 0.4));
    const sympathetic = clamp(
      hypothalamicNuclei.autonomic.sympathetic01 * 0.65 + interoceptiveEfferent.efferentSympathetic01 * 0.35,
    );
    const parasympathetic = clamp(
      hypothalamicNuclei.autonomic.parasympathetic01 * 0.65 + interoceptiveEfferent.efferentParasympathetic01 * 0.35,
    );
    const autonomicStress = clamp(
      allostaticLoad * 0.45 + sympathetic * 0.35 + interoceptiveEfferent.acc01 * 0.2,
    );

    const neuromodulation = this.neuromodulation.update(
      {
        // Allostatic stress raises noradrenergic tone and suppresses
        // serotonergic tone; parasympathetic recovery reverses both.
        dopamine: {
          tonic01: clamp(dopamine - (1 - energy) * 0.08 - autonomicStress * 0.06 + parasympathetic * 0.05),
          phasic01: rpe,
        },
        norepinephrine: {
          tonic01: clamp(norepinephrine + autonomicStress * 0.22 - parasympathetic * 0.08),
          phasic01: clamp(uncertainty * 0.6 + novelty * 0.3 + interoceptiveEfferent.loopError01 * 0.25),
        },
        acetylcholine: {
          tonic01: clamp(
            acetylcholine +
              clamp(input.interoceptiveSalience01 ?? Math.max(uncertainty, conflict)) * 0.08 +
              novelty * 0.04,
          ),
          phasic01: novelty,
        },
        serotonin: {
          tonic01: clamp(serotonin - autonomicStress * 0.18 + parasympathetic * 0.1),
          phasic01: 0,
        },
      },
      dtMs,
    );

    const arousal = clamp(input.arousal01 ?? neuromodulation.targetGain.thalamus);
    const thalamicNuclei = this.thalamicNuclei.route({
      tick,
      streams: input.streams,
      corticalFeedback: input.corticalFeedback,
      arousal01: arousal,
      trnDrive01: clamp(input.trnDrive01 ?? conflict),
      conflict01: conflict,
    });

    const bgCandidates: BGNucleusCandidate[] = (input.candidates ?? []).slice(0, 16).map((c) => ({
      action: c.action,
      corticalDrive01: clamp(c.score),
      salience01: clamp(c.predictedUtility ?? c.score),
      effort01: c.action === 'rest' ? 0.08 : c.action === 'explore' ? 0.46 : 0.28,
      conflict01: conflict,
    }));
    const basalGangliaNuclei = this.basalGangliaNuclei.select({
      tick,
      candidates: bgCandidates,
      dopamine01: clamp(dopamine * 0.6 + neuromodulation.targetGain.basalGanglia * 0.4),
      conflict01: conflict,
    });

    const corticalActivations: Partial<Record<CorticalArea, number>> = {
      V1: clamp(input.streams?.visual ?? 0),
      A1: clamp(input.streams?.auditory ?? 0),
      S1: clamp(input.streams?.somatosensory ?? 0),
      PPC: clamp(thalamicNuclei.relayed.attention ?? 0),
      insula: interoceptiveEfferent.insula01,
      ACC: interoceptiveEfferent.acc01,
      PCC: clamp(input.streams?.limbic ?? 0),
      PMC: clamp(input.streams?.executive ?? 0),
      PFC: clamp(neuromodulation.targetGain.cortex),
      ...(input.corticalActivations ?? {}),
    };
    const corticalAreas = this.corticalAreas.propagate(corticalActivations, 0.35, tick);

    const selectedRow = basalGangliaNuclei.candidates.find((c) => c.action === basalGangliaNuclei.selectedAction);
    const coupling: UnifiedBrainCoupling = {
      dopaminergicSelection01: clamp(neuromodulation.targetGain.basalGanglia * (selectedRow?.selection01 ?? 0)),
      noradrenergicArousal01: clamp(neuromodulation.targetGain.thalamus * thalamicNuclei.totalRelay01),
      autonomicInteroception01: clamp(hypothalamicNuclei.autonomic.sympathetic01 * interoceptiveEfferent.acc01),
      insulaToHypothalamus01: clamp(interoceptiveEfferent.insula01 * hypothalamicNuclei.nuclei.PVN),
      corticalIntegration01: corticalAreas.integrationIndex01,
      allostaticNeuromodulation01: clamp(autonomicStress * neuromodulation.channels.norepinephrine.tonic01),
    };

    const reason: string[] = [
      ...neuromodulation.reason.slice(0, 2),
      ...thalamicNuclei.reason.slice(0, 1),
      ...hypothalamicNuclei.reason.slice(0, 1),
      ...basalGangliaNuclei.reason.slice(0, 1),
      ...interoceptiveEfferent.reason.slice(0, 1),
      ...corticalAreas.reason.slice(0, 1),
    ];
    if (autonomicStress > 0.6) reason.push('allostatic-neuromodulation');

    this.ticks += 1;
    const frame: UnifiedBrainFrame = {
      version: 1,
      tick,
      neuromodulation,
      thalamicNuclei,
      hypothalamicNuclei,
      basalGangliaNuclei,
      interoceptiveEfferent,
      corticalAreas,
      coupling,
      reason,
    };
    this.lastFrame = frame;
    return structuredClone(frame);
  }
}
