import { useState } from 'react';
import type { Change, DiffLine } from '../../schema/types';

const bg = { ctx: 'transparent', add: 'rgba(62,200,120,0.12)', del: 'rgba(240,90,90,0.12)' };
const mark = { ctx: ' ', add: '+', del: '-' };

function Line({ line }: { line: DiffLine }) {
  return (
    <div className="mono" data-testid="diff-line" data-t={line.t}
      style={{ display: 'flex', gap: 12, background: bg[line.t], whiteSpace: 'pre' }}>
      <span style={{ width: 32, textAlign: 'right', color: 'var(--fg-dim)' }}>{line.n ?? ''}</span>
      <span>{mark[line.t]} {line.text}</span>
    </div>
  );
}

export function CodeView({
  change,
  viewMode,
  onToggleView,
  onOpenFile,
}: {
  change: Change;
  viewMode: 'unified' | 'split';
  onToggleView: () => void;
  onOpenFile: (path: string) => void;
}) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  return (
    <div style={{ padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <span className="mono" style={{ color: 'var(--fg-dim)' }}>{change.file}</span>
        <button className="pill" data-testid="toggle-view" onClick={onToggleView}>
          {viewMode === 'unified' ? 'Unified' : 'Split'}
        </button>
      </div>

      {viewMode === 'unified' ? (
        <div>{change.diff.map((l, i) => <Line key={i} line={l} />)}</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div data-testid="pane-before">
            {change.diff.filter((l) => l.t !== 'add').map((l, i) => <Line key={i} line={l} />)}
          </div>
          <div data-testid="pane-after">
            {change.diff.filter((l) => l.t !== 'del').map((l, i) => <Line key={i} line={l} />)}
          </div>
        </div>
      )}

      {change.callSites.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ color: 'var(--fg-dim)', fontSize: 12, marginBottom: 6 }}>Where it's used</div>
          {change.callSites.map((cs, i) => (
            <div key={i} style={{ marginBottom: 6 }}>
              <div
                data-testid={`callsite-${i}`}
                className="mono"
                onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}
                style={{ cursor: 'pointer', color: 'var(--cyan)' }}
              >
                {open[i] ? '▾' : '▸'} {cs.where} — <span onClick={(e) => { e.stopPropagation(); onOpenFile(cs.file); }}>{cs.file}</span>
              </div>
              {open[i] && <div>{cs.snippet.map((l, j) => <Line key={j} line={l} />)}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
