import type { Edge, Graph } from '../../schema/types';
import { layoutGraph } from './miniGraphLayout';

const W = 360;
const H = 240;

const kindColor: Record<string, string> = {
  route: 'var(--amber)', entry: 'var(--amber)', job: 'var(--violet)',
  service: 'var(--fg)', db: 'var(--cyan)', test: 'var(--fg-mute)', migration: 'var(--violet)',
};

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
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="change blast radius" style={{ display: 'block' }}>
      {graph.edges.map((e) => {
        const a = positions[e[0]];
        const b = positions[e[1]];
        if (!a || !b) return null;
        const hot = hotEdges.has(normKey(e));
        // gentle bow so overlapping edges stay legible
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2 - Math.min(26, Math.abs(b.x - a.x) * 0.18);
        return (
          <path
            key={edgeKey(e)}
            data-testid={`edge-${e[0]}-${e[1]}`}
            data-hot={hot ? 'true' : 'false'}
            d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
            fill="none"
            stroke={hot ? 'var(--cyan)' : 'var(--line-strong)'}
            strokeWidth={hot ? 1.75 : 1}
            opacity={hot ? 0.9 : 0.3}
            strokeLinecap="round"
          />
        );
      })}
      {graph.nodes.map((n) => {
        const p = positions[n.id];
        if (!p) return null;
        const isFocus = n.id === focus;
        const hot = hotNodes.has(n.id);
        const dim = !hot;
        const color = isFocus ? 'var(--amber)' : kindColor[n.kind] ?? 'var(--fg)';
        const labelRight = p.x < W * 0.62;
        return (
          <g
            key={n.id}
            data-testid={`node-${n.id}`}
            data-focus={isFocus ? 'true' : 'false'}
            data-dim={dim ? 'true' : 'false'}
            transform={`translate(${p.x},${p.y})`}
            style={{ cursor: 'pointer' }}
            onClick={() => onSelectFile(n.id)}
          >
            <title>{n.label}</title>
            {isFocus && <circle r={13} fill="var(--amber)" opacity={0.16} />}
            <circle
              r={isFocus ? 6 : hot ? 5 : 3.5}
              fill={dim ? 'var(--line-strong)' : color}
              stroke={isFocus ? 'var(--amber)' : dim ? 'transparent' : 'var(--bg)'}
              strokeWidth={isFocus ? 1.5 : 1}
              opacity={dim ? 0.6 : 1}
            />
            {(hot || isFocus) && (
              <text
                x={labelRight ? 11 : -11}
                y={3.5}
                textAnchor={labelRight ? 'start' : 'end'}
                fontSize={9.5}
                fontFamily="var(--mono)"
                fill={isFocus ? 'var(--fg)' : 'var(--fg-dim)'}
                stroke="var(--panel)"
                strokeWidth={3}
                paintOrder="stroke"
                style={{ fontWeight: isFocus ? 600 : 400 }}
              >
                {n.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
