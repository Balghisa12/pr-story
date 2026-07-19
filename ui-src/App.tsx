import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Change, Changeset } from '../schema/types';
import { css } from './theme';
import { CausalSpine } from './components/CausalSpine';
import { ChapterSpine } from './components/ChapterSpine';
import { CodeView } from './components/CodeView';
import { Explanation } from './components/Explanation';
import { FileDrawer } from './components/FileDrawer';
import { MiniGraph } from './components/MiniGraph';
import { OverviewBar } from './components/OverviewBar';

export function fileIdByPath(changeset: Changeset, path: string): string | null {
  const bare = path.split(':')[0];
  const entry = Object.entries(changeset.files).find(([, f]) => f.path === bare);
  return entry ? entry[0] : null;
}

export function orderedChanges(changeset: Changeset): Change[] {
  const byId = new Map(changeset.changes.map((c) => [c.id, c]));
  const childrenOf = new Map<string, Change[]>();
  const roots: Change[] = [];
  for (const c of changeset.changes) {
    if (c.parent && byId.has(c.parent)) {
      const arr = childrenOf.get(c.parent) ?? [];
      arr.push(c);
      childrenOf.set(c.parent, arr);
    } else {
      roots.push(c);
    }
  }
  const out: Change[] = [];
  const visit = (node: Change) => {
    out.push(node);
    for (const child of childrenOf.get(node.id) ?? []) visit(child);
  };
  for (const root of roots) visit(root);
  return out;
}

// Reading order for navigation: when chapters exist, walk them in order (members within a
// chapter are already causal); otherwise fall back to the flat causal order.
export function readingOrder(changeset: Changeset): Change[] {
  const causal = orderedChanges(changeset);
  const chapters = changeset.chapters;
  if (!chapters || chapters.length === 0) return causal;
  const byId = new Map(changeset.changes.map((c) => [c.id, c]));
  const out: Change[] = [];
  const seen = new Set<string>();
  for (const ch of chapters) {
    for (const cid of ch.changeIds) {
      const c = byId.get(cid);
      if (c && !seen.has(cid)) { out.push(c); seen.add(cid); }
    }
  }
  for (const c of causal) if (!seen.has(c.id)) out.push(c); // safety net; merge is exhaustive
  return out;
}

