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

  it('does not mutate the input changeset', () => {
    const before = JSON.stringify(base);
    mergeNarration(base, { why: { C1: { text: 'x', source: 'pr' } }, roles: {} });
    expect(JSON.stringify(base)).toBe(before);
  });

  it('throws if the merged result violates the schema', () => {
    expect(() => mergeNarration(base, { why: { C1: { text: 'x', source: 'BOGUS' } }, roles: {} })).toThrow();
  });
});
