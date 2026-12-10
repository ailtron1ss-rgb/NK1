import assert from 'node:assert/strict';
import {
  BrainstemArousalSleepScheduler,
  brainstemSleepFrameForDecision,
  BRAINSTEM_NREM_STAGE_TICKS,
  BRAINSTEM_REM_STAGE_TICKS,
} from '../src/organism/system/BrainstemArousalSleepScheduler.ts';
import { B2507ConsolidationScheduler } from '../src/organism/cognition/B2507ConsolidationScheduler.ts';

const sleepInput = {
  sleepPressure01: 0.99,
  arousalDemand01: 0.15,
  energy01: 0.75,
  thermal01: 0.18,
  cognitiveLoad01: 0.9,
  uncertainty01: 0.2,
  memoryPressure01: 0.7,
  circadianWakeDrive01: 0.08,
};

const brainstem = new BrainstemArousalSleepScheduler();
let frame = brainstem.tick({ tick: 1, ...sleepInput });
assert.equal(frame.mode, 'sleep', 'high sleep pressure should enter sleep mode');
assert.equal(frame.sleepStage, 'nrem', 'a new sleep bout must begin in NREM');
assert.equal(frame.sleepStageProgress01, 1 / BRAINSTEM_NREM_STAGE_TICKS);
assert.ok(frame.memoryReplayScale01 > 0.5, 'NREM should expose a bounded replay window');

for (let tick = 2; tick <= 10; tick++) frame = brainstem.tick({ tick, ...sleepInput });
const restored = new BrainstemArousalSleepScheduler();
restored.restore(brainstem.snapshot());
assert.equal(restored.diagnostics().sleepStage, 'nrem', 'NREM phase must survive restore');
assert.equal(restored.diagnostics().sleepStageTicks, brainstem.diagnostics().sleepStageTicks);
const expectedNext = brainstem.tick({ tick: 11, ...sleepInput });
const restoredNext = restored.tick({ tick: 11, ...sleepInput });
assert.deepEqual(restoredNext, expectedNext, 'restored sleep-phase progression must be deterministic');
const exactDecisionFrame = brainstemSleepFrameForDecision(brainstem.snapshot(), 11);
assert.equal(exactDecisionFrame?.tick, 11, 'same-tick feedback must receive its exact brainstem frame');
assert.equal(brainstemSleepFrameForDecision(brainstem.snapshot(), 10), undefined,
  'delayed feedback must not reuse the newer sleep phase');
const legacyBrainstem = new BrainstemArousalSleepScheduler();
legacyBrainstem.restore({ mode: 'sleep', ticks: -4, sleepStageTicks: 999 } as any);
assert.equal(legacyBrainstem.diagnostics().sleepStage, 'nrem',
  'legacy sleep snapshots without a stage must restore to NREM');
assert.equal(legacyBrainstem.diagnostics().ticks, 0, 'invalid counters must restore to safe defaults');
assert.equal(legacyBrainstem.diagnostics().sleepStageTicks, BRAINSTEM_NREM_STAGE_TICKS - 1,
  'restored stage counters must remain within the phase duration');

for (let tick = 12; tick <= BRAINSTEM_NREM_STAGE_TICKS; tick++) {
  frame = brainstem.tick({ tick, ...sleepInput });
}
assert.equal(frame.sleepStage, 'nrem', 'NREM must remain active for the full configured duration');
assert.equal(frame.sleepStageProgress01, 1, 'the final NREM tick must report complete phase progress');
frame = brainstem.tick({ tick: BRAINSTEM_NREM_STAGE_TICKS + 1, ...sleepInput });
assert.equal(frame.sleepStage, 'rem', 'NREM must advance to REM on the tick after its full duration');
assert.ok(frame.memoryReplayScale01 < 0.5, 'REM must reduce hippocampal replay budget');
assert.ok(frame.consolidationQuota01 > frame.memoryReplayScale01, 'REM should retain a bounded consolidation quota');
assert.equal(brainstem.diagnostics().sleepStageTransitions, 2, 'sleep entry and NREM-to-REM must be counted');

for (let tick = BRAINSTEM_NREM_STAGE_TICKS + 2; tick <= BRAINSTEM_NREM_STAGE_TICKS + BRAINSTEM_REM_STAGE_TICKS + 1; tick++) {
  frame = brainstem.tick({ tick, ...sleepInput });
}
assert.equal(frame.sleepStage, 'rem', 'REM must remain active for the full configured duration');
assert.equal(frame.sleepStageProgress01, 1, 'the final REM tick must report complete phase progress');
frame = brainstem.tick({ tick: BRAINSTEM_NREM_STAGE_TICKS + BRAINSTEM_REM_STAGE_TICKS + 2, ...sleepInput });
assert.equal(frame.sleepStage, 'nrem', 'REM must return to NREM only after its full duration');
assert.equal(brainstem.diagnostics().completedSleepCycles, 1, 'completed cycles count REM-to-NREM transitions, not sleep ticks');
assert.equal(brainstem.diagnostics().sleepStageTransitions, 3, 'all sleep-stage transitions must be counted');

