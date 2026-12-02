import assert from 'node:assert/strict';

import { NeuromodulatorProjectionGraph } from '../src/organism/brain/NeuromodulatorProjectionGraph.ts';
import { ThalamicNucleusRouter } from '../src/organism/brain/ThalamicNucleusRouter.ts';
import { HypothalamicNucleusDrives } from '../src/organism/brain/HypothalamicNucleusDrives.ts';
import { BasalGangliaNucleusDynamics } from '../src/organism/brain/BasalGangliaNucleusDynamics.ts';
import { InteroceptiveEfferentLoop } from '../src/organism/brain/InteroceptiveEfferentLoop.ts';
import { CorticalAreaGraph } from '../src/organism/brain/CorticalAreaGraph.ts';
import { UnifiedBrainSystem } from '../src/organism/brain/UnifiedBrainSystem.ts';
import { ArtificialBrainAtlas } from '../src/organism/system/ArtificialBrainAtlas.ts';
import { CognitiveKernelCoordinator } from '../src/organism/core/CognitiveKernelCoordinator.ts';
import { P61IntegratedMindKernel } from '../src/organism/cognition/P61IntegratedMindKernel.ts';
import { P64IntegratedOrganismDynamics } from '../src/organism/cognition/P64IntegratedOrganismDynamics.ts';
import { OrganismCore } from '../src/organism/core/OrganismCore.ts';
import { MemoryStateStore } from '../src/organism/persistence/MemoryStateStore.ts';

const within01 = (x) => assert.ok(Number.isFinite(x) && x >= 0 && x <= 1, `expected [0,1], got ${x}`);

// 1. Neuromodulatory projection graph: phasic burst, target specificity,
// slow release and deterministic restore.
{
  const graph = new NeuromodulatorProjectionGraph();
  const burst = graph.update({ dopamine: { tonic01: 0.6, phasic01: 0.95 } }, 200);
  assert.ok(burst.channels.dopamine.phasic01 > 0.6, 'phasic dopamine should burst under a large reward-prediction error');
  assert.ok(burst.reason.includes('dopamine-phasic-burst'));
  assert.ok(burst.targetGain.basalGanglia > burst.targetGain.thalamus, 'dopamine should project more strongly to basal ganglia than thalamus');
  const peak = burst.channels.dopamine.phasic01;
  const released = graph.update({ dopamine: { tonic01: 0.6, phasic01: 0 } }, 60);
  assert.ok(released.channels.dopamine.phasic01 > 0 && released.channels.dopamine.phasic01 < peak, 'phasic component should decay slowly, not snap to zero');
  const snap = graph.snapshot();
  const restored = new NeuromodulatorProjectionGraph();
  restored.restore(snap);
  const a = restored.update({ norepinephrine: { tonic01: 0.7, phasic01: 0.2 } }, 50);
  const b = graph.update({ norepinephrine: { tonic01: 0.7, phasic01: 0.2 } }, 50);
  assert.deepEqual(a.targetGain, b.targetGain, 'restore must reproduce identical dynamics');
}

// 2. Thalamic nuclei: TRN inhibition and first- vs higher-order relay.
{
  const router = new ThalamicNucleusRouter();
  const open = router.route({ streams: { visual: 0.9, executive: 0.9 }, arousal01: 0.8, trnDrive01: 0 });
  const closed = router.route({ streams: { visual: 0.9, executive: 0.9 }, arousal01: 0.8, trnDrive01: 1, conflict01: 1 });
  const lgnOpen = open.nuclei.find((n) => n.nucleus === 'LGN');
  const lgnClosed = closed.nuclei.find((n) => n.nucleus === 'LGN');
  const mdOpen = open.nuclei.find((n) => n.nucleus === 'MD');
  const mdClosed = closed.nuclei.find((n) => n.nucleus === 'MD');
  assert.ok(lgnOpen.relay01 > lgnClosed.relay01, 'TRN inhibition should reduce first-order relay');
  const lgnDrop = lgnOpen.relay01 - lgnClosed.relay01;
  const mdDrop = mdOpen.relay01 - mdClosed.relay01;
  assert.ok(mdDrop <= lgnDrop + 1e-9, 'higher-order nuclei should be less TRN-sensitive than first-order nuclei');
  assert.ok(open.relayed.visual > 0);
  within01(closed.trn01);
}

