import { validateChangeset } from './analyzer/assemble.mjs';
import { isMain } from './is-main.mjs';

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

// CLI: node merge-narration.mjs <changeset.json> <narration.json> [out.json]
if (isMain(import.meta.url)) {
  const { readFileSync, writeFileSync } = await import('node:fs');
  const [csPath, narrPath, outPath = csPath] = process.argv.slice(2);
  if (!csPath || !narrPath) {
    console.error('usage: node merge-narration.mjs <changeset.json> <narration.json> [out.json]');
    process.exit(1);
  }
  const merged = mergeNarration(
    JSON.parse(readFileSync(csPath, 'utf8')),
    JSON.parse(readFileSync(narrPath, 'utf8')),
  );
  writeFileSync(outPath, JSON.stringify(merged, null, 2) + '\n');
  console.log(`wrote ${outPath}`);
}
