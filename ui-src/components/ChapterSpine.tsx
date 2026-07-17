import { useEffect, useState } from 'react';
import type { Chapter, Change } from '../../schema/types';
import { typeColor } from '../theme';

const kindLabel: Record<string, string> = {
  signature: 'sig', new: 'new', callsite: 'call', test: 'test', migration: 'migr', refactor: 'refac',
};

// The walkthrough's table of contents: chapters collapsed by default, the current one expanded.
// Text-first and quiet — a single red dot marks a high-severity chapter, nothing else competes.
// A big PR reads as ~3–7 chapter lines instead of a flat wall of every change.
export function ChapterSpine({
  chapters,
  changes,
  currentId,
  onSelect,
}: {
  chapters: Chapter[];
  changes: Change[];
  currentId: string;
  onSelect: (id: string) => void;
}) {
  const byId = new Map(changes.map((c) => [c.id, c]));
  const currentChapter = chapters.find((ch) => ch.changeIds.includes(currentId));
  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(currentChapter ? [currentChapter.id] : chapters[0] ? [chapters[0].id] : []),
  );

  // Reading into a new chapter always opens it (you never end up "inside" a collapsed chapter).
  useEffect(() => {
    if (currentChapter) setExpanded((s) => (s.has(currentChapter.id) ? s : new Set(s).add(currentChapter.id)));
  }, [currentChapter?.id]);

  const toggle = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '14px 14px 10px' }}>
        <span className="eyebrow">Chapters</span>
        <span className="mono" style={{ fontSize: 10.5, color: 'var(--fg-mute)' }}>{chapters.length} chapters</span>
      </div>
      <div role="list">
        {chapters.map((ch, i) => {
          const isCurrent = ch.id === currentChapter?.id;
          const open = expanded.has(ch.id);
          const high = ch.severity === 'high';
          return (
            <div key={ch.id} role="listitem" data-testid={`chapter-${ch.id}`} data-current={isCurrent ? 'true' : 'false'} data-open={open ? 'true' : 'false'}>
              <button
                className="chapter-head"
                data-testid={`chapter-head-${ch.id}`}
                aria-expanded={open}
                onClick={() => toggle(ch.id)}
                style={{
                  width: '100%', font: 'inherit', textAlign: 'left', cursor: 'pointer', background: 'transparent',
                  border: 'none', borderLeft: `2px solid ${isCurrent ? 'var(--amber)' : 'transparent'}`,
                  padding: '12px 14px 4px', display: 'block',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'baseline', gap: 9 }}>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--fg-mute)', flexShrink: 0 }}>{i + 1}</span>
                  <span className="display" style={{ fontSize: 14.5, color: isCurrent ? 'var(--fg)' : 'var(--fg-dim)', fontWeight: 500, lineHeight: 1.25, flex: 1, minWidth: 0 }}>
                    {ch.title}
                  </span>
                  {high && (
                    <span
                      data-testid={`chapter-risk-${ch.id}`}
                      aria-label="high risk"
                      style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--del)', flexShrink: 0, alignSelf: 'center' }}
                    />
                  )}
                  <span className="mono" style={{ fontSize: 10.5, color: 'var(--fg-mute)', flexShrink: 0 }}>{ch.changeIds.length}</span>
                </span>
              </button>
              {ch.summary && (
                <div style={{ padding: '0 14px 10px 35px', fontSize: 12, lineHeight: 1.45, color: 'var(--fg-mute)', overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: open ? 3 : 2, WebkitBoxOrient: 'vertical' }}>
                  {ch.summary}
                </div>
              )}
              {open && (
                <div style={{ paddingBottom: 6 }}>
                  {ch.changeIds.map((cid) => {
                    const c = byId.get(cid);
                    if (!c) return null;
                    const derived = c.type === 'derived';
                    const active = c.id === currentId;
                    const color = typeColor[c.type];
                    return (
                      <div
                        key={c.id}
                        role="listitem"
                        data-testid={`spine-row-${c.id}`}
                        aria-current={active ? 'true' : 'false'}
                        onClick={() => onSelect(c.id)}
                        style={{
                          position: 'relative', display: 'flex', alignItems: 'center', gap: 8,
                          padding: '6px 14px 6px 35px', paddingLeft: derived ? 48 : 35, cursor: 'pointer',
                          background: active ? 'var(--raised)' : 'transparent',
                          boxShadow: active ? `inset 16px 0 30px -22px ${color}` : 'none',
                        }}
                      >
                        {derived && <span aria-hidden style={{ position: 'absolute', left: 33, color: 'var(--fg-mute)', fontSize: 11 }}>↳</span>}
                        <span aria-hidden style={{ width: 6, height: 6, borderRadius: '50%', flexShrink: 0, background: color }} />
                        <span className="mono" style={{ color: 'var(--fg-mute)', fontSize: 10.5, flexShrink: 0 }}>{c.id}</span>
                        <span style={{ fontSize: 12.5, color: active ? 'var(--fg)' : 'var(--fg-dim)', fontWeight: active ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                          {c.symbol}
                        </span>
                        <span className="mono" style={{ fontSize: 9, letterSpacing: '.06em', textTransform: 'uppercase', color: active ? color : 'var(--fg-mute)', flexShrink: 0 }}>
                          {kindLabel[c.kind] ?? c.kind}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