// 3. Hypothalamic nuclei + autonomic effectors.
{
  const hypo = new HypothalamicNucleusDrives();
  const stress = hypo.tick({ energy01: 0.3, thermal01: 0.8, stress01: 0.9, osmolarity01: 0.8 });
  const calm = hypo.tick({ energy01: 0.95, thermal01: 0.1, stress01: 0.05, osmolarity01: 0.2 });
  assert.ok(stress.nuclei.PVN > calm.nuclei.PVN, 'stress should raise PVN drive');
  assert.ok(stress.nuclei.SON > calm.nuclei.SON, 'osmolarity should raise SON drive');
  assert.ok(stress.autonomic.sympathetic01 > calm.autonomic.sympathetic01);
  assert.ok(stress.autonomic.heartRateBpm > calm.autonomic.heartRateBpm, 'sympathetic dominance should raise heart rate');
  for (const key of ['PVN', 'SON', 'ARC', 'LH', 'VMH', 'DMH', 'SCN']) assert.ok(key in stress.nuclei);
}

// 4. Basal-ganglia nucleus dynamics: dopamine-gated selection and STN urgency.
{
  const bg = new BasalGangliaNucleusDynamics();
  const candidates = [
    { action: 'explore', corticalDrive01: 0.8, effort01: 0.4 },
    { action: 'rest', corticalDrive01: 0.25, effort01: 0.05 },
  ];
  const highDa = bg.select({ candidates, dopamine01: 0.9, conflict01: 0.2 });
  const lowDa = bg.select({ candidates, dopamine01: 0.1, conflict01: 0.2 });
  assert.equal(highDa.selectedAction, 'explore', 'high dopamine should disinhibit the higher-drive action');
  const exploreHigh = highDa.candidates.find((c) => c.action === 'explore');
  const exploreLow = lowDa.candidates.find((c) => c.action === 'explore');
  assert.ok(exploreHigh.d1 > exploreLow.d1, 'D1 (direct) drive should scale with dopamine');
  assert.ok(exploreLow.d2 > exploreHigh.d2, 'D2 (indirect) drive should rise when dopamine is low');
  const urgent = bg.select({ candidates, dopamine01: 0.5, conflict01: 0.95 });
  assert.ok(urgent.candidates[0].stn >= highDa.candidates[0].stn, 'conflict should raise STN urgency');
  for (const key of ['associative', 'limbic', 'sensorimotor']) within01(highDa.striatalTerritory[key]);
}

// 5. Interoceptive efferent loop: insula -> ACC -> autonomic command.
{
  const loop = new InteroceptiveEfferentLoop();
  const distressed = loop.step({ predictionError01: 0.9, salience01: 0.9, allostaticLoad01: 0.8, energy01: 0.4, thermal01: 0.7 });
  const calm = loop.step({ predictionError01: 0.05, salience01: 0.1, allostaticLoad01: 0.1, energy01: 0.9, thermal01: 0.1 });
  assert.ok(distressed.acc01 > calm.acc01, 'ACC control signal should follow insula/allostatic load');
  assert.ok(distressed.efferentSympathetic01 > distressed.efferentParasympathetic01, 'distress should favour sympathetic efferent command');
  assert.ok(calm.efferentParasympathetic01 > calm.efferentSympathetic01, 'calm should favour parasympathetic efferent command');
  within01(distressed.loopError01);
}

// 6. Cortical area graph: feedforward and feedback propagation.
{
  const cortex = new CorticalAreaGraph();
  const ff = cortex.propagate({ V1: 0.8, A1: 0.6 });
  assert.ok(ff.areas.PPC > 0, 'sensory drive should feed forward into PPC');
  assert.ok(ff.feedforward01 >= 0);
  const fb = cortex.propagate({ PFC: 0.9 });
  assert.ok(fb.areas.V1 > 0, 'prefrontal activity should propagate feedback to V1');
  assert.ok(fb.feedback01 > 0);
  within01(fb.integrationIndex01);
}

