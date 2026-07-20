import { Node, SyntaxKind } from 'ts-morph';
import { classifyKind } from './classify.mjs';
import { unlimitedBudget } from './budget.mjs';

function sfFor(project, repo, relPath) {
  return project.getSourceFile((f) => f.getFilePath().slice(repo.length + 1) === relPath);
}

// Find the declaration matching a signature unit (function by base name).
function declFor(sf, symbol) {
  const name = symbol.replace(/\(\)$/, '');
  return sf?.getFunction(name) ?? sf?.getVariableDeclaration(name) ?? null;
}

// Referencing units: unit indices whose changed lines contain a reference to `decl`.
function referencingUnits(decl, units, project, repo, selfIdx, budget) {
  const hits = new Set();
  const refs = budget.refs(decl);
  if (!refs) return hits; // budget exhausted → no causal links derived (partial)
  for (const r of refs) {
    for (const ref of r.getReferences()) {
      if (ref.isDefinition()) continue;
      const node = ref.getNode();
      if (node.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)) continue;
      const sf = node.getSourceFile();
      const relPath = sf.getFilePath().slice(repo.length + 1);
      const line = sf.getLineAndColumnAtPos(node.getStart()).line;
      units.forEach((u, i) => {
        if (i === selfIdx) return;
        if (u.file === relPath && u.changedNewLines.includes(line)) hits.add(i);
      });
    }
  }
  return hits;
}

export function assignCausality(units, project, repo, budget = unlimitedBudget()) {
  // stable order: file path, then first changed line
  const ordered = units
    .map((u, i) => ({ u, i }))
    .sort((a, b) =>
      a.u.file < b.u.file ? -1 : a.u.file > b.u.file ? 1 :
      (a.u.changedNewLines[0] ?? 0) - (b.u.changedNewLines[0] ?? 0),
    )
    .map((x) => x.u);

  const changes = ordered.map((u, idx) => ({
    id: `C${idx + 1}`,
    symbol: u.symbol,
    file: u.file,
    kind: u.kind,
    type: 'primary',
    parent: null,
    whySource: null,
    why: null,
    diff: u.diff,
    _changedNewLines: u.changedNewLines,
  }));

  // derive call sites from signature changes
  for (let i = 0; i < changes.length; i++) {
    if (changes[i].kind !== 'signature') continue;
    const sf = sfFor(project, repo, changes[i].file);
    const decl = declFor(sf, changes[i].symbol);
    const hits = referencingUnits(decl, ordered, project, repo, i, budget);
    for (const j of hits) {
      // don't turn another signature/new change into a derived callsite,
      // and leave test-file units to the inferred pass (tests follow, they don't cause)
      if (changes[j].kind === 'signature' || changes[j].kind === 'new') continue;
      if (classifyKind(changes[j].file) === 'test') continue;
      changes[j].type = 'derived';
      changes[j].kind = 'callsite';
      changes[j].parent = changes[i].id;
      changes[j].whySource = 'causal';
      changes[j].why = `Updated because ${changes[i].symbol} (${changes[i].id}) changed its signature.`;
    }
  }

  // inferred: test-file changes with no causal parent and no stated reason
  for (const c of changes) {
    if (c.type === 'primary' && classifyKind(c.file) === 'test') {
      c.type = 'inferred';
      c.whySource = 'inferred';
      c.why = null;
    }
  }

  // final ordering: roots (primary/inferred) in current order, each derived after its parent
  const byId = new Map(changes.map((c) => [c.id, c]));
  const childrenOf = new Map();
  const roots = [];
  for (const c of changes) {
    if (c.parent && byId.has(c.parent)) {
      (childrenOf.get(c.parent) ?? childrenOf.set(c.parent, []).get(c.parent)).push(c);
    } else roots.push(c);
  }
  const out = [];
  const visit = (c) => { out.push(c); for (const ch of childrenOf.get(c.id) ?? []) visit(ch); };
  roots.forEach(visit);
  return out; // each change retains _changedNewLines for Tasks 8 and 10; assemble omits it
}
