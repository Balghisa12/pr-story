// Minimal unified-diff parser. Emits per-file hunks with new-file line numbers.
const HUNK_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

export function parseDiff(unified) {
  const files = [];
  let file = null;
  let hunk = null;
  let newLine = 0;

  const lines = unified.split('\n');
  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      file = { path: null, oldPath: null, status: 'M', hunks: [] };
      files.push(file);
      hunk = null;
      continue;
    }
    if (!file) continue;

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
    } else {
      const m = HUNK_RE.exec(line);
      if (m) {
        newLine = Number(m[2]);
        hunk = { oldStart: Number(m[1]), newStart: Number(m[2]), lines: [] };
        file.hunks.push(hunk);
      } else if (hunk) {
        if (line.startsWith('+')) hunk.lines.push({ t: 'add', text: line.slice(1), n: newLine++ });
        else if (line.startsWith('-')) hunk.lines.push({ t: 'del', text: line.slice(1), n: null });
        else if (line.startsWith(' ')) hunk.lines.push({ t: 'ctx', text: line.slice(1), n: newLine++ });
        // '\ No newline at end of file' and others are ignored
      }
    }
  }
  // path fallback for pure-mode changes
  for (const f of files) if (!f.path && f.oldPath) f.path = f.oldPath;
  return files.filter((f) => f.path);
}
