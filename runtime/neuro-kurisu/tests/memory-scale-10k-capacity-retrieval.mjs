import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { MemoryOS2 } from '../src/organism/developmental/MemoryOS2.ts';
import { P75MemoryContinuumOS } from '../src/organism/developmental/P75MemoryContinuumOS.ts';

const CAPACITY = 10_000;
const BYTE_BUDGET = 32 * 1024 * 1024;
const now = Date.now();

const previousMax = process.env.NK_MEMORY_MAX_ITEMS;
const previousBytes = process.env.NK_MEMORY_BYTE_BUDGET_BYTES;
let environmentConfigured;
try {
  process.env.NK_MEMORY_MAX_ITEMS = String(CAPACITY);
  process.env.NK_MEMORY_BYTE_BUDGET_BYTES = String(BYTE_BUDGET);
  environmentConfigured = new MemoryOS2({ embeddingProvider: null });
} finally {
  if (previousMax === undefined) delete process.env.NK_MEMORY_MAX_ITEMS;
  else process.env.NK_MEMORY_MAX_ITEMS = previousMax;
  if (previousBytes === undefined) delete process.env.NK_MEMORY_BYTE_BUDGET_BYTES;
  else process.env.NK_MEMORY_BYTE_BUDGET_BYTES = previousBytes;
}

assert.equal(environmentConfigured.capacityDiagnostics().hardCap, CAPACITY,
  'Runtime environment configuration must reach canonical MemoryOS2 capacity');
assert.equal(environmentConfigured.budgetDiagnostics().byteBudget, BYTE_BUDGET,
  'Runtime environment configuration must reach canonical memory byte budget');

const memory = new MemoryOS2({ embeddingProvider: null, maxItems: CAPACITY, byteBudget: BYTE_BUDGET });
assert.equal(memory.capacityDiagnostics().hardCap, CAPACITY);
assert.equal(memory.budgetDiagnostics().byteBudget, BYTE_BUDGET);

for (let index = 0; index < CAPACITY; index += 1) {
  const target = index === 0;
  memory.encode({
    id: `scale-10k-${String(index).padStart(5, '0')}`,
    content: target
      ? 'legacy archive record KX-0000 must remain retrievable at the far end of a 10000-item memory corpus'
      : `atlas observation memory record ${index} shift ${index % 29} reference ${index % 73}`,
    kind: 'episodic', source: 'memory-scale-10k-fixture', tags: ['scale-10k'], context: {},
    salience: target ? .99 : .35, emotionalWeight: .1,
    identityRelevance: target ? .95 : .1, goalRelevance: target ? .85 : .1,
    socialRelevance: .1, predictionError: .1, confidence: .95,
    epistemicStatus: 'fact', validFromAt: now - 60_000, observedAt: now - index,
  });
}
assert.equal(memory.size(), CAPACITY, 'canonical MemoryOS2 must retain the full configured corpus');
assert.equal(memory.capacityDiagnostics().overCapacity, false);

const retained = memory.retrieve('legacy archive KX-0000', 4);
assert.ok(retained.some(row => row.id === 'scale-10k-00000'),
  'a unique older record must remain discoverable after 9999 later writes');
assert.ok(memory.retrievalDiagnostics().candidateCount <= 192,
  'retrieval candidate expansion must remain bounded at 10k canonical memories');

const preview = memory.previewRetrieveWithDiagnostics('legacy archive KX-0000', 4);
assert.equal(preview.diagnostics.totalItems, CAPACITY,
  'diagnostic previews must preserve the configured 10k canonical corpus');
assert.ok(preview.items.some(row => row.id === 'scale-10k-00000'),
  'diagnostic previews must retain recall of the oldest canonical record');
const rankedPreview = memory.previewRetrieveWithRankedChannels('legacy archive KX-0000', 4);
assert.equal(rankedPreview.diagnostics.totalItems, CAPACITY,
  'ranked-channel previews must preserve the configured 10k canonical corpus');
assert.ok(rankedPreview.itemIds.includes('scale-10k-00000'),
  'ranked-channel previews must retain recall of the oldest canonical record');

const broadLatencies = [];
for (let sample = 0; sample < 12; sample += 1) {
  const started = performance.now();
  const rows = memory.retrieve('atlas observation memory', 8);
  broadLatencies.push(performance.now() - started);
  assert.ok(rows.length <= 8);
  assert.ok(memory.retrievalDiagnostics().candidateCount <= 192);
}
const sortedLatencies = [...broadLatencies].sort((a, b) => a - b);
const p50Ms = sortedLatencies[Math.floor(sortedLatencies.length * .50)] ?? 0;
const p95Ms = sortedLatencies[Math.min(sortedLatencies.length - 1, Math.ceil(sortedLatencies.length * .95) - 1)] ?? 0;
assert.ok(p95Ms < 150, `10k broad retrieval p95 must remain bounded; observed ${p95Ms.toFixed(2)}ms`);

const p75 = new P75MemoryContinuumOS();
const plan = p75.plan({
  tick: 1, pressure01: .25, recentEpisodes: 24, semanticNodes: 48,
  activeGoals: 2, energy01: .8, textPresent: true, maxCanonicalItems: CAPACITY,
});
assert.ok(plan.canonicalBudget > 1600 && plan.canonicalBudget <= CAPACITY,
  'P75 must plan above the legacy 1600-item ceiling when Runtime configures 10k');

const residency = memory.applyResidencyPlan({
  hotBudget: plan.hotBudget, warmBudget: plan.warmBudget, coldBudget: plan.coldBudget,
});
assert.ok(residency.targetItems > 1600 && residency.targetItems <= CAPACITY,
  'residency diagnostics must understand the configured canonical capacity');

const maintained = memory.maintain({ maxItems: CAPACITY });
assert.equal(maintained.hardCap, CAPACITY);
assert.equal(memory.size(), CAPACITY, 'maintenance must not silently restore the legacy 1600-item cap');

const snapshot = memory.snapshot();
const restored = new MemoryOS2({ embeddingProvider: null, maxItems: CAPACITY, byteBudget: BYTE_BUDGET });
restored.restore(structuredClone(snapshot));
assert.equal(restored.size(), CAPACITY, '10k records must survive canonical snapshot/restore');
assert.equal(restored.capacityDiagnostics().hardCap, CAPACITY);
assert.equal(restored.budgetDiagnostics().byteBudget, BYTE_BUDGET);
assert.equal(restored.indexDiagnostics().pass, true, 'all canonical search indexes must rebuild consistently');
assert.ok(restored.retrieve('legacy archive KX-0000', 4).some(row => row.id === 'scale-10k-00000'),
  'older unique memory must remain retrievable after 10k restore');

const defaultMemory = new MemoryOS2({ embeddingProvider: null });
assert.equal(defaultMemory.capacityDiagnostics().hardCap, 1600,
  'the safe default must remain unchanged unless 10k capacity is explicitly configured');

console.log('MEMORY_SCALE_10K=PASS', JSON.stringify({
  capacity: memory.size(),
  byteBudget: memory.budgetDiagnostics().byteBudget,
  candidateCeiling: 192,
  broadRetrievalP50Ms: Number(p50Ms.toFixed(2)),
  broadRetrievalP95Ms: Number(p95Ms.toFixed(2)),
  p75CanonicalBudget: plan.canonicalBudget,
  restoredIndex: 'PASS',
  defaultCapacity: defaultMemory.capacityDiagnostics().hardCap,
}));
