import { describe, it, expect, afterEach } from 'vitest';
import { Project } from 'ts-morph';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';
import { isBarrel } from '../classify.mjs';
import { buildFileGraph } from '../fileGraph.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('buildFileGraph', () => {
  it('computes calls/calledBy edges for the fixture', () => {
    repo = buildFixtureRepo();
    const g = buildFileGraph(loadProject(repo.dir), repo.dir);

    // importer -> imported. Note: `src/services/payment.ts` and
    // `test/payment.test.ts` both reduce to base "payment", so ids.mjs
    // disambiguates the service to `servicesPayment`; the job file
    // `retry.job.ts` -> `retry`; the repo `payments.repo.ts` -> `payments`.
    const edgeSet = new Set(g.edges.map((e) => e.join('->')));
    expect(edgeSet.has('checkout->servicesPayment')).toBe(true);
    expect(edgeSet.has('retry->servicesPayment')).toBe(true);
    expect(edgeSet.has('servicesPayment->payments')).toBe(true);
    expect(edgeSet.has('checkout->router')).toBe(true);

    // calledBy is the inverse of calls
    expect(g.calledBy['servicesPayment']).toEqual(
      expect.arrayContaining(['checkout', 'retry']),
    );
    expect(g.calls['checkout']).toEqual(
      expect.arrayContaining(['servicesPayment', 'router']),
    );

    // no self-edges, edges are deduped
    expect(g.edges.every(([a, b]) => a !== b)).toBe(true);
    expect(g.edges.length).toBe(new Set(g.edges.map((e) => e.join('->'))).size);

    // kinds keyed by file id
    expect(g.kinds['checkout']).toBe('route');
    expect(g.kinds['servicesPayment']).toBe('service');
    expect(g.kinds['payments']).toBe('db');
  });

  it('collapses barrel re-exports through to the real definition', () => {
    // The fixture has no barrel files, so drive the barrel-collapse path with
    // an in-memory project: importer -> barrel -> def. The graph must record
    // importer -> def (collapsed through the barrel), never importer -> barrel.
    const project = new Project({ useInMemoryFileSystem: true });
    const def = project.createSourceFile('/def.ts', 'export function f() {}\n');
    const barrel = project.createSourceFile('/barrel.ts', "export * from './def';\n");
    project.createSourceFile(
      '/importer.ts',
      "import { f } from './barrel';\nexport const g = f;\n",
    );

    // classify.isBarrel: true for a pure re-export module, false for a definition.
    expect(isBarrel(barrel)).toBe(true);
    expect(isBarrel(def)).toBe(false);

    // repo='' so rel() slices the leading '/' off the absolute in-memory paths.
    const g = buildFileGraph(project, '');
    const edgeSet = new Set(g.edges.map((e) => e.join('->')));

    expect(edgeSet.has('importer->def')).toBe(true);
    expect(edgeSet.has('importer->barrel')).toBe(false);
    expect(g.calledBy['def']).toEqual(['importer']);
    // the barrel itself imports nothing, so it has no outgoing edges
    expect(g.calls['barrel']).toEqual([]);
  });
});
