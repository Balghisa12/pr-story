import { describe, it, expect } from 'vitest';
import { layoutGraph } from './miniGraphLayout';
import { sampleChangeset } from '../sample/changeset.sample';

describe('layoutGraph', () => {
  it('positions every node within the viewport', () => {
    const { positions } = layoutGraph(sampleChangeset.graph, 'payment', 320, 200);
    for (const node of sampleChangeset.graph.nodes) {
      const p = positions[node.id];
      expect(p).toBeDefined();
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(320);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(200);
    }
  });

  it('is deterministic for the same input', () => {
    const a = layoutGraph(sampleChangeset.graph, 'payment', 320, 200);
    const b = layoutGraph(sampleChangeset.graph, 'payment', 320, 200);
    expect(a.positions).toEqual(b.positions);
  });

  it('places the focus node at level 0 (leftmost column)', () => {
    const { positions } = layoutGraph(sampleChangeset.graph, 'payment', 320, 200);
    const focusX = positions['payment'].x;
    for (const id of Object.keys(positions)) {
      expect(positions[id].x).toBeGreaterThanOrEqual(focusX);
    }
  });
});
