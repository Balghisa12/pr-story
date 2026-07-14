import { gitShow } from './git.mjs';

export function headProvenance(repo, head) {
  const subject = gitShow(repo, head, '%s');
  const body = gitShow(repo, head, '%b');
  return { subject, body };
}

export function applyCommitProvenance(changes, provenance) {
  const subject = (provenance.subject ?? '').trim();
  if (!subject) return changes;
  for (const c of changes) {
    if (c.type === 'primary' && c.whySource === null) {
      c.whySource = 'commit';
      c.why = subject;
    }
  }
  return changes;
}
