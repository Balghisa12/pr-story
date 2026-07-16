import type { Graph } from '../../schema/types';

// Radial "blast radius" layout: focus at the centre, neighbours on concentric rings by hop
// distance. Reads far better than a column when a change touches several files, and the
// concentric rings literally show how far the ripple reaches. Deterministic.
export function layoutGraph(graph: Graph, focus: string, width: number, height: number) {
  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const [a, b] of graph.edges) {
    adj.get(a)?.push(b);
    adj.get(b)?.push(a);
  }

  // BFS hop distance from the focus.
  const level = new Map<string, number>();
  const queue: string[] = [];
  if (adj.has(focus)) {
    level.set(focus, 0);
    queue.push(focus);
  }
  while (queue.length) {
    const cur = queue.shift() as string;
    for (const nb of adj.get(cur) ?? []) {
      if (!level.has(nb)) {
        level.set(nb, (level.get(cur) as number) + 1);
        queue.push(nb);
      }
    }
  }
  // Nodes disconnected from the focus sit one ring beyond the deepest connected node.
  let maxLevel = 0;
  for (const v of level.values()) maxLevel = Math.max(maxLevel, v);
  for (const n of graph.nodes) if (!level.has(n.id)) level.set(n.id, maxLevel + 1);
  for (const v of level.values()) maxLevel = Math.max(maxLevel, v);

  const byLevel = new Map<number, string[]>();
  for (const n of graph.nodes) {
    const l = level.get(n.id) as number;
    const arr = byLevel.get(l) ?? [];
    arr.push(n.id);
    byLevel.set(l, arr);
  }

  const cx = width / 2;
  const cy = height / 2;
  const pad = 26;
  const maxR = Math.max(1, Math.min(width, height) / 2 - pad);
  const positions: Record<string, { x: number; y: number }> = {};

  for (const [l, ids] of byLevel) {
    if (l === 0) {
      for (const id of ids) positions[id] = { x: cx, y: cy };
      continue;
    }
    const r = maxLevel > 0 ? (l / maxLevel) * maxR : maxR;
    const n = ids.length;
    ids.forEach((id, i) => {
      // even spread around the ring; per-level angular offset so rings don't line up
      const angle = (i / n) * 2 * Math.PI + l * 0.7;
      positions[id] = { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
    });
  }
  return { positions };
}
