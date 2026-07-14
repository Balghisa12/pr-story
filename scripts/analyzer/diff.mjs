// Minimal unified-diff parser. Emits per-file hunks with new-file line numbers.
const HUNK_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;
const GIT_HEADER_RE = /^diff --git a\/(.+) b\/(.+)$/;

export function parseDiff(unified) {
  const files = [];
  let file = null;
  let hunk = null;
  let newLine = 0;

  const lines = unified.split('\n');
  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      file = { path: null, oldPath: null, status: 'M', hunks: [] };
      // Seed path/oldPath from the header so binary/mode-only files (which
      // never emit ---/+++ lines) are not dropped later.
      const gm = GIT_HEADER_RE.exec(line);
      if (gm) {
        file.oldPath = gm[1];
        file.path = gm[2];
      }
      files.push(file);
      hunk = null;
      continue;
    }
    if (!file) continue;

    // Once a hunk is open, a @@ line starts a new hunk and everything else is
    // hunk content. Metadata (mode/rename/---/+++) is only recognized before
    // the first hunk of the file, so content lines like "+++ x" / "--- x"
    // (raw "++ x" / "-- x" adds/dels) are not misread as headers.
    const m = HUNK_RE.exec(line);
    if (m) {
      newLine = Number(m[2]);
      hunk = { oldStart: Number(m[1]), newStart: Number(m[2]), lines: [] };
      file.hunks.push(hunk);
      continue;
    }

    if (hunk) {
      if (line.startsWith('+')) hunk.lines.push({ t: 'add', text: line.slice(1), n: newLine++ });
      else if (line.startsWith('-')) hunk.lines.push({ t: 'del', text: line.slice(1), n: null });
      else if (line.startsWith(' ')) hunk.lines.push({ t: 'ctx', text: line.slice(1), n: newLine++ });
      // '\ No newline at end of file' and others are ignored
      continue;
    }

    if (line.startsWith('new file mode')) file.status = 'A';
    else if (line.startsWith('deleted file mode')) file.status = 'D';
    else if (line.startsWith('rename from ')) { file.status = 'R'; file.oldPath = line.slice(12); }
    else if (line.startsWith('rename to ')) file.path = line.slice(10);
    else if (line.startsWith('--- ')) {
      const p = line.slice(4);
      file.oldPath = p === '/dev/null' ? null : p.replace(/^a\//, '');
    } else if (line.startsWith('+++ ')) {
      const p = line.slice(4);
      if (p !== '/dev/null') file.path = p.replace(/^b\//, '');
    }
  }
  // path fallback for pure-mode changes
  for (const f of files) if (!f.path && f.oldPath) f.path = f.oldPath;
  return files.filter((f) => f.path);
}
