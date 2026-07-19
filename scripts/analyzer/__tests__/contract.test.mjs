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

import { Project, SyntaxKind } from 'ts-morph';
import { fingerprint, diffContract } from '../contract.mjs';

function fnDecl(code) {
  const p = new Project({ useInMemoryFileSystem: true });
  const sf = p.createSourceFile('/x.ts', code);
  return sf.getFunctions()[0];
}

describe('contract fingerprint + diff', () => {
  it('detects an added required param as breaking', () => {
    const was = fingerprint(fnDecl('export function f(a: number): number { return a; }'));
    const now = fingerprint(fnDecl('export function f(a: number, b: number): number { return a; }'));
    const d = diffContract(was, now);
    expect(d.changed).toBe(true);
    expect(d.breaking).toBe(true);
  });

  it('treats an added optional param as changed but non-breaking', () => {
    const was = fingerprint(fnDecl('export function f(a: number): number { return a; }'));
    const now = fingerprint(fnDecl('export function f(a: number, b?: number): number { return a; }'));
    const d = diffContract(was, now);
    expect(d.changed).toBe(true);
    expect(d.breaking).toBe(false);
  });

  it('reports no change for identical signatures', () => {
    const was = fingerprint(fnDecl('export function f(a: number): number { return a; }'));
    const now = fingerprint(fnDecl('export function f(a: number): number { return a + 0; }'));
    expect(diffContract(was, now).changed).toBe(false);
  });

  it('flags an added throw as breaking', () => {
    const was = fingerprint(fnDecl('export function f(a: number): number { return a; }'));
    const now = fingerprint(fnDecl('export function f(a: number): number { if (a < 0) throw new RangeError("neg"); return a; }'));
    const d = diffContract(was, now);
    expect(d.changed).toBe(true);
    expect(d.breaking).toBe(true);
  });
});

describe('blocks schema', () => {
  it('accepts a changeset with a valid block', () => {
    const cs = { ...minimal, blocks: [{ id: 'B1', file: 'src/a.ts', title: 'x', explanation: 'y', changeIds: ['C1'] }] };
    expect(() => validateChangeset(cs)).not.toThrow();
  });
  it('rejects a block missing a required field', () => {
    const cs = { ...minimal, blocks: [{ id: 'B1', file: 'src/a.ts', title: 'x', changeIds: ['C1'] }] }; // no explanation
    expect(() => validateChangeset(cs)).toThrow();
  });
});
