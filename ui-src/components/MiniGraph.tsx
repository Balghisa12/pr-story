import type { Edge, Graph } from '../../schema/types';
import { layoutGraph } from './miniGraphLayout';

const W = 320;
const H = 200;

function edgeKey(e: Edge) {
  return `${e[0]}->${e[1]}`;
}

// Order-independent key for matching highlighted edges regardless of endpoint order.
function normKey(e: Edge) {
  return [e[0], e[1]].slice().sort().join('--');
}

export function MiniGraph({
  graph,
  focus,
  highlightNodes,
  highlightEdges,
  onSelectFile,
}: {
  graph: Graph;
  focus: string;
  highlightNodes: string[];
  highlightEdges: Edge[];
  onSelectFile: (id: string) => void;
}) {
  const { positions } = layoutGraph(graph, focus, W, H);
  const hotNodes = new Set(highlightNodes);
  const hotEdges = new Set(highlightEdges.map(normKey));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="change blast radius">
      {graph.edges.map((e) => {
        const a = positions[e[0]];
        const b = positions[e[1]];
        if (!a || !b) return null;
        const hot = hotEdges.has(normKey(e));
        return (
          <line key={edgeKey(e)} data-testid={`edge-${e[0]}-${e[1]}`}
            data-hot={hot ? 'true' : 'false'}
            x1={a.x} y1={a.y} x2={b.x} y2={b.y}
            stroke={hot ? 'var(--cyan)' : 'var(--line)'} strokeWidth={hot ? 2 : 1}
            opacity={hot ? 1 : 0.4} />
        );
      })}
      {graph.nodes.map((n) => {
        const p = positions[n.id];
        if (!p) return null;
        const isFocus = n.id === focus;
        const dim = !hotNodes.has(n.id);
        return (
          <g key={n.id} data-testid={`node-${n.id}`} data-focus={isFocus ? 'true' : 'false'}
            data-dim={dim ? 'true' : 'false'} transform={`translate(${p.x},${p.y})`}
            style={{ cursor: 'pointer', opacity: dim ? 0.35 : 1 }}
            onClick={() => onSelectFile(n.id)}>
            <circle r={isFocus ? 8 : 6} fill={isFocus ? 'var(--amber)' : 'var(--bg-3)'}
              stroke="var(--fg-dim)" />
            <text x={10} y={4} fontSize={9} fill="var(--fg-dim)">{n.label}</text>
          </g>
        );
      })}
    </svg>
  );
}
