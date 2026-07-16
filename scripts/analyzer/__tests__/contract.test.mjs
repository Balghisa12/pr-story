import { describe, it, expect } from 'vitest';
import { validateChangeset } from '../assemble.mjs';

const minimal = {
  pr: { number: 0, title: 't', branch: 'main', description: '' },
  graph: { nodes: [{ id: 'a', label: 'a.ts', kind: 'service' }], edges: [] },
  files: { a: { name: 'a.ts', path: 'src/a.ts', kind: 'service', role: null, lines: [], calls: [], calledBy: [], changes: [], reach: [] } },
  changes: [],
};

describe('findings schema', () => {
  it('accepts a changeset with a valid finding', () => {
    const cs = { ...minimal, findings: [{
      id: 'F1', kind: 'contract-delta', source: 'deterministic', changeId: 'C1', node: 'a',
      severity: 'high', confidence: 'high', title: 'Signature changed',
      evidence: [{ file: 'src/a.ts', line: 3, snippet: [] }],
      detail: { kind: 'contract-delta', was: 'f(a)', now: 'f(a,b)', breaking: true },
    }] };
    expect(() => validateChangeset(cs)).not.toThrow();
  });

  it('rejects a finding with no evidence', () => {
    const cs = { ...minimal, findings: [{
      id: 'F1', kind: 'side-effect', source: 'deterministic', changeId: 'C1', node: 'a',
      severity: 'low', confidence: 'medium', title: 'x', evidence: [],
      detail: { kind: 'side-effect', category: 'env', direction: 'added' },
    }] };
    expect(() => validateChangeset(cs)).toThrow();
  });

  it('rejects a bad finding source enum', () => {
    const cs = { ...minimal, findings: [{
      id: 'F1', kind: 'side-effect', source: 'BOGUS', changeId: 'C1', node: 'a',
      severity: 'low', confidence: 'medium', title: 'x',
      evidence: [{ file: 'src/a.ts', line: 1, snippet: [] }],
      detail: { kind: 'side-effect', category: 'env', direction: 'added' },
    }] };
    expect(() => validateChangeset(cs)).toThrow();
  });
});
