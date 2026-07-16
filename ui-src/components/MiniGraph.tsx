import type { Edge, Graph } from '../../schema/types';
import { layoutGraph } from './miniGraphLayout';

const W = 360;
const H = 260;
const MAX_NODES = 22; // never render more — keeps large PRs legible + fast

const kindColor: Record<string, string> = {
  route: 'var(--amber)', entry: 'var(--amber)', job: 'var(--violet)',
  service: 'var(--fg)', db: 'var(--cyan)', test: 'var(--fg-mute)', migration: 'var(--violet)',
};

function edgeKey(e: Edge) {
  return `${e[0]}->${e[1]}`;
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
  const graphNodeIds = new Set(graph.nodes.map((n) => n.id));

  // Only the current change's neighbourhood — never the whole file graph. Note: edges come
  // from the change's OWN edges (highlightEdges), so we never scan graph.edges (can be 50k+).
  const relevant = [...new Set([focus, ...highlightNodes, ...riskSet, ...highlightEdges.flat()])]
    .filter((id) => graphNodeIds.has(id));

  if (relevant.filter((id) => id !== focus).length === 0) {
    return (
      <div data-testid="graph-empty" style={{ padding: '14px 10px', fontSize: 12.5, color: 'var(--fg-mute)', fontStyle: 'italic' }}>
        No downstream files impacted by this change.
      </div>
    );
  }

  let ids = relevant;
  let hidden = 0;
  if (ids.length > MAX_NODES) {
    const must = [focus, ...[...riskSet].filter((id) => graphNodeIds.has(id))];
    const mustSet = new Set(must);
    const rest = ids.filter((id) => !mustSet.has(id));
    ids = [...mustSet, ...rest.slice(0, Math.max(0, MAX_NODES - mustSet.size))];
    hidden = relevant.length - ids.length;
  }
  const shown = new Set(ids);
  const subNodes = graph.nodes.filter((n) => shown.has(n.id));
  const subEdges = highlightEdges.filter(([a, b]) => shown.has(a) && shown.has(b));
  const { positions } = layoutGraph({ nodes: subNodes, edges: subEdges }, focus, W, H);
  const cx = W / 2;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="change blast radius" style={{ display: 'block' }}>
      {subEdges.map((e) => {
        const a = positions[e[0]];
        const b = positions[e[1]];
        if (!a || !b) return null;
        const risky = riskSet.has(e[0]) || riskSet.has(e[1]);
        return (
          <line
            key={edgeKey(e)}
            data-testid={`edge-${e[0]}-${e[1]}`}
            data-hot="true"
            data-risk={risky ? 'true' : undefined}
            x1={a.x} y1={a.y} x2={b.x} y2={b.y}
            stroke={risky ? 'var(--del)' : 'var(--cyan)'}
            strokeWidth={risky ? 2 : 1.5}
            opacity={risky ? 1 : 0.85}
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
        const onRight = p.x >= cx;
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
              x={onRight ? 11 : -11}
              y={3.5}
              textAnchor={onRight ? 'start' : 'end'}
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
        <text x={cx} y={H - 6} textAnchor="middle" fontSize={9} fontFamily="var(--mono)" fill="var(--fg-mute)">
          +{hidden} more
        </text>
      )}
    </svg>
  );
}
