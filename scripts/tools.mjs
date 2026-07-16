import { readFileSync } from 'node:fs';
import { runAnalyzer } from './analyze.mjs';
import { buildNarrationBrief } from './narration-brief.mjs';

function summarize(cs) {
  const byType = { primary: 0, derived: 0, inferred: 0 };
  const eps = new Set();
  for (const c of cs.changes) {
    byType[c.type] = (byType[c.type] ?? 0) + 1;
    for (const e of c.entryPoints) eps.add(e);
  }
  return { pr: cs.pr, total: cs.changes.length, byType, entryPoints: [...eps].sort() };
}

export function analyzePr({ repo, base, head = 'HEAD', out }) {
  const { changeset, out: writtenPath } = runAnalyzer({ repo, base, head, out, write: true });
  // `guidance` carries the narration brief so the model knows exactly what to fill next,
  // even when analyze_pr is called outside the skill.
  return { changesetPath: writtenPath, summary: summarize(changeset), guidance: buildNarrationBrief(changeset) };
}

export function getBlastRadius({ changesetPath, changeId }) {
  const cs = JSON.parse(readFileSync(changesetPath, 'utf8'));
  const c = cs.changes.find((x) => x.id === changeId);
  if (!c) return { error: `no change with id ${changeId}` };
  return {
    symbol: c.symbol,
    file: c.file,
    kind: c.kind,
    type: c.type,
    impacted: c.impacted,
    entryPoints: c.entryPoints,
    relates: c.relates,
  };
}

// Human-in-the-loop: Phase 2 NEVER posts. This is a dry-run preview only.
export function postReviewPreview({ comments }) {
  const preview = (comments ?? []).map((c) => ({
    changeId: c.changeId,
    location: c.line ? `${c.file}:${c.line}` : c.file,
    body: c.body,
  }));
  return {
    posted: false,
    reason: 'Human-in-the-loop posting is implemented in Phase 4; this is a dry-run preview.',
    preview,
  };
}
