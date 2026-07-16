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
  riskNodes,
  onSelectFile,
}: {
  graph: Graph;
  focus: string;
  highlightNodes: string[];
  highlightEdges: Edge[];
  riskNodes?: string[];
  onSelectFile: (id: string) => void;
}) {
  const { positions } = layoutGraph(graph, focus, W, H);
  const hotNodes = new Set(highlightNodes);
  const hotEdges = new Set(highlightEdges.map(normKey));
  const riskSet = new Set(riskNodes ?? []);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="change blast radius" style={{ display: 'block' }}>
      {graph.edges.map((e) => {
        const a = positions[e[0]];
        const b = positions[e[1]];
        if (!a || !b) return null;
        const hot = hotEdges.has(normKey(e));
        const risky = hot && (riskSet.has(e[0]) || riskSet.has(e[1]));
        // gentle bow so overlapping edges stay legible
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2 - Math.min(26, Math.abs(b.x - a.x) * 0.18);
        return (
          <path
            key={edgeKey(e)}
            data-testid={`edge-${e[0]}-${e[1]}`}
            data-hot={hot ? 'true' : 'false'}
            data-risk={risky ? 'true' : undefined}
            d={`M ${a.x} ${a.y} Q ${mx} ${my} ${b.x} ${b.y}`}
            fill="none"
            stroke={risky ? 'var(--del)' : hot ? 'var(--cyan)' : 'var(--line-strong)'}
            strokeWidth={risky ? 2 : hot ? 1.75 : 1}
            opacity={risky ? 1 : hot ? 0.9 : 0.3}
            strokeLinecap="round"
          />
        );
      })}
      {graph.nodes.map((n) => {
        const p = positions[n.id];
        if (!p) return null;
        const isFocus = n.id === focus;
        const risky = riskSet.has(n.id);
        const hot = hotNodes.has(n.id) || risky;
        const dim = !hot;
        const color = risky ? 'var(--del)' : isFocus ? 'var(--amber)' : kindColor[n.kind] ?? 'var(--fg)';
        const labelRight = p.x < W * 0.62;
        const showLabel = hot || isFocus || risky;
        return (
          <g
            key={n.id}
            data-testid={`node-${n.id}`}
            data-focus={isFocus ? 'true' : 'false'}
            data-dim={dim ? 'true' : 'false'}
            data-risk={risky ? 'true' : undefined}
            transform={`translate(${p.x},${p.y})`}
            style={{ cursor: 'pointer' }}
            onClick={() => onSelectFile(n.id)}
          >
            <title>{n.label}</title>
            {(isFocus || risky) && <circle r={13} fill={risky ? 'var(--del)' : 'var(--amber)'} opacity={risky ? 0.2 : 0.16} />}
            <circle
              r={risky ? 6.5 : isFocus ? 6 : hot ? 5 : 3.5}
              fill={dim ? 'var(--line-strong)' : color}
              stroke={risky ? 'var(--del)' : isFocus ? 'var(--amber)' : dim ? 'transparent' : 'var(--bg)'}
              strokeWidth={risky || isFocus ? 1.5 : 1}
              opacity={dim ? 0.6 : 1}
            />
            {showLabel && (
              <text
                x={labelRight ? 11 : -11}
                y={3.5}
                textAnchor={labelRight ? 'start' : 'end'}
                fontSize={9.5}
                fontFamily="var(--mono)"
                fill={risky ? 'var(--del)' : isFocus ? 'var(--fg)' : 'var(--fg-dim)'}
                stroke="var(--panel)"
                strokeWidth={3}
                paintOrder="stroke"
                style={{ fontWeight: isFocus || risky ? 600 : 400 }}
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
