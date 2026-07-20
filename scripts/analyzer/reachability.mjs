import { Node, SyntaxKind } from 'ts-morph';
import { unlimitedBudget } from './budget.mjs';

function rel(repo, sf) { return sf.getFilePath().slice(repo.length + 1); }

function declFor(sf, symbol) {
  const name = symbol.replace(/\(\)$/, '');
  return sf?.getFunction(name) ?? sf?.getVariableDeclaration(name) ?? null;
}

// Enclosing exported function name + its source file for a reference node.
function enclosingFn(node) {
  const fn = node.getFirstAncestor((a) => Node.isFunctionDeclaration(a));
  return fn && Node.isFunctionDeclaration(fn) ? fn : null;
}

// Files (repo-relative) that reference `decl`, excluding its own file.
function referencingFiles(decl, repo, ownFile, budget) {
  const files = new Set();
  const refs = budget.refs(decl);
  if (!refs) return files; // budget exhausted → treat as unknown (partial)
  for (const r of refs) {
    for (const ref of r.getReferences()) {
      if (ref.isDefinition()) continue;
      const node = ref.getNode();
      if (node.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)) continue;
      const f = rel(repo, node.getSourceFile());
      if (f !== ownFile) files.add(f);
    }
  }
  return files;
}

// Which entry-point labels transitively reach `decl` (≤ maxHops), via caller walk.
function reachingEntryPoints(decl, project, repo, entryPoints, budget, maxHops = 6) {
  const epByFn = new Map(); // "file#fn" -> [labels]
  for (const ep of entryPoints) {
    if (ep.fnName) {
      const key = `${epFileRel(project, repo, ep)}#${ep.fnName}`;
      epByFn.set(key, [...(epByFn.get(key) ?? []), ep.label]);
    }
  }
  const routeHandlers = entryPoints.filter((e) => e.fnName === null); // route .post(path, handler)

  const found = new Set();

  // Self-check: `decl` itself may be an entry point (its change sits directly on the path).
  const declName = decl?.getName?.();
  const declFile = decl ? rel(repo, decl.getSourceFile()) : null;
  if (declName && declFile) {
    for (const label of epByFn.get(`${declFile}#${declName}`) ?? []) found.add(label);
    for (const rh of routeHandlers) {
      if (rh._handlerName === declName && rh._fileRel === declFile) found.add(rh.label);
    }
  }

  const seen = new Set();
  let frontier = [decl];
  for (let hop = 0; hop < maxHops && frontier.length; hop++) {
    const next = [];
    for (const d of frontier) {
      const refs = budget.refs(d);
      if (!refs) return [...found]; // budget exhausted mid-walk → return what we have (partial)
      for (const r of refs) {
        for (const ref of r.getReferences()) {
          if (ref.isDefinition()) continue;
          const node = ref.getNode();
          if (node.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)) continue;
          const fn = enclosingFn(node);
          if (!fn) continue;
          const fnName = fn.getName();
          const fileRel = rel(repo, fn.getSourceFile());
          const key = `${fileRel}#${fnName}`;
          // is this function itself an entry point (job/cli export)?
          for (const label of epByFn.get(key) ?? []) found.add(label);
          // is it a route handler passed to .post('/x', handler)?
          for (const rh of routeHandlers) {
            if (routeHandlerName(project, repo, rh) === fnName && epFileRel(project, repo, rh) === fileRel) {
              found.add(rh.label);
            }
          }
          if (!seen.has(key)) { seen.add(key); next.push(fn); }
        }
      }
    }
    frontier = next;
  }
  return [...found];
}

function epFileRel(_project, _repo, ep) { return ep._fileRel; }       // set in computeReachability
function routeHandlerName(_project, _repo, rh) { return rh._handlerName; }

export function computeReachability(changes, project, repo, graph, entryPoints, budget = unlimitedBudget()) {
  // resolve fileRel + route handler name onto entry points once
  const idToPath = Object.fromEntries(Object.entries(graph.idMap).map(([p, id]) => [id, p]));
  for (const ep of entryPoints) {
    ep._fileRel = idToPath[ep.fileId];
    if (ep.fnName === null) ep._handlerName = resolveRouteHandler(project, repo, ep);
  }

  const perChange = {};
  let processed = 0;
  for (const c of changes) {
    // Budget guard: once exhausted, remaining changes get empty (valid) blast radius rather than
    // spinning on findReferences over a huge program.
    if (budget.exhausted()) {
      perChange[c.id] = { impacted: [], entryPoints: [] };
      continue;
    }
    const sf = project.getSourceFile((f) => rel(repo, f) === c.file);
    const decl = declFor(sf, c.symbol);
    const impacted = [...referencingFiles(decl, repo, c.file, budget)].sort();
    const eps = decl ? reachingEntryPoints(decl, project, repo, entryPoints, budget).sort() : [];
    perChange[c.id] = { impacted, entryPoints: eps };
    processed++;
  }
  if (budget.exhausted() && processed < changes.length) {
    console.error(`[analyze] reachability partial: budget exhausted (${budget.reasons().join(', ')}) after ${processed}/${changes.length} changes; remaining blast radius left empty.`);
  }

  // per-file reach chains for entry-point files (simple: [entryFileId, ...calls chain to leaf])
  const perFileReach = {};
  for (const ep of entryPoints) {
    const chain = [ep.fileId, ...(graph.calls[ep.fileId] ?? [])];
    perFileReach[ep.fileId] = [...new Set(chain)];
  }
  return { perChange, perFileReach };
}

// The function name passed as the 2nd arg of a route .post('/x', handler) call.
function resolveRouteHandler(project, repo, ep) {
  const sf = project.getSourceFile((f) => rel(repo, f) === ep._fileRel);
  let name = null;
  sf?.forEachDescendant((node) => {
    if (name || !Node.isCallExpression(node)) return;
    const expr = node.getExpression();
    if (!Node.isPropertyAccessExpression(expr)) return;
    const arg0 = node.getArguments()[0];
    const arg1 = node.getArguments()[1];
    if (arg0 && Node.isStringLiteral(arg0)) {
      const label = `${expr.getName().toUpperCase()} ${arg0.getLiteralText()}`;
      if (label === ep.label && arg1 && Node.isIdentifier(arg1)) name = arg1.getText();
    }
  });
  return name;
}
