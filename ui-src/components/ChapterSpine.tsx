import { useEffect, useState } from 'react';
import type { Block, Chapter, Change } from '../../schema/types';
import { typeColor } from '../theme';

const kindLabel: Record<string, string> = {
  signature: 'sig', new: 'new', callsite: 'call', test: 'test', migration: 'migr', refactor: 'refac',
};

const baseName = (p: string) => p.split('/').pop() ?? p;

// Label a file within a chapter: just its basename, unless another file in the same chapter
// shares that basename (common in monorepos with per-app config files) — then add a parent dir
// so the rows are distinguishable rather than ten identical "korint.config.ts" lines.
function fileLabel(file: string, allFiles: string[]) {
  const base = baseName(file);
  const collides = allFiles.filter((f) => baseName(f) === base).length > 1;
  return collides ? file.split('/').slice(-2).join('/') : base;
}

// Group a chapter's changes by file, preserving first-appearance (causal) order.
function fileGroups(changeIds: string[], byId: Map<string, Change>) {
  const order: string[] = [];
  const map = new Map<string, string[]>();
  for (const cid of changeIds) {
    const file = byId.get(cid)?.file;
    if (!file) continue;
    if (!map.has(file)) { map.set(file, []); order.push(file); }
    map.get(file)!.push(cid);
  }
  return order.map((file) => ({ file, changeIds: map.get(file)! }));
}

