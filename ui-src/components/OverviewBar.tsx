import { useState } from 'react';
import type { Changeset } from '../../schema/types';
import { typeColor } from '../theme';

// Full-width PR overview shown above the walkthrough: a big summary of what the PR does and
// the behaviour change, headline stats, and a clickable "story" of the primary changes.
export function OverviewBar({
  changeset,
  currentChangeId,
  onSelectChange,
}: {
  changeset: Changeset;
  currentChangeId: string;
  onSelectChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const changes = changeset.changes;
  const by: Record<string, number> = { primary: 0, derived: 0, inferred: 0 };
  for (const c of changes) by[c.type] = (by[c.type] ?? 0) + 1;
  const breaking = changes.filter((c) => c.apiImpact?.breaking).length;
  const highRisks = changes.flatMap((c) => c.risks ?? []).filter((r) => r.severity === 'high').length;
  const eps = [...new Set(changes.flatMap((c) => c.entryPoints))];
  const primaries = changes.filter((c) => c.type === 'primary');
  const summary = changeset.pr.summary ?? changeset.pr.description;

  const chip = (label: string, color?: string) => (
    <span className="badge" style={{ color: color ?? 'var(--fg-dim)', borderColor: color ? `${color}55` : 'var(--line-strong)' }}>
      {color && <span className="dot" />}{label}
    </span>
  );

  if (!open) {
    return (
      <section
        data-testid="overview"
        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 20px', borderBottom: '1px solid var(--line)', background: 'var(--panel)' }}
      >
        <button className="pill" data-testid="overview-toggle" onClick={() => setOpen(true)}>▸ Overview</button>
        <span className="mono" style={{ fontSize: 11.5, color: 'var(--fg-mute)' }}>
          {changes.length} changes{breaking ? ` · ${breaking} breaking` : ''}{highRisks ? ` · ${highRisks} risk` : ''}
        </span>
      </section>
    );
  }

  return (
    <section
      data-testid="overview"
      className="rise"
      style={{ padding: '16px 20px 18px', borderBottom: '1px solid var(--line)', background: 'linear-gradient(180deg, var(--panel), rgba(13,17,26,0))', maxHeight: '42vh', overflowY: 'auto' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span className="eyebrow">Overview · what this PR does</span>
        <button className="pill" data-testid="overview-toggle" onClick={() => setOpen(false)}>▾ collapse</button>
      </div>

      <p className="display" style={{ margin: '0 0 14px', fontSize: 17.5, lineHeight: 1.5, color: 'var(--fg)', maxWidth: '80ch' }}>
        {summary || 'No PR description available — run the analyzer with a described PR, or narrate a summary.'}
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 14 }}>
        {chip(`${changes.length} changes`)}
        {by.primary > 0 && chip(`${by.primary} primary`, typeColor.primary)}
        {by.derived > 0 && chip(`${by.derived} derived`, typeColor.derived)}
        {by.inferred > 0 && chip(`${by.inferred} inferred`, typeColor.inferred)}
        {chip(`${Object.keys(changeset.files).length} files`)}
        {breaking > 0 && chip(`${breaking} breaking`, 'var(--del)')}
        {highRisks > 0 && chip(`${highRisks} high risk`, 'var(--del)')}
        {eps.length > 0 && chip(`reaches ${eps.join(', ')}`, 'var(--amber)')}
      </div>

      {primaries.length > 0 && (
        <div>
          <div className="eyebrow" style={{ marginBottom: 8 }}>The changes</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {primaries.map((c) => {
              const active = c.id === currentChangeId;
              return (
                <button
                  key={c.id}
                  data-testid={`overview-change-${c.id}`}
                  onClick={() => onSelectChange(c.id)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', font: 'inherit', textAlign: 'left',
                    background: active ? 'var(--raised)' : 'var(--chip)', color: 'var(--fg)',
                    border: `1px solid ${active ? 'var(--line-strong)' : 'var(--line)'}`, borderRadius: 8, padding: '5px 10px',
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: typeColor[c.type], flexShrink: 0 }} />
                  <span className="mono" style={{ fontSize: 11, color: 'var(--fg-mute)' }}>{c.id}</span>
                  <span style={{ fontSize: 12.5 }}>{c.symbol}</span>
                  {c.apiImpact?.breaking && <span className="mono" style={{ fontSize: 9.5, color: 'var(--del)', letterSpacing: '.05em' }}>BREAKING</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
