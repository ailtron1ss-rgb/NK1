#!/usr/bin/env node
/**
 * Branch/PR convergence audit.
 *
 * The repository accumulates many focused `aspect/*` branches. Before any
 * convergence pass we need a deterministic inventory: which branches are
 * ahead of the canonical source, which are stacked on another feature branch,
 * which are stale drafts, and which look like superseded variants of the same
 * work. This tool only reads GitHub metadata; it never mutates branches.
 *
 * Usage:
 *   GITHUB_TOKEN=... node tools/branch-convergence-audit.mjs \
 *     --repo ailtron1ss-rgb/NK1 --source workpass70-source \
 *     --out docs/BRANCH_CONVERGENCE_AUDIT.json --markdown docs/BRANCH_CONVERGENCE_AUDIT.md
 *
 * Add `--deep` to call the compare API for every PR (slower, rate-limited) and
 * record exact ahead/behind/file counts.
 */

import { writeFileSync } from 'node:fs';

const API = 'https://api.github.com';

const CATEGORY_RULES = [
  [/^aspect\//, 'aspect'],
  [/^architecture\//, 'architecture'],
  [/^runtime\//, 'runtime'],
  [/^fix\//, 'fix'],
  [/^governance\//, 'governance'],
  [/^docs\//, 'docs'],
  [/^revival\//, 'revival'],
  [/^consolidation\//, 'consolidation'],
  [/^feature\//, 'feature'],
  [/^integration\//, 'integration'],
  [/^work(pass)?\//, 'work'],
  [/^workpass/, 'work'],
  [/^operation-/, 'operation'],
  [/^consolidat/, 'consolidation'],
  [/^revival/, 'revival'],
  [/^nk1-/, 'nk1'],
];

const NOISE_SUFFIXES = [
  /-rebased$/,
  /-rebase$/,
  /-current$/,
  /-current-source$/,
  /-consolidated$/,
  /-final$/,
  /-v\d+$/,
  /-r\d+$/,
  /-2$/,
  /-\d{8}$/,
  /-\d{4}-\d{2}-\d{2}$/,
];

export function classifyBranch(name) {
  for (const [pattern, category] of CATEGORY_RULES) {
    if (pattern.test(name)) return category;
  }
  return 'other';
}

/**
 * Normalises a branch name to a cluster key so that `foo-20261101`,
 * `foo-rebased` and `foo-v2` collapse to the same logical line of work.
 * The date and revision suffixes are stripped repeatedly.
 */
export function normalizeBranchKey(name) {
  let key = name.replace(/^[^/]+\//, '');
  let changed = true;
  while (changed) {
    changed = false;
    for (const suffix of NOISE_SUFFIXES) {
      const next = key.replace(suffix, '');
      if (next !== key) {
        key = next;
        changed = true;
      }
    }
  }
  return key.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
}

export function summarizeBranches(branches) {
  const byHead = new Map();
  for (const branch of branches) {
    const sha = branch.commit?.sha ?? branch.sha ?? null;
    if (!sha) continue;
    const names = byHead.get(sha) ?? [];
    names.push(branch.name ?? branch.branch ?? '');
    byHead.set(sha, names);
  }
  const duplicateHeadGroups = [...byHead.entries()]
    .filter(([, names]) => names.length > 1)
    .map(([sha, names]) => ({ sha, branches: names.sort() }))
    .sort((a, b) => b.branches.length - a.branches.length || a.sha.localeCompare(b.sha));
  return {
    total: branches.length,
    uniqueHeads: byHead.size,
    duplicateHeadGroups,
  };
}

export function isStacked(pr, sourceBranch) {
  return pr.base?.ref && pr.base.ref !== sourceBranch;
}

export function ageDays(iso, now = Date.now()) {
  const t = Date.parse(iso ?? '');
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((now - t) / 86_400_000));
}

export function summarizePulls(pulls, options = {}) {
  const sourceBranch = options.sourceBranch ?? 'workpass70-source';
  const now = options.now ?? Date.now();
  const staleDays = options.staleDays ?? 14;

  const byCategory = {};
  const clusters = new Map();
  const rows = [];

  for (const pr of pulls) {
    const branch = pr.head?.ref ?? '';
    const category = classifyBranch(branch);
    byCategory[category] = (byCategory[category] ?? 0) + 1;
    const key = normalizeBranchKey(branch);
    const cluster = clusters.get(key) ?? [];
    cluster.push(pr.number);
    clusters.set(key, cluster);
    rows.push({
      number: pr.number,
      title: pr.title ?? '',
      branch,
      category,
      cluster: key,
      base: pr.base?.ref ?? null,
      stacked: isStacked(pr, sourceBranch),
      draft: Boolean(pr.draft),
      updatedAt: pr.updated_at ?? null,
      ageDays: ageDays(pr.updated_at, now),
      additions: pr.additions ?? null,
      deletions: pr.deletions ?? null,
      changedFiles: pr.changed_files ?? null,
      headSha: pr.head?.sha ?? null,
      compare: pr.compare ?? null,
    });
  }

  const duplicateClusters = [...clusters.entries()]
    .filter(([, numbers]) => numbers.length > 1)
    .map(([key, numbers]) => ({ key, numbers: [...numbers].sort((a, b) => a - b) }))
    .sort((a, b) => b.numbers.length - a.numbers.length || a.key.localeCompare(b.key));

  const stale = rows
    .filter((row) => row.ageDays !== null && row.ageDays >= staleDays)
    .sort((a, b) => b.ageDays - a.ageDays);

  return {
    generatedAt: new Date(now).toISOString(),
    sourceBranch,
    total: rows.length,
    draft: rows.filter((row) => row.draft).length,
    stacked: rows.filter((row) => row.stacked).length,
    byCategory,
    duplicateClusters,
    staleCount: stale.length,
    stale: stale.slice(0, 50),
    rows: rows.sort((a, b) => a.number - b.number),
  };
}

export function toMarkdown(summary) {
  const lines = [];
  lines.push('# Branch convergence audit');
  lines.push('');
  lines.push(`Generated: ${summary.generatedAt}`);
  lines.push(`Source branch: \`${summary.sourceBranch}\``);
  lines.push('');
  lines.push(`- Open pull requests: **${summary.total}**`);
  lines.push(`- Draft: **${summary.draft}**`);
  lines.push(`- Stacked on another feature branch: **${summary.stacked}**`);
  lines.push(`- Stale (>= 14 days): **${summary.staleCount}**`);
  lines.push('');
  lines.push('## By category');
  lines.push('');
  lines.push('| Category | Open PRs |');
  lines.push('| --- | ---: |');
  for (const [category, count] of Object.entries(summary.byCategory).sort((a, b) => b[1] - a[1])) {
    lines.push(`| ${category} | ${count} |`);
  }
  lines.push('');
  lines.push('## Duplicate / superseded clusters');
  lines.push('');
  if (!summary.duplicateClusters.length) {
    lines.push('No duplicate cluster detected.');
  } else {
    lines.push('| Cluster | PRs |');
    lines.push('| --- | --- |');
    for (const cluster of summary.duplicateClusters) {
      lines.push(`| \`${cluster.key}\` | ${cluster.numbers.map((n) => `#${n}`).join(', ')} |`);
    }
  }
  lines.push('');
  lines.push('## Oldest stale pull requests');
  lines.push('');
  if (!summary.stale.length) {
    lines.push('No stale pull requests.');
  } else {
    lines.push('| PR | Age (days) | Category | Branch |');
    lines.push('| --- | ---: | --- | --- |');
    for (const row of summary.stale) {
      lines.push(`| #${row.number} | ${row.ageDays} | ${row.category} | \`${row.branch}\` |`);
    }
  }
  lines.push('');
  lines.push('> This audit is read-only. It does not imply that a branch should be merged or deleted.');
  lines.push('');
  return lines.join('\n');
}

async function github(path, token) {
  const response = await fetch(`${API}${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'user-agent': 'nk1-branch-convergence-audit',
    },
  });
  if (!response.ok) {
    throw new Error(`GitHub ${response.status} for ${path}: ${(await response.text()).slice(0, 300)}`);
  }
  return response.json();
}

async function fetchBranches(repo, token) {
  const branches = [];
  for (let page = 1; page <= 100; page += 1) {
    const batch = await github(`/repos/${repo}/branches?per_page=100&page=${page}`, token);
    branches.push(...batch);
    if (batch.length < 100) break;
  }
  return branches;
}

async function fetchOpenPulls(repo, token) {
  const pulls = [];
  for (let page = 1; page <= 10; page += 1) {
    const batch = await github(`/repos/${repo}/pulls?state=open&per_page=100&page=${page}&sort=updated&direction=desc`, token);
    pulls.push(...batch);
    if (batch.length < 100) break;
  }
  return pulls;
}

async function enrichWithCompare(repo, pulls, sourceBranch, token) {
  const results = [];
  for (const pr of pulls) {
    try {
      const compare = await github(`/repos/${repo}/compare/${encodeURIComponent(sourceBranch)}...${encodeURIComponent(pr.head.ref)}`, token);
      results.push({
        ...pr,
        compare: {
          status: compare.status,
          aheadBy: compare.ahead_by,
          behindBy: compare.behind_by,
          totalCommits: compare.total_commits,
          changedFiles: Array.isArray(compare.files) ? compare.files.length : null,
        },
      });
    } catch (error) {
      results.push({ ...pr, compare: { error: String(error?.message ?? error) } });
    }
  }
  return results;
}

async function main(argv) {
  const args = new Map();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const value = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : 'true';
    args.set(key, value);
    if (value !== 'true') i += 1;
  }
  const repo = args.get('repo') ?? 'ailtron1ss-rgb/NK1';
  const sourceBranch = args.get('source') ?? 'workpass70-source';
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.error('GITHUB_TOKEN is required');
    process.exit(2);
  }
  const [branches, initialPulls] = await Promise.all([fetchBranches(repo, token), fetchOpenPulls(repo, token)]);
  let pulls = initialPulls;
  if (args.get('deep') === 'true') {
    pulls = await enrichWithCompare(repo, pulls, sourceBranch, token);
  }
  const summary = summarizePulls(pulls, { sourceBranch });
  summary.branches = summarizeBranches(branches);
  const json = `${JSON.stringify(summary, null, 2)}\n`;
  const markdown = toMarkdown(summary);
  const out = args.get('out');
  const markdownOut = args.get('markdown');
  if (out) writeFileSync(out, json);
  if (markdownOut) writeFileSync(markdownOut, markdown);
  if (!out && !markdownOut) process.stdout.write(json);
  else console.log(`BRANCH_CONVERGENCE_AUDIT branches=${summary.branches.total} uniqueHeads=${summary.branches.uniqueHeads} exactDuplicateHeads=${summary.branches.duplicateHeadGroups.length} prs=${summary.total} draft=${summary.draft} stacked=${summary.stacked} nameClusters=${summary.duplicateClusters.length}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