// 7. Unified brain: coupled frame + deterministic snapshot/restore.
{
  const input = {
    tick: 7,
    dopamine01: 0.7,
    uncertainty01: 0.6,
    novelty01: 0.5,
    conflict01: 0.4,
    bodyEnergy01: 0.5,
    thermal01: 0.6,
    streams: { visual: 0.7, auditory: 0.5, somatosensory: 0.4, attention: 0.6, executive: 0.5, limbic: 0.3 },
    candidates: [{ action: 'explore', score: 0.75, predictedUtility: 0.7 }, { action: 'rest', score: 0.2 }],
  };
  const brain = new UnifiedBrainSystem();
  const frame = brain.tick(input);
  for (const key of ['neuromodulation', 'thalamicNuclei', 'hypothalamicNuclei', 'basalGangliaNuclei', 'interoceptiveEfferent', 'corticalAreas']) {
    assert.ok(frame[key], `unified frame missing ${key}`);
  }
  assert.ok(frame.basalGangliaNuclei.selectedAction);
  for (const key of Object.keys(frame.coupling)) within01(frame.coupling[key]);

  const snap = brain.snapshot();
  const a = brain.tick({ ...input, tick: 8 });
  const restored = new UnifiedBrainSystem();
  restored.restore(snap);
  const b = restored.tick({ ...input, tick: 8 });
  assert.deepEqual(a.coupling, b.coupling, 'snapshot/restore must reproduce identical coupling');

  const invalidTick = restored.tick({ ...input, tick: Number.NaN, dtMs: Number.NaN });
  assert.equal(invalidTick.tick, 8, 'non-finite logical tick must reuse the last finite tick');
  assert.ok(Number.isFinite(invalidTick.hypothalamicNuclei.tick));
  assert.ok(Number.isFinite(invalidTick.thalamicNuclei.tick));
  assert.equal(invalidTick.neuromodulation.dtMs, 50, 'non-finite dt must use the safe default');

  const invalidClock = restored.tick({ ...input, tick: Number.POSITIVE_INFINITY, dtMs: -100 });
  assert.equal(invalidClock.tick, 8, 'infinite logical tick must not contaminate downstream state');
  assert.equal(invalidClock.neuromodulation.dtMs, 1, 'negative dt must clamp to the minimum');

}

// 8. Atlas now credits the new structural owners and closed critical gaps.
{
  const atlas = new ArtificialBrainAtlas();
  assert.ok(atlas.get('thalamus.gateway').currentOwners.includes('ThalamicNucleusRouter'));
  assert.ok(atlas.get('basal_ganglia.selection').currentOwners.includes('BasalGangliaNucleusDynamics'));
  assert.ok(atlas.get('hypothalamus.allostasis').currentOwners.includes('HypothalamicNucleusDrives'));
  assert.ok(atlas.get('insular_interoception').currentOwners.includes('InteroceptiveEfferentLoop'));
  assert.ok(atlas.get('neuromodulation.sources').currentOwners.includes('NeuromodulatorProjectionGraph'));
  assert.ok(atlas.get('cortex.association').currentOwners.includes('CorticalAreaGraph'));
  assert.ok(atlas.implementationCoverage01() > 0.6, 'coverage should rise with the implemented structural layers');
}

// 9. Coordinator wiring: unified brain is computed on the canonical integration path.
{
  const p61 = new P61IntegratedMindKernel();
  const p64 = new P64IntegratedOrganismDynamics();
  const coordinator = new CognitiveKernelCoordinator(p61, p64);
  const p64Signals = {
    identity01: 0.8, workspace01: 0.75, metacognitive01: 0.7, predictionError01: 0.5, uncertainty01: 0.4,
    novelty01: 0.5, grounding01: 0.8, causal01: 0.75, bodyEnergy01: 0.82, thermal01: 0.1,
    cognitiveCapacity01: 0.88, memoryPressure01: 0.25, socialNeed01: 0.2, goalPressure01: 0.7,
    realityGap01: 0.15, memoryHealth01: 0.82, agency01: 0.7, externalInput: true, identityDecision: 'allow',
  };
  const candidates = [
    { action: 'explore', score: 0.72, confidence01: 0.7, predictedUtility: 0.7, source: 'world' },
    { action: 'verify', score: 0.64, confidence01: 0.76, predictedUtility: 0.68, source: 'research' },
    { action: 'rest', score: 0.2, confidence01: 0.9, predictedUtility: 0.2, source: 'body' },
  ];
  const p61Input = { tick: 1, at: Date.now(), observationId: 'unified-brain', externalInput: true, identity01: 0.8, workspace01: 0.75, metacognitive01: 0.7, predictionError01: 0.5, uncertainty01: 0.4, novelty01: 0.5, grounding01: 0.8, causal01: 0.75, bodyEnergy01: 0.82, thermal01: 0.1, cognitiveCapacity01: 0.88, memoryPressure01: 0.25, socialNeed01: 0.2, goalPressure01: 0.7, realityGap01: 0.15, memoryHealth01: 0.82, developmentalPriority01: 0.2, identityDecision: 'allow', candidates: [...candidates] };
  const result = coordinator.integrateAndArbitrate(p61Input, p64Signals, [...candidates]);
  assert.ok(result.unifiedBrain, 'coordinator must expose the unified brain frame');
  assert.ok(result.unifiedBrain.basalGangliaNuclei.selectedAction);
  for (const key of Object.keys(result.unifiedBrain.coupling)) within01(result.unifiedBrain.coupling[key]);
  const snap = coordinator.snapshot();
  assert.ok(snap.unifiedBrain, 'coordinator snapshot must include unified brain state');
  const restored = new CognitiveKernelCoordinator(new P61IntegratedMindKernel(), new P64IntegratedOrganismDynamics());
  restored.restore(snap);
  assert.equal(restored.snapshot().unifiedBrain.ticks, snap.unifiedBrain.ticks, 'coordinator restore must preserve unified brain ticks');
}