// The walkthrough's table of contents: chapters → files → changes. Two levels of collapse keep a
// big PR to a handful of chapter lines; expanding a chapter shows file rows (not every change),
// and only the current file's changes are listed — so a 54-change chapter reads as ~a dozen files.
export function ChapterSpine({
  chapters,
  changes,
  currentId,
  onSelect,
  blocks,
}: {
  chapters: Chapter[];
  changes: Change[];
  currentId: string;
  onSelect: (id: string) => void;
  blocks?: Block[];
}) {
  const byId = new Map(changes.map((c) => [c.id, c]));
  const blocksByFile = new Map<string, Block[]>();
  for (const b of blocks ?? []) {
    if (!blocksByFile.has(b.file)) blocksByFile.set(b.file, []);
    blocksByFile.get(b.file)!.push(b);
  }
  const currentChapter = chapters.find((ch) => ch.changeIds.includes(currentId));
  const currentFile = byId.get(currentId)?.file;
  const fileKey = (chId: string, file: string) => `${chId}::${file}`;

  const [openChapters, setOpenChapters] = useState<Set<string>>(
    () => new Set(currentChapter ? [currentChapter.id] : chapters[0] ? [chapters[0].id] : []),
  );
  const [openFiles, setOpenFiles] = useState<Set<string>>(
    () => new Set(currentChapter && currentFile ? [fileKey(currentChapter.id, currentFile)] : []),
  );

  // Reading into a new location always opens the chapter and the file that contain it.
  useEffect(() => {
    if (currentChapter) setOpenChapters((s) => (s.has(currentChapter.id) ? s : new Set(s).add(currentChapter.id)));
    if (currentChapter && currentFile) {
      const k = fileKey(currentChapter.id, currentFile);
      setOpenFiles((s) => (s.has(k) ? s : new Set(s).add(k)));
    }
  }, [currentChapter?.id, currentFile]);

  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, id: string) => {
    const n = new Set(set);
    n.has(id) ? n.delete(id) : n.add(id);
    setter(n);
  };

  // Clicking a chapter enters it: open it and jump the walkthrough to its first change
  // (which drives the code + explanation panels and shows the chapter opener).
  const enterChapter = (ch: Chapter) => {
    setOpenChapters((s) => (s.has(ch.id) ? s : new Set(s).add(ch.id)));
    const first = ch.changeIds[0];
    if (first) onSelect(first);
  };

  const changeRow = (cid: string) => {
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
          padding: '5px 14px 5px 58px', cursor: 'pointer',
          background: active ? 'var(--raised)' : 'transparent',
          boxShadow: active ? `inset 16px 0 30px -22px ${color}` : 'none',
        }}
      >
        {derived && <span aria-hidden style={{ position: 'absolute', left: 44, color: 'var(--fg-mute)', fontSize: 11 }}>↳</span>}
        <span aria-hidden style={{ width: 6, height: 6, borderRadius: '50%', flexShrink: 0, background: color }} />
        <span style={{ fontSize: 12.5, color: active ? 'var(--fg)' : 'var(--fg-dim)', fontWeight: active ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
          {c.symbol}
        </span>
        <span className="mono" style={{ fontSize: 9, letterSpacing: '.06em', textTransform: 'uppercase', color: active ? color : 'var(--fg-mute)', flexShrink: 0 }}>
          {kindLabel[c.kind] ?? c.kind}
        </span>
      </div>
    );
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', padding: '14px 14px 10px' }}>
        <span className="eyebrow">Chapters</span>
        <span className="mono" style={{ fontSize: 10.5, color: 'var(--fg-mute)' }}>{chapters.length} chapters · {changes.length}</span>
      </div>
      <div role="list">
        {chapters.map((ch, i) => {
          const isCurrent = ch.id === currentChapter?.id;
          const open = openChapters.has(ch.id);
          const high = ch.severity === 'high';
          const groups = fileGroups(ch.changeIds, byId);
          return (
            <div key={ch.id} role="listitem" data-testid={`chapter-${ch.id}`} data-current={isCurrent ? 'true' : 'false'} data-open={open ? 'true' : 'false'}>
              <div
                className="chapter-head"
                style={{
                  display: 'flex', alignItems: 'flex-start', gap: 4,
                  borderLeft: `2px solid ${isCurrent ? 'var(--amber)' : 'transparent'}`,
                  background: isCurrent ? 'var(--raised)' : 'transparent',
                  padding: '10px 12px 10px 10px',
                }}
              >
                <button
                  data-testid={`chapter-toggle-${ch.id}`}
                  aria-expanded={open}
                  aria-label={open ? 'collapse chapter' : 'expand chapter'}
                  onClick={() => toggle(openChapters, setOpenChapters, ch.id)}
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--fg-mute)', fontSize: 10, lineHeight: '20px', padding: '0 3px', flexShrink: 0 }}
                >
                  {open ? '▾' : '▸'}
                </button>
                <button
                  data-testid={`chapter-head-${ch.id}`}
                  onClick={() => enterChapter(ch)}
                  style={{ flex: 1, minWidth: 0, background: 'transparent', border: 'none', textAlign: 'left', cursor: 'pointer', font: 'inherit', padding: 0 }}
                >
                  <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--fg-mute)', flexShrink: 0 }}>{i + 1}</span>
                    <span style={{ fontSize: 14, color: isCurrent ? 'var(--fg)' : 'var(--fg-dim)', fontWeight: 600, lineHeight: 1.35, flex: 1, minWidth: 0, letterSpacing: '-0.01em' }}>
                      {ch.title}
                    </span>
                    {high && (
                      <span data-testid={`chapter-risk-${ch.id}`} aria-label="high risk"
                        style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--del)', flexShrink: 0, alignSelf: 'center', marginTop: 4 }} />
                    )}
                    <span className="mono" style={{ fontSize: 10.5, color: 'var(--fg-mute)', flexShrink: 0 }}>{ch.changeIds.length}</span>
                  </span>
                  {ch.summary && (
                    <span style={{ display: 'block', marginTop: 5, fontSize: 12, lineHeight: 1.5, color: 'var(--fg-mute)' }}>
                      {ch.summary}
                    </span>
                  )}
                </button>
              </div>
              {open && (
                <div style={{ paddingBottom: 6 }}>
                  {groups.map((g) => {
                    const fk = fileKey(ch.id, g.file);
                    const label = fileLabel(g.file, groups.map((x) => x.file));
                    const fileOpen = openFiles.has(fk);
                    const hasCurrent = g.changeIds.includes(currentId);
                    return (
                      <div key={fk} data-testid={`file-group-${fk}`}>
                        <button
                          data-testid={`file-head-${fk}`}
                          aria-expanded={fileOpen}
                          onClick={() => toggle(openFiles, setOpenFiles, fk)}
                          style={{
                            width: '100%', font: 'inherit', textAlign: 'left', cursor: 'pointer', background: 'transparent', border: 'none',
                            display: 'flex', alignItems: 'center', gap: 8, padding: '5px 14px 5px 30px',
                            color: hasCurrent ? 'var(--fg-dim)' : 'var(--fg-mute)',
                          }}
                        >
                          <span aria-hidden style={{ fontSize: 9, color: 'var(--fg-mute)', width: 8, flexShrink: 0 }}>{fileOpen ? '▾' : '▸'}</span>
                          <span className="mono" style={{ fontSize: 11.5, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                          <span className="mono" style={{ fontSize: 10, color: 'var(--fg-mute)', flexShrink: 0 }}>{g.changeIds.length}</span>
                        </button>
                        {fileOpen && (() => {
                          // File → blocks → changes. Blocks group this file's units with an
                          // explanation; fall back to a flat change list when no blocks exist.
                          const fileBlocks = (blocksByFile.get(g.file) ?? [])
                            .map((b) => ({ block: b, members: b.changeIds.filter((id) => g.changeIds.includes(id)) }))
                            .filter((x) => x.members.length > 0);
                          if (fileBlocks.length === 0) return g.changeIds.map(changeRow);
                          return fileBlocks.map(({ block: b, members }) => (
                            <div key={b.id} data-testid={`block-${b.id}`}>
                              <button
                                data-testid={`block-head-${b.id}`}
                                onClick={() => members[0] && onSelect(members[0])}
                                style={{ width: '100%', font: 'inherit', textAlign: 'left', cursor: 'pointer', background: 'transparent', border: 'none', padding: '6px 14px 4px 44px', display: 'block' }}
                              >
                                <span style={{ display: 'flex', alignItems: 'baseline', gap: 7 }}>
                                  <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--fg-dim)', flex: 1, minWidth: 0, lineHeight: 1.3 }}>{b.title}</span>
                                  <span className="mono" style={{ fontSize: 9.5, color: 'var(--fg-mute)', flexShrink: 0 }}>{members.length}</span>
                                </span>
                                {b.explanation && (
                                  <span style={{ display: 'block', marginTop: 3, fontSize: 11.5, lineHeight: 1.45, color: 'var(--fg-mute)' }}>{b.explanation}</span>
                                )}
                              </button>
                              {members.map(changeRow)}
                            </div>
                          ));
                        })()}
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
