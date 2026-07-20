import { describe, it, expect, afterEach } from 'vitest';
import { Project } from 'ts-morph';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';
import { gitDiff } from '../git.mjs';
import { parseDiff } from '../diff.mjs';
import { extractChangeUnits } from '../changeUnits.mjs';
import { assignCausality } from '../causal.mjs';
import { buildFileGraph } from '../fileGraph.mjs';
import { findEntryPoints } from '../entryPoints.mjs';
import { computeReachability } from '../reachability.mjs';
import { makeBudget } from '../budget.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('entry points + reachability', () => {
  it('detects the checkout route and the retry job as entry points', () => {
    repo = buildFixtureRepo();
    const project = loadProject(repo.dir);
    const graph = buildFileGraph(project, repo.dir);
    const eps = findEntryPoints(project, repo.dir, graph.kinds, graph.idMap);
    const labels = eps.map((e) => e.label).sort();
    expect(labels).toContain('POST /checkout');
    expect(labels).toContain('job:retryCharge');
  });

  it('reaches processPayment from both entry points and lists impacted files', () => {
    repo = buildFixtureRepo();
    const project = loadProject(repo.dir);
    const graph = buildFileGraph(project, repo.dir);
    const eps = findEntryPoints(project, repo.dir, graph.kinds, graph.idMap);
    const units = extractChangeUnits(parseDiff(gitDiff(repo.dir, repo.base, repo.head)), project, repo.dir);
    const changes = assignCausality(units, project, repo.dir);
    const { perChange } = computeReachability(changes, project, repo.dir, graph, eps);

    const sig = changes.find((c) => c.kind === 'signature');
    expect(perChange[sig.id].entryPoints.sort()).toEqual(['POST /checkout', 'job:retryCharge']);
    expect(perChange[sig.id].impacted).toEqual(
      expect.arrayContaining(['src/routes/checkout.ts', 'src/jobs/retry.job.ts']),
    );
  });

  it('degrades to empty (valid) blast radius when the reference budget is exhausted', () => {
    repo = buildFixtureRepo();
    const project = loadProject(repo.dir);
    const graph = buildFileGraph(project, repo.dir);
    const eps = findEntryPoints(project, repo.dir, graph.kinds, graph.idMap);
    const units = extractChangeUnits(parseDiff(gitDiff(repo.dir, repo.base, repo.head)), project, repo.dir);
    const changes = assignCausality(units, project, repo.dir);
    // Zero budget: no findReferences allowed → every change gets empty impacted/entryPoints, no throw.
    const { perChange } = computeReachability(changes, project, repo.dir, graph, eps, makeBudget({ maxRefCalls: 0 }));
    for (const c of changes) {
      expect(perChange[c.id].impacted).toEqual([]);
      expect(perChange[c.id].entryPoints).toEqual([]);
    }
  });

  it('emits job entry points only for exported functions, not types or consts', () => {
    // In-memory job file (jobs/ path => classifyKind 'job') exporting an
    // interface, a const, and a function. Only the function is an entry point.
    const project = new Project({ useInMemoryFileSystem: true });
    project.createSourceFile(
      '/jobs/nightly.ts',
      [
        'export interface Foo { a: number }',
        'export const BAR = 5;',
        'export async function realJob() {}',
      ].join('\n') + '\n',
    );

    const graph = buildFileGraph(project, '');
    const eps = findEntryPoints(project, '', graph.kinds, graph.idMap);

    expect(eps.map((e) => e.label)).toEqual(['job:realJob']);
  });
});