// 10. Closed loop: interoceptive/allostatic state modulates ascending
// neuromodulation on the same tick, and recovery reverses it.
{
  const calmBrain = new UnifiedBrainSystem();
  const stressBrain = new UnifiedBrainSystem();
  const shared = {
    dtMs: 100,
    streams: { visual: 0.5, auditory: 0.4, somatosensory: 0.4, attention: 0.4, executive: 0.4, limbic: 0.2 },
    candidates: [{ action: 'explore', score: 0.6 }, { action: 'rest', score: 0.3 }],
  };
  const calmInput = {
    ...shared,
    bodyEnergy01: 0.95,
    thermal01: 0.05,
    conflict01: 0.05,
    uncertainty01: 0.05,
    interoceptivePredictionError01: 0.05,
    interoceptiveSalience01: 0.1,
    allostaticLoad01: 0.05,
  };
  const stressInput = {
    ...shared,
    bodyEnergy01: 0.25,
    thermal01: 0.85,
    conflict01: 0.9,
    uncertainty01: 0.8,
    interoceptivePredictionError01: 0.9,
    interoceptiveSalience01: 0.9,
    allostaticLoad01: 0.9,
  };
  let calm;
  let stress;
  for (let i = 0; i < 8; i += 1) {
    calm = calmBrain.tick({ ...calmInput, tick: i + 1 });
    stress = stressBrain.tick({ ...stressInput, tick: i + 1 });
  }
  assert.ok(
    stress.neuromodulation.channels.norepinephrine.tonic01 > calm.neuromodulation.channels.norepinephrine.tonic01 + 0.01,
    'allostatic stress must raise noradrenergic tone',
  );
  assert.ok(
    stress.neuromodulation.channels.serotonin.tonic01 < calm.neuromodulation.channels.serotonin.tonic01 - 0.005,
    'allostatic stress must suppress serotonergic tone',
  );
  assert.ok(
    stress.neuromodulation.targetGain.thalamus > calm.neuromodulation.targetGain.thalamus,
    'interoceptive feedback must reach the thalamic gain target',
  );
  assert.ok(stress.coupling.allostaticNeuromodulation01 > calm.coupling.allostaticNeuromodulation01);
  assert.ok(stress.reason.includes('allostatic-neuromodulation'));

  const recovered = stressBrain.tick({ ...calmInput, tick: 20 });
  assert.ok(
    recovered.neuromodulation.channels.norepinephrine.tonic01 < stress.neuromodulation.channels.norepinephrine.tonic01,
    'parasympathetic recovery must lower noradrenergic tone',
  );
}

// 11. The unified brain, hypothalamic homeostasis and motor-learning loop
// survive an OrganismCore restart through the canonical persisted state.
{
  const store = new MemoryStateStore();
  const options = {
    enableLanguage: false,
    checkpointMinIntervalMs: 0,
    checkpointMaxDirtyCycles: 1,
    cycleResultMode: 'operational',
    performanceProfile: 'mobile',
  };
  const core = new OrganismCore(store, options);
  await core.init();
  for (let i = 0; i < 4; i += 1) {
    await core.observe({
      text: `unified brain persistence ${i}`,
      worldContext: { location: 'lab', facts: ['neuromodulation', 'interoception'], objects: [] },
      novelty: 0.72,
    });
  }
  const before = core.cognitiveKernelSnapshot();
  assert.ok(before.unifiedBrain?.ticks > 0, 'core must persist unified brain ticks');
  assert.ok(before.homeostasis?.ticks > 0, 'core must persist hypothalamic homeostasis');
  assert.ok(before.motorLoop?.cycles > 0, 'core must persist the motor-learning loop');

  const restoredCore = new OrganismCore(store, options);
  await restoredCore.init();
  const after = restoredCore.cognitiveKernelSnapshot();
  assert.equal(after.unifiedBrain?.ticks, before.unifiedBrain?.ticks, 'unified brain ticks must survive restart');
  assert.deepEqual(after.unifiedBrain?.neuromodulation.channels, before.unifiedBrain?.neuromodulation.channels);
  assert.equal(after.homeostasis?.ticks, before.homeostasis?.ticks, 'hypothalamic homeostasis must survive restart');
  assert.equal(after.motorLoop?.cycles, before.motorLoop?.cycles, 'motor-learning loop must survive restart');
}

console.log(JSON.stringify({ pass: 'UNIFIED_BRAIN_SUBSTRATE', verified: true, invalidTickGuard: true, dtBounds: true, closedLoop: true, persistence: true }, null, 2));
