import assert from 'node:assert/strict';

import {
  classifyBranch,
  normalizeBranchKey,
  summarizePulls,
  toMarkdown,
  ageDays,
  summarizeBranches,
} from './branch-convergence-audit.mjs';

assert.equal(classifyBranch('aspect/memory-write-id-integrity-20261123'), 'aspect');
assert.equal(classifyBranch('architecture/unified-cognitive-cycle-closure-2026-10-24'), 'architecture');
assert.equal(classifyBranch('revival/assembly'), 'revival');
assert.equal(classifyBranch('fix/p92-camera-ingress-contract-20261201'), 'fix');
assert.equal(classifyBranch('unknown-branch'), 'other');

assert.equal(normalizeBranchKey('aspect/memory-write-id-integrity-20261123'), 'memory-write-id-integrity');
assert.equal(normalizeBranchKey('aspect/memory-write-id-integrity-rebased-20261123'), 'memory-write-id-integrity');
assert.equal(normalizeBranchKey('aspect/foo-v2-current'), 'foo');
assert.equal(normalizeBranchKey('aspect/foo-final-r2'), 'foo');
assert.equal(normalizeBranchKey('aspect/foo-2026-12-08'), 'foo');

const branchSummary = summarizeBranches([
  { name: 'aspect/persistence-a', commit: { sha: 'same' } },
  { name: 'integration/persistence-b', commit: { sha: 'same' } },
  { name: 'aspect/brain', commit: { sha: 'different' } },
]);
assert.equal(branchSummary.total, 3);
assert.equal(branchSummary.uniqueHeads, 2);
assert.deepEqual(branchSummary.duplicateHeadGroups, [{ sha: 'same', branches: ['aspect/persistence-a', 'integration/persistence-b'] }]);

assert.equal(ageDays('2026-11-01T00:00:00Z', Date.parse('2026-11-11T00:00:00Z')), 10);
assert.equal(ageDays('not-a-date'), null);

const pulls = [
  {
    number: 1,
    title: 'old draft',
    head: { ref: 'aspect/foo-20261101', sha: 'a' },
    base: { ref: 'workpass70-source' },
    draft: true,
    updated_at: '2026-11-01T00:00:00Z',
    additions: 10,
    deletions: 2,
    changed_files: 3,
  },
  {
    number: 2,
    title: 'rebased variant',
    head: { ref: 'aspect/foo-rebased-20261102', sha: 'b' },
    base: { ref: 'workpass70-source' },
    draft: false,
    updated_at: '2026-11-09T00:00:00Z',
    additions: 12,
    deletions: 2,
    changed_files: 4,
  },
  {
    number: 3,
    title: 'stacked work',
    head: { ref: 'fix/bar-20261110', sha: 'c' },
    base: { ref: 'aspect/foo-20261101' },
    draft: true,
    updated_at: '2026-11-10T00:00:00Z',
    additions: 1,
    deletions: 1,
    changed_files: 1,
  },
];

const summary = summarizePulls(pulls, {
  sourceBranch: 'workpass70-source',
  now: Date.parse('2026-11-11T00:00:00Z'),
  staleDays: 5,
});
assert.equal(summary.total, 3);
assert.equal(summary.draft, 2);
assert.equal(summary.stacked, 1);
assert.equal(summary.byCategory.aspect, 2);
assert.equal(summary.byCategory.fix, 1);
assert.deepEqual(summary.duplicateClusters, [{ key: 'foo', numbers: [1, 2] }]);
assert.equal(summary.staleCount, 1);
assert.equal(summary.stale[0].number, 1);
assert.equal(summary.rows.find((row) => row.number === 3).stacked, true);

const markdown = toMarkdown(summary);
assert.match(markdown, /Branch convergence audit/);
assert.match(markdown, /`foo`/);
assert.match(markdown, /#1/);
assert.match(markdown, /read-only/);

console.log(JSON.stringify({ pass: 'BRANCH_CONVERGENCE_AUDIT', verified: true, duplicateClusters: summary.duplicateClusters.length }, null, 2));
