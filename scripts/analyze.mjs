import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gitDiff, currentBranch, runGit } from './analyzer/git.mjs';
import { parseDiff } from './analyzer/diff.mjs';
import { loadProject, loadScopedProject } from './analyzer/project.mjs';
import { listSourceFiles, buildImportGraph, interestingFiles } from './analyzer/scope.mjs';
import { buildFileGraph } from './analyzer/fileGraph.mjs';
import { extractChangeUnits } from './analyzer/changeUnits.mjs';
import { assignCausality } from './analyzer/causal.mjs';
import { findEntryPoints } from './analyzer/entryPoints.mjs';
import { computeReachability } from './analyzer/reachability.mjs';
import { headProvenance, applyCommitProvenance } from './analyzer/provenance.mjs';
import { assembleChangeset } from './analyzer/assemble.mjs';
import { buildNarrationBrief } from './narration-brief.mjs';
import { makeBudget } from './analyzer/budget.mjs';
import { isMain } from './is-main.mjs';

function defaultBase(repo, head) {
  for (const b of ['origin/main', 'main', 'origin/master', 'master']) {
    try { return runGit(repo, ['merge-base', b, head]).trim(); } catch { /* try next */ }
  }
  return runGit(repo, ['rev-parse', `${head}~1`]).trim();
}

// Above this many source files, auto-scope the loaded project to the change's neighbourhood
// instead of loading the whole repo. Smaller repos (incl. the test fixtures) load whole as before.
const SCOPE_THRESHOLD = 800;

// Choose whole-project vs scoped load. scope: 'auto' (default) | 'on' | 'off'. Falls back to the
// whole project on any scoping error, or if the interesting set comes back empty.
function loadProjectFor(repo, fileDiffs, scope) {
  if (scope === 'off') return loadProject(repo);
  try {
    // Cheap file-count first; only build the import graph when we're actually going to scope.
    if (scope === 'on' || listSourceFiles(repo).length > SCOPE_THRESHOLD) {
      const graph = buildImportGraph(repo);
      const { keep, total } = interestingFiles(repo, fileDiffs.map((fd) => fd.path), { graph });
      if (keep.size > 0) {
        console.error(`[analyze] scoped load: ${keep.size}/${total} files (change neighbourhood).`);
        return loadScopedProject(repo, [...keep]);
      }
    }
  } catch (e) {
    console.error(`[analyze] scoping failed (${e?.message ?? e}); loading whole project.`);
  }
  return loadProject(repo);
}

export function runAnalyzer({ repo, base, head = 'HEAD', out, write = true, prNumber = 0, timeoutMs, maxRefCalls, scope = 'auto' }) {
  // Downstream path math (rel(repo, sourceFile)) assumes an absolute repo root; ts-morph
  // reports absolute paths, so a relative --repo (e.g. ".") would match nothing and silently
  // produce an empty changeset. Normalize to absolute up front.
  repo = resolve(repo);
  const resolvedHead = runGit(repo, ['rev-parse', '--short', head]).trim();
  const resolvedBase = (base ? runGit(repo, ['rev-parse', '--short', base]) : defaultBase(repo, resolvedHead)).trim();

  // Shared reference-search budget: bounds ts-morph findReferences so a huge monorepo terminates
  // with partial (still valid) blast radius instead of spinning. Generous defaults — normal repos
  // never hit them; see budget.mjs.
  const budget = makeBudget({ timeoutMs, maxRefCalls });

  const fileDiffs = parseDiff(gitDiff(repo, resolvedBase, resolvedHead));
  const project = loadProjectFor(repo, fileDiffs, scope);
  const graph = buildFileGraph(project, repo);
  const units = extractChangeUnits(fileDiffs, project, repo);
  const changes = assignCausality(units, project, repo, budget);
  const entryPoints = findEntryPoints(project, repo, graph.kinds, graph.idMap);
  const reach = computeReachability(changes, project, repo, graph, entryPoints, budget);

  const prov = headProvenance(repo, resolvedHead);
  applyCommitProvenance(changes.filter((c) => c.type === 'primary'), prov);

  const prMeta = {
    number: prNumber,
    title: prov.subject || 'Untitled change',
    branch: currentBranch(repo),
    description: prov.body || '',
  };

  const changeset = assembleChangeset({ repo, base: resolvedBase, head: resolvedHead, fileDiffs, project, graph, changes, reach, entryPoints, prMeta, budget });

  if (write) {
    const target = out ?? join(repo, 'changeset.json');
    writeFileSync(target, JSON.stringify(changeset, null, 2) + '\n');
    return { changeset, out: target };
  }
  return changeset;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1];
  return args;
}

// CLI entry (only when run directly, not when imported by tests)
if (isMain(import.meta.url)) {
  const raw = process.argv.slice(2);
  const scope = raw.includes('--no-scope') ? 'off' : raw.includes('--scope') ? 'on' : 'auto';
  const a = parseArgs(raw.filter((x) => x !== '--scope' && x !== '--no-scope'));
  if (!a.repo) { console.error('usage: node scripts/analyze.mjs --repo <path> [--base ref] [--head ref] [--out file] [--pr n] [--timeout sec] [--max-ref-calls n] [--scope|--no-scope]'); process.exit(1); }
  const { changeset, out } = runAnalyzer({
    repo: a.repo, base: a.base, head: a.head ?? 'HEAD', out: a.out, prNumber: Number(a.pr ?? 0), write: true, scope,
    timeoutMs: a.timeout ? Number(a.timeout) * 1000 : undefined,
    maxRefCalls: a['max-ref-calls'] ? Number(a['max-ref-calls']) : undefined,
  });
  console.log(`wrote ${out}\n`);
  console.log(buildNarrationBrief(changeset));
}
