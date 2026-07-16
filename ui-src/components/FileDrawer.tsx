import type { Change, Changeset } from '../../schema/types';

// Deterministic role fallback from the file's kind, so a drawer is never empty even before
// (or without) LLM narration. A narrated file.role always takes precedence.
const KIND_ROLE: Record<string, string> = {
  route: 'HTTP route handler — an entry point into the app.',
  entry: 'Application entry point.',
  job: 'Background job / worker.',
  service: 'Service module — business logic.',
  db: 'Data-access layer (repository / model / query).',
  test: 'Test coverage for this area.',
  migration: 'Database migration.',
};

function Group({
  title, ids, prefix, labelFor, onClick,
}: {
  title: string; ids: string[]; prefix: string;
  labelFor: (id: string) => string; onClick: (id: string) => void;
}) {
  if (!ids.length) return null;
  return (
    <div style={{ marginTop: 18 }}>
      <div className="eyebrow" style={{ marginBottom: 8 }}>{title}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {ids.map((id) => (
          <button key={id} className="pill" data-testid={`${prefix}-${id}`} onClick={() => onClick(id)}>
            {labelFor(id)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function FileDrawer({
  changeset,
  fileId,
  currentChange,
  onSelectFile,
  onSelectChange,
  onClose,
}: {
  changeset: Changeset;
  fileId: string;
  currentChange?: Change | null;
  onSelectFile: (id: string) => void;
  onSelectChange: (id: string) => void;
  onClose: () => void;
}) {
  const file = changeset.files[fileId];
  if (!file) return null;
  const fileLabel = (id: string) => changeset.files[id]?.name ?? id;

  // What the currently-selected change does to THIS file: the causally-linked change(s) here.
  const cur = currentChange ?? null;
  const impactHere = cur
    ? file.changes
        .filter((id) => id !== cur.id)
        .map((id) => changeset.changes.find((c) => c.id === id))
        .filter((c): c is Change => Boolean(c))
        .filter((c) => c.parent === cur.id || c.id === cur.parent || cur.relates.includes(c.id))
    : [];

  return (
    <div
      className="drawer drawer-in"
      data-testid="drawer"
      style={{
        position: 'fixed', top: 0, right: 0, width: 400, height: '100vh',
        background: 'var(--panel)', borderLeft: '1px solid var(--line-strong)',
        boxShadow: '-24px 0 60px -30px rgba(0,0,0,.8)', padding: '18px 20px', overflowY: 'auto', zIndex: 20,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <span className="badge" style={{ color: 'var(--fg-dim)' }}>{file.kind}</span>
        <button className="pill" data-testid="drawer-close" onClick={onClose}>esc ✕</button>
      </div>

      <div className="mono" style={{ fontSize: 13, marginTop: 12, color: 'var(--fg)', fontWeight: 500 }}>{file.name}</div>
      <div className="mono" style={{ fontSize: 11, color: 'var(--fg-mute)', marginTop: 2, wordBreak: 'break-all' }}>{file.path}</div>

      <p className="display" style={{ margin: '14px 0 0', fontSize: 14.5, lineHeight: 1.5, color: 'var(--fg-dim)' }}>
        {file.role ?? KIND_ROLE[file.kind] ?? 'Source module in the codebase.'}
      </p>

      {impactHere.length > 0 && cur && (
        <div style={{ marginTop: 16 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Effect of {cur.id} here</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {impactHere.map((c) => (
              <button
                key={c.id}
                data-testid={`impact-change-${c.id}`}
                onClick={() => onSelectChange(c.id)}
                style={{
                  textAlign: 'left', width: '100%', cursor: 'pointer', font: 'inherit', color: 'inherit',
                  background: 'var(--raised)', border: '1px solid var(--line)', borderLeft: '2px solid var(--cyan)',
                  borderRadius: 8, padding: '9px 11px',
                }}
              >
                <div className="mono" style={{ fontSize: 12, color: 'var(--fg)', marginBottom: 3 }}>{c.id} · {c.symbol}</div>
                <div style={{ fontSize: 12, lineHeight: 1.45, color: 'var(--fg-dim)' }}>
                  {c.why ?? 'A change in this file linked to the current one.'}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {file.lines.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Lines this PR touches</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {file.lines.map((l) => (
              <div key={l.changeId} className="mono" style={{ fontSize: 12, display: 'flex', gap: 10 }}>
                <span style={{ color: 'var(--amber)', flexShrink: 0 }}>{l.range}</span>
                <span style={{ color: 'var(--fg-dim)' }}>{l.note}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <Group title="Calls" ids={file.calls} prefix="calls" labelFor={fileLabel} onClick={onSelectFile} />
      <Group title="Called by" ids={file.calledBy} prefix="calledBy" labelFor={fileLabel} onClick={onSelectFile} />
      <Group title="Changed in" ids={file.changes} prefix="change" labelFor={(id) => id} onClick={onSelectChange} />
    </div>
  );
}
