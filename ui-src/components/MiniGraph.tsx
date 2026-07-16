import type { Edge, Graph } from '../../schema/types';
import { layoutGraph } from './miniGraphLayout';

const W = 360;
const H = 240;
const MAX_NODES = 22; // never render more than this — keeps large PRs from freezing the browser

const kindColor: Record<string, string> = {
  route: 'var(--amber)', entry: 'var(--amber)', job: 'var(--violet)',
  service: 'var(--fg)', db: 'var(--cyan)', test: 'var(--fg-mute)', migration: 'var(--violet)',
};

function edgeKey(e: Edge) {
  return `${e[0]}->${e[1]}`;
}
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
  const riskSet = new Set(riskNodes ?? []);
  const hotEdges = new Set(highlightEdges.map(normKey));
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));

  // Only ever consider the current change's neighbourhood: the focus, its blast-radius nodes,
  // its risk nodes, and the endpoints of its highlighted edges. NOT the whole file graph.
  const relevant = [...new Set([focus, ...highlightNodes, ...riskSet, ...highlightEdges.flat()])]
    .filter((id) => nodeById.has(id));

  // Nothing downstream → don't render a graph at all.
  if (relevant.filter((id) => id !== focus).length === 0) {
    return (
      <div data-testid="graph-empty" style={{ padding: '14px 10px', fontSize: 12.5, color: 'var(--fg-mute)', fontStyle: 'italic' }}>
        No downstream files impacted by this change.
      </div>
    );
  }

  // Cap the node count: always keep the focus + every risk node, then fill.
  let ids = relevant;
  let hidden = 0;
  if (ids.length > MAX_NODES) {
    const must = [focus, ...[...riskSet].filter((id) => nodeById.has(id))];
    const mustSet = new Set(must);
    const rest = ids.filter((id) => !mustSet.has(id));
    ids = [...mustSet, ...rest.slice(0, Math.max(0, MAX_NODES - mustSet.size))];
    hidden = relevant.length - ids.length;
  }

  const shown = new Set(ids);
  const subNodes = ids.map((id) => nodeById.get(id)!);
  const subEdges = graph.edges.filter(([a, b]) => shown.has(a) && shown.has(b));
  const { positions } = layoutGraph({ nodes: subNodes, edges: subEdges }, focus, W, H);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="change blast radius" style={{ display: 'block' }}>
      {subEdges.map((e) => {
        const a = positions[e[0]];
        const b = positions[e[1]];
        if (!a || !b) return null;
        const hot = hotEdges.has(normKey(e));
        const risky = hot && (riskSet.has(e[0]) || riskSet.has(e[1]));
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
            opacity={risky ? 1 : hot ? 0.9 : 0.35}
            strokeLinecap="round"
          />
        );
      })}
      {subNodes.map((n) => {
        const p = positions[n.id];
        if (!p) return null;
        const isFocus = n.id === focus;
        const risky = riskSet.has(n.id);
        const color = risky ? 'var(--del)' : isFocus ? 'var(--amber)' : kindColor[n.kind] ?? 'var(--fg)';
        const labelRight = p.x < W * 0.62;
        return (
          <g
            key={n.id}
            data-testid={`node-${n.id}`}
            data-focus={isFocus ? 'true' : 'false'}
            data-dim="false"
            data-risk={risky ? 'true' : undefined}
            transform={`translate(${p.x},${p.y})`}
            style={{ cursor: 'pointer' }}
            onClick={() => onSelectFile(n.id)}
          >
            <title>{n.label}</title>
            {(isFocus || risky) && <circle r={13} fill={risky ? 'var(--del)' : 'var(--amber)'} opacity={risky ? 0.2 : 0.16} />}
            <circle r={risky ? 6.5 : isFocus ? 6 : 5} fill={color} stroke={risky ? 'var(--del)' : isFocus ? 'var(--amber)' : 'var(--bg)'} strokeWidth={risky || isFocus ? 1.5 : 1} />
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
          </g>
        );
      })}
      {hidden > 0 && (
        <text x={W / 2} y={H - 6} textAnchor="middle" fontSize={9} fontFamily="var(--mono)" fill="var(--fg-mute)">
          +{hidden} more
        </text>
      )}
    </svg>
  );
}
