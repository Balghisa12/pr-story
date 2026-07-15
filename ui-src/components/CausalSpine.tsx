import type { Change } from '../../schema/types';
import { typeColor } from '../theme';

const kindLabel: Record<string, string> = {
  signature: 'sig', new: 'new', callsite: 'call', test: 'test', migration: 'migr', refactor: 'refac',
};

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
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '14px 14px 10px' }}>
        <span className="eyebrow">Causal spine</span>
        <span className="mono" style={{ fontSize: 10.5, color: 'var(--fg-mute)' }}>{changes.length} changes</span>
      </div>
      <div role="list">
        {changes.map((c, i) => {
          const derived = c.type === 'derived';
          const isCurrent = c.id === currentId;
          const color = typeColor[c.type];
          return (
            <div
              key={c.id}
              role="listitem"
              className="spine-row rise"
              data-testid={`spine-row-${c.id}`}
              data-derived={derived ? 'true' : 'false'}
              aria-current={isCurrent ? 'true' : 'false'}
              onClick={() => onSelect(c.id)}
              style={{
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                padding: '9px 14px',
                paddingLeft: derived ? 30 : 14,
                cursor: 'pointer',
                borderLeft: `2px solid ${isCurrent ? color : 'transparent'}`,
                background: isCurrent ? 'var(--raised)' : 'transparent',
                boxShadow: isCurrent ? `inset 16px 0 30px -22px ${color}` : 'none',
                animationDelay: `${Math.min(i, 16) * 20}ms`,
              }}
            >
              {derived && (
                <span aria-hidden style={{ position: 'absolute', left: 15, color: 'var(--fg-mute)', fontSize: 12 }}>↳</span>
              )}
              <span
                aria-hidden
                style={{
                  width: 7, height: 7, borderRadius: '50%', flexShrink: 0,
                  background: color,
                  boxShadow: isCurrent ? `0 0 0 3px ${color}22` : 'none',
                }}
              />
              <span className="mono" style={{ color: 'var(--fg-mute)', fontSize: 11, flexShrink: 0 }}>{c.id}</span>
              <span
                style={{
                  fontSize: 13, color: isCurrent ? 'var(--fg)' : 'var(--fg-dim)', fontWeight: isCurrent ? 600 : 400,
                  overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1,
                }}
              >
                {c.symbol}
              </span>
              <span
                className="mono"
                style={{
                  fontSize: 9.5, letterSpacing: '.06em', textTransform: 'uppercase',
                  color: isCurrent ? color : 'var(--fg-mute)', flexShrink: 0,
                }}
              >
                {kindLabel[c.kind] ?? c.kind}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
