import { describe, it, expect } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import schema from './changeset.schema.json';

// A minimal-but-complete object exercising the required top-level keys.
const minimal = {
  pr: { number: 1, title: 't', branch: 'b', description: 'd' },
  graph: { nodes: [{ id: 'a', label: 'a.ts', kind: 'service' }], edges: [['a', 'a']] },
  files: {
    a: {
      name: 'a.ts', path: 'src/a.ts', kind: 'service', role: null,
      lines: [{ range: '1-2', changeId: 'C1', note: 'n' }],
      calls: [], calledBy: [], changes: ['C1'], reach: [],
    },
  },
  changes: [
    {
      id: 'C1', symbol: 'f()', file: 'src/a.ts', kind: 'refactor', type: 'primary',
      parent: null, whySource: null, why: null,
      diff: [{ t: 'ctx', text: 'x', n: 1 }],
      callSites: [], impacted: [], entryPoints: [], relates: [],
      focus: 'a', nodes: ['a'], edges: [],
    },
  ],
};

describe('changeset.schema.json', () => {
  it('accepts a minimal valid changeset', () => {
    const ajv = new Ajv2020({ allErrors: true });
    const validate = ajv.compile(schema);
    const ok = validate(minimal);
    expect(validate.errors).toBeNull();
    expect(ok).toBe(true);
  });

  it('rejects a changeset missing a required top-level key', () => {
    const ajv = new Ajv2020({ allErrors: true });
    const validate = ajv.compile(schema);
    const { pr, ...noPr } = minimal;
    expect(validate(noPr)).toBe(false);
  });

  it('rejects an invalid change.type enum value', () => {
    const ajv = new Ajv2020({ allErrors: true });
    const validate = ajv.compile(schema);
    const bad = structuredClone(minimal);
    bad.changes[0].type = 'bogus';
    expect(validate(bad)).toBe(false);
  });
});
