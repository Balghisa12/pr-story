import { useEffect, useRef, useState } from 'react';
import type { Change, DiffLine } from '../../schema/types';

const rowBg = { ctx: 'transparent', add: 'var(--add-bg)', del: 'var(--del-bg)' };
const signColor = { ctx: 'var(--fg-mute)', add: 'var(--add)', del: 'var(--del)' };
const sign = { ctx: '', add: '+', del: '-' };

function Line({ line, concerned, dimmed }: { line: DiffLine; concerned: boolean; dimmed: boolean }) {
  const shadows: string[] = [];
  if (line.t !== 'ctx') shadows.push(`inset 2px 0 0 ${signColor[line.t]}`);
  if (concerned) shadows.push('inset 0 0 0 999px rgba(242,178,62,.07)');
  return (
    <div
      className="mono"
      data-testid="diff-line"
      data-t={line.t}
      data-hl={concerned ? 'true' : undefined}
      style={{
        display: 'flex',
        background: rowBg[line.t],
        boxShadow: shadows.join(', ') || 'none',
        whiteSpace: 'pre',
        lineHeight: '20px',
        opacity: dimmed ? 0.32 : 1,
        transition: 'opacity .18s ease',
      }}
    >
      <span style={{ width: 46, textAlign: 'right', paddingRight: 12, color: concerned ? 'var(--amber)' : 'var(--fg-mute)', userSelect: 'none', flexShrink: 0 }}>
        {line.n ?? ''}
      </span>
      <span style={{ width: 16, color: signColor[line.t], userSelect: 'none', flexShrink: 0 }}>{sign[line.t]}</span>
      <span style={{ color: line.t === 'ctx' ? 'var(--fg-dim)' : 'var(--fg)' }}>{line.text}</span>
    </div>
  );
}

export function CodeView({
  change,
  highlightLines,
  viewMode,
  onToggleView,
  onOpenFile,
}: {
  change: Change;
  highlightLines?: Set<number>;
  viewMode: 'unified' | 'split';
  onToggleView: () => void;
  onOpenFile: (path: string) => void;
}) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const blockRef = useRef<HTMLDivElement>(null);

  const hasHl = !!highlightLines && highlightLines.size > 0;
  const concerned = (n: number | null | undefined) => hasHl && n != null && highlightLines!.has(n);
  const hot = hasHl ? [...highlightLines!].sort((a, b) => a - b) : [];
  const rangeLabel = hot.length ? `L${hot[0]}${hot[hot.length - 1] !== hot[0] ? '–' + hot[hot.length - 1] : ''}` : '';

  // scroll the spotlighted lines into view when the selected change changes
  useEffect(() => {
    if (!hasHl) return;
    const el = blockRef.current?.querySelector('[data-hl="true"]') as HTMLElement | null;
    try { el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); } catch { /* jsdom / older engines */ }
  }, [change.id, hasHl]);

  const parts = change.file.split('/');
  const name = parts.pop() ?? change.file;
  const dir = parts.join('/');
  const adds = change.diff.filter((l) => l.t === 'add').length;
  const dels = change.diff.filter((l) => l.t === 'del').length;

  const renderLines = (lines: DiffLine[]) =>
    lines.map((l, i) => <Line key={i} line={l} concerned={concerned(l.n)} dimmed={hasHl && !concerned(l.n)} />);

  return (
    <div style={{ padding: '16px 18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <div className="mono" style={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {dir && <span style={{ color: 'var(--fg-mute)' }}>{dir}/</span>}
          <span style={{ color: 'var(--fg)', fontWeight: 500 }}>{name}</span>
          {hasHl && (
            <span className="badge" style={{ marginLeft: 12, color: 'var(--amber)', borderColor: 'rgba(242,178,62,.4)' }}>
              {change.id} · {rangeLabel}
            </span>
          )}
          <span style={{ marginLeft: 12, color: 'var(--add)' }}>+{adds}</span>
          <span style={{ marginLeft: 6, color: 'var(--del)' }}>−{dels}</span>
        </div>
        <button className="seg" data-testid="toggle-view" onClick={onToggleView} aria-label="Toggle diff view">
          <span className={viewMode === 'unified' ? 'seg-on' : ''}>Unified</span>
          <span className={viewMode === 'split' ? 'seg-on' : ''}>Split</span>
        </button>
      </div>

      <div className="codeblock" ref={blockRef}>
        {viewMode === 'unified' ? (
          <div>{renderLines(change.diff)}</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
            <div data-testid="pane-before" style={{ borderRight: '1px solid var(--line)' }}>
              {renderLines(change.diff.filter((l) => l.t !== 'add'))}
            </div>
            <div data-testid="pane-after">
              {renderLines(change.diff.filter((l) => l.t !== 'del'))}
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
                  {cs.snippet.map((l, j) => <Line key={j} line={l} concerned={false} dimmed={false} />)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
