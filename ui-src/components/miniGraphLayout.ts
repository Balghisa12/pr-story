import type { Graph } from '../../schema/types';

// BFS outward from focus (undirected) → level per node; x by level, y spread within level.
export function layoutGraph(graph: Graph, focus: string, width: number, height: number) {
  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const [a, b] of graph.edges) {
    adj.get(a)?.push(b);
    adj.get(b)?.push(a);
  }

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
  // Disconnected nodes go one level past the deepest connected node.
  let maxLevel = 0;
  for (const v of level.values()) maxLevel = Math.max(maxLevel, v);
  for (const n of graph.nodes) {
    if (!level.has(n.id)) level.set(n.id, maxLevel + 1);
  }
  for (const v of level.values()) maxLevel = Math.max(maxLevel, v);

  const byLevel = new Map<number, string[]>();
  for (const n of graph.nodes) {
    const l = level.get(n.id) as number;
    const arr = byLevel.get(l) ?? [];
    arr.push(n.id);
    byLevel.set(l, arr);
  }

  const pad = 24;
  const positions: Record<string, { x: number; y: number }> = {};
  const cols = Math.max(1, maxLevel);
  for (const [l, ids] of byLevel) {
    const x = pad + (cols === 0 ? 0 : (l / cols) * (width - 2 * pad));
    ids.forEach((id, i) => {
      const rows = ids.length;
      const y = rows === 1 ? height / 2 : pad + (i / (rows - 1)) * (height - 2 * pad);
      positions[id] = { x, y };
    });
  }
  return { positions };
}