export function App({ changeset }: { changeset: Changeset }) {
  const ordered = useMemo(() => readingOrder(changeset), [changeset]);
  const [currentChangeId, setCurrentChangeId] = useState(ordered[0]?.id ?? '');
  const [drawerFileId, setDrawerFileId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'unified' | 'split'>('unified');

  const move = useCallback(
    (delta: number) => {
      setCurrentChangeId((id) => {
        const i = ordered.findIndex((c) => c.id === id);
        const next = Math.min(ordered.length - 1, Math.max(0, i + delta));
        return ordered[next]?.id ?? id;
      });
    },
    [ordered],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowRight' || e.key === 'j') move(1);
      else if (e.key === 'ArrowLeft' || e.key === 'k') move(-1);
      else if (e.key === 'Escape') setDrawerFileId(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  const current = ordered.find((c) => c.id === currentChangeId) ?? ordered[0];
  const position = ordered.findIndex((c) => c.id === current?.id);

  // Chapter context: which chapter the current change belongs to, and whether we've just
  // entered it (current change is the chapter's first member) — the "book opener" moment.
  const chapters = changeset.chapters;
  const currentChapter = chapters?.find((ch) => ch.changeIds.includes(currentChangeId));
  const chapterPos = currentChapter ? (chapters!.findIndex((ch) => ch.id === currentChapter.id)) : -1;
  const atChapterStart = currentChapter?.changeIds[0] === currentChangeId;

  // The line numbers this specific change touches (from the file model), so the code view
  // can spotlight them when several changes share one file's diff.
  const currentFileId = current ? fileIdByPath(changeset, current.file) : null;
  const highlightLines = useMemo(() => {
    const set = new Set<number>();
    const f = currentFileId ? changeset.files[currentFileId] : undefined;
    if (f && current) {
      for (const ln of f.lines) {
        if (ln.changeId !== current.id) continue;
        const [a, b] = ln.range.split('-').map(Number);
        const hi = Number.isFinite(b) ? b : a;
        for (let n = a; n <= hi; n++) set.add(n);
      }
    }
    return set;
  }, [changeset, current, currentFileId]);

  if (ordered.length === 0) {
    return (
      <div className="app-empty" data-testid="app-empty"
        style={{ display: 'grid', placeItems: 'center', height: '100vh', color: 'var(--fg-dim)' }}>
        <style>{css}</style>
        <div style={{ textAlign: 'center' }}>
          <div className="display" style={{ fontSize: 22, color: 'var(--fg)' }}>Nothing to walk through</div>
          <div style={{ fontSize: 13, marginTop: 8, color: 'var(--fg-dim)' }}>
            This changeset has no changes. Run the analyzer on a diff that touches source files.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app" data-testid="app-root" data-current-change={currentChangeId}>
      <style>{css}</style>
      <header className="topbar" style={{ alignItems: 'center' }}>
        <span className="display" style={{ fontSize: 15, fontWeight: 600, color: 'var(--amber)', letterSpacing: '-.01em' }}>
          PR
        </span>
        <div data-testid="pr-header" style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 9, alignItems: 'baseline' }}>
            <span className="mono" style={{ color: 'var(--fg-mute)', fontSize: 11 }}>#{changeset.pr.number}</span>
            <span className="mono" style={{ color: 'var(--fg-mute)', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {changeset.pr.branch}
            </span>
          </div>
          <div className="display" style={{ fontSize: 16.5, fontWeight: 500, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {changeset.pr.title}
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
          <span className="mono" style={{ fontSize: 11, color: 'var(--fg-dim)' }}>
            {currentChapter && chapters && (
              <span data-testid="header-chapter" style={{ color: 'var(--fg-mute)' }}>ch {chapterPos + 1}/{chapters.length} · </span>
            )}
            {position + 1}<span style={{ color: 'var(--fg-mute)' }}> / {ordered.length}</span>
          </span>
          <span className="eyebrow" style={{ letterSpacing: '.1em' }}>← → navigate · esc close</span>
        </div>
      </header>
      <OverviewBar changeset={changeset} />
      <div className="grid">
      <div className="col" data-testid="spine">
        {chapters && chapters.length > 0 ? (
          <ChapterSpine chapters={chapters} changes={ordered} currentId={currentChangeId} onSelect={setCurrentChangeId} blocks={changeset.blocks} />
        ) : (
          <CausalSpine changes={ordered} currentId={currentChangeId} onSelect={setCurrentChangeId} />
        )}
      </div>
      <div className="col" data-testid="code">
        {currentChapter && (
          <div
            data-testid="chapter-opener"
            style={{ padding: '12px 16px', borderBottom: '1px solid var(--line)', background: 'var(--panel)' }}
          >
            <div className="eyebrow">Chapter {chapterPos + 1} of {chapters!.length}</div>
            <div className="display" style={{ fontSize: 15, fontWeight: 500, color: 'var(--fg)', marginTop: 3 }}>{currentChapter.title}</div>
            {atChapterStart && currentChapter.summary && (
              <p data-testid="chapter-summary" style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.5, color: 'var(--fg-dim)', maxWidth: '72ch' }}>
                {currentChapter.summary}
              </p>
            )}
          </div>
        )}
        <CodeView
          change={current}
          highlightLines={highlightLines}
          viewMode={viewMode}
          onToggleView={() => setViewMode((m) => (m === 'unified' ? 'split' : 'unified'))}
          onOpenFile={(path) => setDrawerFileId(fileIdByPath(changeset, path))}
        />
      </div>
      <div className="col" data-testid="explanation">
        <Explanation
          change={current}
          onSelectChange={setCurrentChangeId}
          onOpenFile={(path) => setDrawerFileId(fileIdByPath(changeset, path))}
          onOpenNode={(id) => setDrawerFileId(id)}
          nodeLabel={(id) => changeset.files[id]?.name ?? id}
          graphSlot={
            <MiniGraph
              graph={changeset.graph}
              focus={current.focus}
              highlightNodes={current.nodes}
              highlightEdges={current.edges}
              riskNodes={(current.risks ?? []).map((r) => r.node)}
              onSelectFile={setDrawerFileId}
            />
          }
        />
      </div>
      </div>
      {drawerFileId && (
        <FileDrawer
          changeset={changeset}
          fileId={drawerFileId}
          currentChange={current}
          onSelectFile={setDrawerFileId}
          onSelectChange={(id) => { setCurrentChangeId(id); setDrawerFileId(null); }}
          onClose={() => setDrawerFileId(null)}
        />
      )}
    </div>
  );
}
