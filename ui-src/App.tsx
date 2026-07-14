import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Change, Changeset } from '../schema/types';
import { css } from './theme';
import { CausalSpine } from './components/CausalSpine';
import { CodeView } from './components/CodeView';
import { Explanation } from './components/Explanation';
import { FileDrawer } from './components/FileDrawer';
import { MiniGraph } from './components/MiniGraph';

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

export function App({ changeset }: { changeset: Changeset }) {
  const ordered = useMemo(() => orderedChanges(changeset), [changeset]);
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

  if (ordered.length === 0) {
    return (
      <div className="app-empty" data-testid="app-empty"
        style={{ display: 'grid', placeItems: 'center', height: '100vh', color: 'var(--fg-dim)' }}>
        <style>{css}</style>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 18, color: 'var(--fg)' }}>No changes detected</div>
          <div style={{ fontSize: 13, marginTop: 6 }}>This changeset has no changes to walk through.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="app" data-testid="app-root" data-current-change={currentChangeId}>
      <style>{css}</style>
      <div className="col" data-testid="spine">
        <div data-testid="pr-header"
          style={{ padding: '10px 12px', borderBottom: '1px solid var(--line)' }}>
          <div className="mono" style={{ color: 'var(--fg-dim)', fontSize: 12 }}>#{changeset.pr.number}</div>
          <div style={{ fontSize: 13, marginTop: 2 }}>{changeset.pr.title}</div>
        </div>
        <CausalSpine changes={ordered} currentId={currentChangeId} onSelect={setCurrentChangeId} />
      </div>
      <div className="col" data-testid="code">
        <CodeView
          change={current}
          viewMode={viewMode}
          onToggleView={() => setViewMode((m) => (m === 'unified' ? 'split' : 'unified'))}
          onOpenFile={(path) => setDrawerFileId(fileIdByPath(changeset, path))}
        />
      </div>
      <div className="col" data-testid="explanation">
        <Explanation
          change={current}
          onSelectChange={setCurrentChangeId}
          graphSlot={
            <MiniGraph
              graph={changeset.graph}
              focus={current.focus}
              highlightNodes={current.nodes}
              highlightEdges={current.edges}
              onSelectFile={setDrawerFileId}
            />
          }
        />
      </div>
      {drawerFileId && (
        <FileDrawer
          changeset={changeset}
          fileId={drawerFileId}
          onSelectFile={setDrawerFileId}
          onSelectChange={(id) => { setCurrentChangeId(id); setDrawerFileId(null); }}
          onClose={() => setDrawerFileId(null)}
        />
      )}
    </div>
  );
}
