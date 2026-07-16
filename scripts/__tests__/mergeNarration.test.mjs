import { describe, it, expect } from 'vitest';
import { mergeNarration } from '../merge-narration.mjs';

// Minimal valid changeset with one causal, one primary, one inferred change.
const base = {
  pr: { number: 0, title: 't', branch: 'main', description: '' },
  graph: { nodes: [{ id: 'a', label: 'a.ts', kind: 'service' }], edges: [] },
  files: { a: { name: 'a.ts', path: 'src/a.ts', kind: 'service', role: null, lines: [], calls: [], calledBy: [], changes: ['C1'], reach: [] } },
  changes: [
    { id: 'C1', symbol: 'f()', file: 'src/a.ts', kind: 'signature', type: 'primary', parent: null, whySource: null, why: null, diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
    { id: 'C2', symbol: 'g()', file: 'src/a.ts', kind: 'callsite', type: 'derived', parent: 'C1', whySource: 'causal', why: 'traced', diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
    { id: 'C3', symbol: 'h()', file: 'src/a.ts', kind: 'test', type: 'inferred', parent: null, whySource: 'inferred', why: null, diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
  ],
};

describe('mergeNarration', () => {
  it('fills primary why + file role, protects causal, and keeps inferred labeled', () => {
    const narration = {
      why: {
        C1: { text: 'Adds an idempotency key.', source: 'pr' },
        C2: { text: 'DO NOT OVERRIDE', source: 'inferred' }, // causal → must be ignored
        C3: { text: 'Probably covers the new guard.', source: 'pr' }, // inferred → source forced back to inferred
      },
      roles: { a: 'Core service.' },
    };
    const out = mergeNarration(base, narration);
    const byId = Object.fromEntries(out.changes.map((c) => [c.id, c]));

    expect(byId.C1.why).toBe('Adds an idempotency key.');
    expect(byId.C1.whySource).toBe('pr');

    expect(byId.C2.why).toBe('traced');        // untouched
    expect(byId.C2.whySource).toBe('causal');  // protected

    expect(byId.C3.why).toBe('Probably covers the new guard.');
    expect(byId.C3.whySource).toBe('inferred'); // forced, not 'pr'

    expect(out.files.a.role).toBe('Core service.');
  });

  it('applies optional apiImpact + suggestion (incl. on causal-protected changes)', () => {
    const out = mergeNarration(base, {
      apiImpact: {
        C1: { breaking: true, text: 'Adds a required param.' },
        C2: { breaking: false, text: 'Derived call-site update.' },
      },
      suggestions: { C1: 'Consider a persistent store.' },
      risks: { C1: [{ node: 'b', severity: 'high', note: 'Caller not updated.' }] },
    });
    const byId = Object.fromEntries(out.changes.map((c) => [c.id, c]));
    expect(byId.C1.apiImpact).toEqual({ breaking: true, text: 'Adds a required param.' });
    expect(byId.C1.suggestion).toBe('Consider a persistent store.');
    expect(byId.C1.risks).toEqual([{ node: 'b', severity: 'high', note: 'Caller not updated.' }]);
    // review layer applies even to causal-protected changes (it's additive, not a why)
    expect(byId.C2.apiImpact).toEqual({ breaking: false, text: 'Derived call-site update.' });
    expect(byId.C2.whySource).toBe('causal'); // why still protected
    expect(byId.C3.apiImpact).toBeUndefined();
  });

  it('applies an optional PR-level summary', () => {
    const out = mergeNarration(base, { prSummary: 'This PR makes charges idempotent.' });
    expect(out.pr.summary).toBe('This PR makes charges idempotent.');
  });

  it('does not mutate the input changeset', () => {
    const before = JSON.stringify(base);
    mergeNarration(base, { why: { C1: { text: 'x', source: 'pr' } }, roles: {} });
    expect(JSON.stringify(base)).toBe(before);
  });

  it('throws if the merged result violates the schema', () => {
    expect(() => mergeNarration(base, { why: { C1: { text: 'x', source: 'BOGUS' } }, roles: {} })).toThrow();
  });
});

const withFindings = {
  ...base,
  changes: [
    { ...base.changes[0], impacted: ['src/b.ts'], apiImpact: { breaking: true, text: '' } },
    base.changes[1], base.changes[2],
  ],
  findings: [
    { id: 'F1', kind: 'contract-delta', source: 'deterministic', changeId: 'C1', node: 'a', severity: 'high', confidence: 'high', title: 'f contract broke', evidence: [{ file: 'src/a.ts', line: 1, snippet: [] }], detail: { kind: 'contract-delta', was: '(a)', now: '(a,b)', breaking: true } },
  ],
};

describe('mergeNarration — findings', () => {
  it('attaches a Tier-A explanation by id (text only)', () => {
    const out = mergeNarration(withFindings, { findingExplanations: { F1: 'Callers passing one arg now under-supply.' } });
    expect(out.findings.find((f) => f.id === 'F1').explanation).toMatch(/under-supply/);
  });

  it('ignores an attempt to change a deterministic finding severity via explanation map', () => {
    const out = mergeNarration(withFindings, { findingExplanations: { F1: 'x' } });
    expect(out.findings.find((f) => f.id === 'F1').severity).toBe('high'); // unchanged
  });

  it('preserves analyzer breaking, taking only text from narration apiImpact', () => {
    const out = mergeNarration(withFindings, { apiImpact: { C1: { breaking: false, text: 'Adds currency.' } } });
    const c1 = out.changes.find((c) => c.id === 'C1');
    expect(c1.apiImpact).toEqual({ breaking: true, text: 'Adds currency.' }); // breaking NOT overridden
  });

  it('admits a grounded Tier-B regression', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{ probeChangeId: 'C1', node: 'a', severity: 'high', title: 'Under-charges', evidence: [{ file: 'src/b.ts', line: 4, snippet: [] }], explanation: 'b passes no currency.' }],
    });
    const reg = out.findings.find((f) => f.kind === 'behavioural-regression');
    expect(reg.source).toBe('inferred');
    expect(reg.evidence[0].file).toBe('src/b.ts');
  });

  it('drops a Tier-B regression that cites a file outside the probe', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{ probeChangeId: 'C1', node: 'a', severity: 'high', title: 'x', evidence: [{ file: 'src/NOT-A-CONSUMER.ts', line: 1, snippet: [] }], explanation: 'y' }],
    });
    expect(out.findings.some((f) => f.kind === 'behavioural-regression')).toBe(false);
  });

  it('drops a Tier-B regression referencing an unknown probe', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{ probeChangeId: 'C999', node: 'a', severity: 'high', title: 'x', evidence: [{ file: 'src/b.ts', line: 1, snippet: [] }], explanation: 'y' }],
    });
    expect(out.findings.some((f) => f.kind === 'behavioural-regression')).toBe(false);
  });
});
