import type { Change } from '../../schema/types';
import { typeColor } from '../theme';

export function CausalSpine({
  changes,
  currentId,
  onSelect,
}: {
  changes: Change[];
  currentId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div role="list">
      {changes.map((c) => {
        const derived = c.type === 'derived';
        const isCurrent = c.id === currentId;
        return (
          <div
            key={c.id}
            role="listitem"
            data-testid={`spine-row-${c.id}`}
            data-derived={derived ? 'true' : 'false'}
            aria-current={isCurrent ? 'true' : 'false'}
            onClick={() => onSelect(c.id)}
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'baseline',
              padding: '8px 12px',
              paddingLeft: derived ? 32 : 12,
              cursor: 'pointer',
              borderLeft: `3px solid ${typeColor[c.type]}`,
              background: isCurrent ? 'var(--bg-3)' : 'transparent',
            }}
          >
            <span className="mono" style={{ color: 'var(--fg-dim)' }}>{c.id}</span>
            <span style={{ fontSize: 13 }}>{c.symbol}</span>
          </div>
        );
      })}
    </div>
  );
}
