import type { Changeset } from '../../schema/types';

function Group({
  title, ids, prefix, labelFor, onClick,
}: {
  title: string; ids: string[]; prefix: string;
  labelFor: (id: string) => string; onClick: (id: string) => void;
}) {
  if (!ids.length) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ color: 'var(--fg-dim)', fontSize: 12 }}>{title}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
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
  onSelectFile,
  onSelectChange,
  onClose,
}: {
  changeset: Changeset;
  fileId: string;
  onSelectFile: (id: string) => void;
  onSelectChange: (id: string) => void;
  onClose: () => void;
}) {
  const file = changeset.files[fileId];
  if (!file) return null;
  const fileLabel = (id: string) => changeset.files[id]?.name ?? id;

  return (
    <div
      data-testid="drawer"
      style={{
        position: 'fixed', top: 0, right: 0, width: 380, height: '100vh',
        background: 'var(--bg-2)', borderLeft: '1px solid var(--line)', padding: 16, overflowY: 'auto',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono">{file.path}</span>
        <button className="pill" data-testid="drawer-close" onClick={onClose}>Esc ✕</button>
      </div>

      <p style={{ fontSize: 13, color: 'var(--fg-dim)', marginTop: 8 }}>
        {file.role ?? 'role: (not yet generated)'}
      </p>

      <div style={{ marginTop: 12 }}>
        <div style={{ color: 'var(--fg-dim)', fontSize: 12 }}>Lines this PR touches</div>
        {file.lines.map((l) => (
          <div key={l.changeId} className="mono">{l.range} — {l.note}</div>
        ))}
      </div>

      <Group title="Calls" ids={file.calls} prefix="calls" labelFor={fileLabel} onClick={onSelectFile} />
      <Group title="Called by" ids={file.calledBy} prefix="calledBy" labelFor={fileLabel} onClick={onSelectFile} />
      <Group title="Changed in" ids={file.changes} prefix="change" labelFor={(id) => id} onClick={onSelectChange} />
    </div>
  );
}
