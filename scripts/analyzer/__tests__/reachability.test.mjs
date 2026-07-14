import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';
import { gitDiff } from '../git.mjs';
import { parseDiff } from '../diff.mjs';
import { extractChangeUnits } from '../changeUnits.mjs';
import { assignCausality } from '../causal.mjs';
import { buildFileGraph } from '../fileGraph.mjs';
import { findEntryPoints } from '../entryPoints.mjs';
import { computeReachability } from '../reachability.mjs';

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
});
