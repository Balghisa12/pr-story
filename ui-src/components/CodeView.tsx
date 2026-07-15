import { useState } from 'react';
import type { Change, DiffLine } from '../../schema/types';

const rowBg = { ctx: 'transparent', add: 'var(--add-bg)', del: 'var(--del-bg)' };
const signColor = { ctx: 'var(--fg-mute)', add: 'var(--add)', del: 'var(--del)' };
const sign = { ctx: '', add: '+', del: '-' };

function Line({ line }: { line: DiffLine }) {
  return (
    <div
      className="mono"
      data-testid="diff-line"
      data-t={line.t}
      style={{
        display: 'flex',
        background: rowBg[line.t],
        boxShadow: line.t === 'ctx' ? 'none' : `inset 2px 0 0 ${signColor[line.t]}`,
        whiteSpace: 'pre',
        lineHeight: '20px',
      }}
    >
      <span style={{ width: 46, textAlign: 'right', paddingRight: 12, color: 'var(--fg-mute)', userSelect: 'none', flexShrink: 0 }}>
        {line.n ?? ''}
      </span>
      <span style={{ width: 16, color: signColor[line.t], userSelect: 'none', flexShrink: 0 }}>{sign[line.t]}</span>
      <span style={{ color: line.t === 'ctx' ? 'var(--fg-dim)' : 'var(--fg)' }}>{line.text}</span>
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
  const parts = change.file.split('/');
  const name = parts.pop() ?? change.file;
  const dir = parts.join('/');
  const adds = change.diff.filter((l) => l.t === 'add').length;
  const dels = change.diff.filter((l) => l.t === 'del').length;

  return (
    <div style={{ padding: '16px 18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <div className="mono" style={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {dir && <span style={{ color: 'var(--fg-mute)' }}>{dir}/</span>}
          <span style={{ color: 'var(--fg)', fontWeight: 500 }}>{name}</span>
          <span style={{ marginLeft: 12, color: 'var(--add)' }}>+{adds}</span>
          <span style={{ marginLeft: 6, color: 'var(--del)' }}>−{dels}</span>
        </div>
        <button className="seg" data-testid="toggle-view" onClick={onToggleView} aria-label="Toggle diff view">
          <span className={viewMode === 'unified' ? 'seg-on' : ''}>Unified</span>
          <span className={viewMode === 'split' ? 'seg-on' : ''}>Split</span>
        </button>
      </div>

      <div className="codeblock">
        {viewMode === 'unified' ? (
          <div>{change.diff.map((l, i) => <Line key={i} line={l} />)}</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            <div data-testid="pane-before" style={{ borderRight: '1px solid var(--line)' }}>
              {change.diff.filter((l) => l.t !== 'add').map((l, i) => <Line key={i} line={l} />)}
            </div>
            <div data-testid="pane-after">
              {change.diff.filter((l) => l.t !== 'del').map((l, i) => <Line key={i} line={l} />)}
            </div>
          </div>
        )}
      </div>

      {change.callSites.length > 0 && (
        <div style={{ marginTop: 22 }}>
          <div className="eyebrow" style={{ marginBottom: 10 }}>Where it's used</div>
          {change.callSites.map((cs, i) => (
            <div key={i} style={{ marginBottom: 8 }}>
              <div
                data-testid={`callsite-${i}`}
                className="mono"
                onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}
                style={{
                  cursor: 'pointer', fontSize: 12, display: 'flex', gap: 8, alignItems: 'center',
                  padding: '6px 10px', borderRadius: 7, border: '1px solid var(--line)', background: 'var(--panel)',
                }}
              >
                <span style={{ color: 'var(--fg-mute)' }}>{open[i] ? '▾' : '▸'}</span>
                <span style={{ color: 'var(--fg)' }}>{cs.where}</span>
                <span
                  style={{ marginLeft: 'auto', color: 'var(--cyan)' }}
                  onClick={(e) => { e.stopPropagation(); onOpenFile(cs.file); }}
                >
                  {cs.file}
                </span>
              </div>
              {open[i] && (
                <div className="codeblock" style={{ marginTop: 4 }}>
                  {cs.snippet.map((l, j) => <Line key={j} line={l} />)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
