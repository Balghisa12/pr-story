import { validateChangeset } from './analyzer/assemble.mjs';

// Apply LLM-produced narration to a changeset, enforcing the why-source trust hierarchy.
export function mergeNarration(changeset, narration) {
  const cs = structuredClone(changeset);
  const why = narration?.why ?? {};
  const roles = narration?.roles ?? {};

  for (const c of cs.changes) {
    const n = why[c.id];
    if (!n) continue;
    if (c.whySource === 'causal') continue; // never override a deterministic trace
    c.why = n.text;
    // inferred changes must stay labeled inferred regardless of what the narration claims
    c.whySource = c.type === 'inferred' ? 'inferred' : n.source;
  }

  for (const [fileId, role] of Object.entries(roles)) {
    if (cs.files[fileId]) cs.files[fileId].role = role;
  }

  validateChangeset(cs); // throws on any contract violation (e.g. bad whySource enum)
  return cs;
}
