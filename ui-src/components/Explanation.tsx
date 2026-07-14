import type { ReactNode } from 'react';
import type { Change } from '../../schema/types';
import { typeColor } from '../theme';

const sourceLabel = { pr: 'from PR', commit: 'from commit', causal: 'traced', inferred: 'inferred — verify' };

export function Explanation({
  change,
  onSelectChange,
  graphSlot,
}: {
  change: Change;
  onSelectChange: (id: string) => void;
  graphSlot?: ReactNode;
}) {
  const source = change.whySource;
  const inferred = source === 'inferred';
  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ fontWeight: 600 }}>Why</span>
        {source && (
          <span
            className="badge"
            data-testid="why-source"
            data-source={source}
            style={{
              color: inferred ? typeColor.inferred : 'var(--fg-dim)',
              border: `1px solid ${inferred ? typeColor.inferred : 'var(--line)'}`,
            }}
          >
            {sourceLabel[source]}
          </span>
        )}
      </div>
      <p style={{ color: 'var(--fg)', fontSize: 13, lineHeight: 1.5 }}>{change.why ?? '—'}</p>

      {graphSlot && <div style={{ margin: '16px 0' }}>{graphSlot}</div>}

      <div style={{ marginTop: 12 }}>
        <div style={{ color: 'var(--fg-dim)', fontSize: 12 }}>Reachable from</div>
        {change.entryPoints.length ? change.entryPoints.map((e) => (
          <div key={e} className="mono">{e}</div>
        )) : <div style={{ color: 'var(--fg-dim)' }}>—</div>}
      </div>

      <div style={{ marginTop: 12 }}>
        <div style={{ color: 'var(--fg-dim)', fontSize: 12 }}>Impacts</div>
        {change.impacted.length ? change.impacted.map((f) => (
          <div key={f} className="mono">{f}</div>
        )) : <div style={{ color: 'var(--fg-dim)' }}>—</div>}
      </div>

      {change.relates.length > 0 && (
        <div style={{ marginTop: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {change.relates.map((id) => (
            <button key={id} className="pill" data-testid={`relate-${id}`} onClick={() => onSelectChange(id)}>
              {id}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
