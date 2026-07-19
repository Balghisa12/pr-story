import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from '../analyzer/__tests__/fixtureRepo.mjs';
import { runAnalyzer } from '../analyze.mjs';
import { buildNarrationBrief, regressionProbes } from '../narration-brief.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('buildNarrationBrief', () => {
  it('enumerates the changeset-specific narration work, grounded in the analysis', () => {
    repo = buildFixtureRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
    const brief = buildNarrationBrief(cs);

    // the four sections + the grounding rule are present
    expect(brief).toMatch(/GROUND EVERYTHING/);
    expect(brief).toMatch(/## prSummary/);
    expect(brief).toMatch(/## why/);
    expect(brief).toMatch(/## apiImpact/);
    expect(brief).toMatch(/## risks/);
    expect(brief).toMatch(/## roles/);

    // the signature change is listed for a why and for API-impact assessment
    const sig = cs.changes.find((c) => c.kind === 'signature');
    expect(brief).toContain(sig.id);
    expect(brief).toContain(sig.symbol);

    // the risk section names the actual downstream files to check
    expect(brief).toMatch(/check:.*(checkout|retry)/);

    // every file id shows up in the roles checklist
    for (const id of Object.keys(cs.files)) expect(brief).toContain(id);
  });
});

const csWithFindings = {
  pr: { number: 1, title: 'T' },
  files: { a: { path: 'src/a.ts', kind: 'service' } },
  changes: [{ id: 'C1', symbol: 'f()', kind: 'signature', type: 'primary', impacted: ['src/b.ts', 'src/c.ts'] }],
  findings: [
    { id: 'F1', kind: 'contract-delta', source: 'deterministic', severity: 'high', confidence: 'high', changeId: 'C1', title: 'f contract broke', detail: { kind: 'contract-delta', was: '(a)', now: '(a,b)', breaking: true } },
    { id: 'F2', kind: 'side-effect', source: 'deterministic', severity: 'medium', confidence: 'high', changeId: 'C1', detail: { kind: 'side-effect', category: 'env', direction: 'added' } },
  ],
};

describe('regressionProbes', () => {
  it('builds a probe per change with a contract-delta/side-effect, listing consumer files', () => {
    const probes = regressionProbes(csWithFindings);
    expect(probes).toHaveLength(1);
    expect(probes[0].changeId).toBe('C1');
    expect(probes[0].consumerFiles).toEqual(['src/b.ts', 'src/c.ts']);
    expect(probes[0].contractDelta.breaking).toBe(true);
  });

  it('caps consumer files at the given cap', () => {
    const cs = { ...csWithFindings, changes: [{ ...csWithFindings.changes[0], impacted: ['a', 'b', 'c', 'd', 'e', 'f'] }] };
    expect(regressionProbes(cs, { cap: 3 })[0].consumerFiles).toHaveLength(3);
  });
});

describe('buildNarrationBrief findings sections', () => {
  it('lists deterministic findings and a regressions instruction', async () => {
    const brief = (await import('../narration-brief.mjs')).buildNarrationBrief(csWithFindings);
    expect(brief).toMatch(/findingExplanations/);
    expect(brief).toMatch(/F1/);
    expect(brief).toMatch(/regressions/);
  });
});

import { causalClusters } from '../narration-brief.mjs';

describe('chapters brief section + causalClusters', () => {
  const cs = {
    pr: { number: 1, title: 'T' },
    files: { a: { path: 'src/a.ts', kind: 'service' } },
    changes: [
      { id: 'C1', symbol: 'f()', kind: 'signature', type: 'primary', parent: null, impacted: [] },
      { id: 'C2', symbol: 'callsF()', kind: 'callsite', type: 'derived', parent: 'C1', impacted: [] },
      { id: 'C3', symbol: 'log()', kind: 'refactor', type: 'primary', parent: null, impacted: [] },
    ],
    findings: [],
  };

  it('groups each root + its ripples into one atom', () => {
    const cl = causalClusters(cs);
    expect(cl).toHaveLength(2); // C1(+C2) and C3
    const core = cl.find((c) => c.lead.id === 'C1');
    expect(core.memberIds).toEqual(['C1', 'C2']);
  });

  it('lists atoms and the intent-grouping rules in the brief', () => {
    const brief = buildNarrationBrief(cs);
    expect(brief).toMatch(/## chapters/);
    expect(brief).toMatch(/MUST stay in the same chapter/); // ripple invariant surfaced
    expect(brief).toMatch(/BY INTENT/);
    expect(brief).toMatch(/Housekeeping/);
  });
});

describe('blocks brief section', () => {
  it('lists each file with its change-units and the grouping instruction', () => {
    const cs = {
      pr: { number: 1, title: 'T' }, files: { a: { path: 'src/a.ts', kind: 'service' } },
      changes: [
        { id: 'C1', symbol: 'f()', kind: 'signature', type: 'primary', parent: null, file: 'src/a.ts', impacted: [] },
        { id: 'C2', symbol: 'g()', kind: 'refactor', type: 'primary', parent: null, file: 'src/a.ts', impacted: [] },
      ],
      findings: [],
    };
    const brief = buildNarrationBrief(cs);
    expect(brief).toMatch(/## blocks/);
    expect(brief).toMatch(/src\/a\.ts: C1 f\(\), C2 g\(\)/);
  });
});