const awake = brainstem.tick({
  tick: BRAINSTEM_NREM_STAGE_TICKS + BRAINSTEM_REM_STAGE_TICKS + 3,
  sleepPressure01: 0.05,
  arousalDemand01: 0.99,
  energy01: 0.95,
  thermal01: 0.1,
  cognitiveLoad01: 0.1,
  uncertainty01: 0.1,
  memoryPressure01: 0.1,
  circadianWakeDrive01: 0.95,
});
assert.notEqual(awake.mode, 'sleep', 'strong wake drive must be able to end a sleep bout');
assert.equal(awake.sleepStage, 'wake', 'NREM/REM state must clear when leaving sleep');

const b2507 = new B2507ConsolidationScheduler();
const pressure = {
  uncertainty01: 0.9,
  predictionError01: 0.9,
  novelty01: 0.9,
  energy01: 0.9,
  cognitiveLoad01: 0.3,
  thermal01: 0.1,
};

const awakePlan = b2507.plan({
  tick: 1,
  ...pressure,
  resting01: 0,
  sleepStage: 'wake',
  memoryReplayScale01: awake.memoryReplayScale01,
  consolidationQuota01: awake.consolidationQuota01,
});
assert.ok(awakePlan.budget <= 2, 'wake-state brainstem quota must cap the replay budget');

const nremPlan = b2507.plan({
  tick: 2,
  ...pressure,
  resting01: 1,
  sleepStage: 'nrem',
  memoryReplayScale01: 0.9,
  consolidationQuota01: 0.9,
});
assert.equal(nremPlan.mode, 'deep');
assert.ok(nremPlan.budget > awakePlan.budget, 'NREM can grant a larger bounded replay budget');

const remPlan = b2507.plan({
  tick: 3,
  ...pressure,
  resting01: 1,
  sleepStage: 'rem',
  memoryReplayScale01: 0.35,
  consolidationQuota01: 0.4,
});
assert.ok(remPlan.budget <= 2, 'REM must remain below the NREM deep-replay budget');
const strictestQuotaPlan = b2507.plan({
  tick: 4,
  ...pressure,
  resting01: 1,
  sleepStage: 'nrem',
  memoryReplayScale01: 0.9,
  consolidationQuota01: 0.1,
});
assert.equal(strictestQuotaPlan.budget, 0,
  'fractional replay capacity below one discrete replay step must not round up');
assert.equal(strictestQuotaPlan.mode, 'awake');
assert.equal(strictestQuotaPlan.reason, 'brainstem-quota-zero');
const invalidQuotaPlan = b2507.plan({
  tick: 5,
  ...pressure,
  resting01: 1,
  sleepStage: 'nrem',
  memoryReplayScale01: Number.NaN,
  consolidationQuota01: 1,
});
assert.equal(invalidQuotaPlan.budget, 0, 'non-finite brainstem quotas must fail closed');

const zeroQuota = b2507.plan({
  tick: 6,
  ...pressure,
  resting01: 1,
  sleepStage: 'nrem',
  memoryReplayScale01: 0,
  consolidationQuota01: 0,
});
assert.equal(zeroQuota.budget, 0, 'zero brainstem quota must suppress consolidation');
assert.equal(zeroQuota.mode, 'awake', 'zero replay budget must not report an active deep mode');
assert.equal(zeroQuota.reason, 'brainstem-quota-zero');

const thermalGuard = b2507.plan({
  tick: 7,
  ...pressure,
  thermal01: 0.9,
  resting01: 1,
  sleepStage: 'nrem',
  memoryReplayScale01: 1,
  consolidationQuota01: 1,
});
assert.equal(thermalGuard.budget, 0, 'thermal protection must override sleep replay');

const energyGuard = b2507.plan({
  tick: 8,
  ...pressure,
  energy01: 0.15,
  resting01: 1,
  sleepStage: 'nrem',
  memoryReplayScale01: 1,
  consolidationQuota01: 1,
});
assert.equal(energyGuard.budget, 0, 'low-energy protection must override sleep replay');

const restoredB2507 = new B2507ConsolidationScheduler();
restoredB2507.restore(b2507.snapshot());
assert.deepEqual(restoredB2507.diagnostics(), b2507.diagnostics(), 'sleep-stage replay policy must persist');

const legacy = new B2507ConsolidationScheduler();
const legacyPlan = legacy.plan({ tick: 1, ...pressure });
assert.equal(legacyPlan.budget, 4, 'legacy callers without brainstem inputs must keep their existing budget');

console.log(JSON.stringify({
  pass: 'BIG_PASS_220_SLEEP_STAGE_REPLAY_COUPLING',
  sleep: {
    stageTransitions: brainstem.diagnostics().sleepStageTransitions,
    completedCycles: brainstem.diagnostics().completedSleepCycles,
    lastStage: brainstem.diagnostics().sleepStage,
    nremReplayScale: 0.9,
    remReplayScale: 0.35,
  },
  replayBudget: {
    awake: awakePlan.budget,
    nrem: nremPlan.budget,
    rem: remPlan.budget,
    thermalProtected: thermalGuard.budget,
    energyProtected: energyGuard.budget,
    legacy: legacyPlan.budget,
  },
  verified: true,
}, null, 2));
