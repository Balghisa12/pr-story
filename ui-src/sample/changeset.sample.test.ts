import { describe, it, expect } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import schema from '../../schema/changeset.schema.json';
import { sampleChangeset } from './changeset.sample';

describe('sampleChangeset', () => {
  it('validates against the changeset schema', () => {
    const ajv = new Ajv2020({ allErrors: true });
    const validate = ajv.compile(schema);
    const ok = validate(sampleChangeset);
    expect(validate.errors).toBeNull();
    expect(ok).toBe(true);
  });

  it('exercises every change type', () => {
    const types = new Set(sampleChangeset.changes.map((c) => c.type));
    expect(types).toEqual(new Set(['primary', 'derived', 'inferred']));
  });

  it('has at least one change reachable from an entry point', () => {
    expect(sampleChangeset.changes.some((c) => c.entryPoints.length > 0)).toBe(true);
  });

  it('graph node ids exactly match the keys of files', () => {
    const nodeIds = new Set(sampleChangeset.graph.nodes.map((n) => n.id));
    const fileKeys = new Set(Object.keys(sampleChangeset.files));
    expect(nodeIds).toEqual(fileKeys);
  });

  it('every derived change references an existing parent change', () => {
    const ids = new Set(sampleChangeset.changes.map((c) => c.id));
    for (const c of sampleChangeset.changes) {
      if (c.type === 'derived') {
        expect(c.parent).not.toBeNull();
        expect(ids.has(c.parent as string)).toBe(true);
      }
    }
  });
});
