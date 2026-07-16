import { Node, SyntaxKind } from 'ts-morph';
import { loadBaseProject } from './baseProject.mjs';
import { fingerprint, diffContract } from './contract.mjs';

export function relOf(repo, sf) { return sf.getFilePath().slice(repo.length + 1); }

export function declFor(sf, symbol) {
  const name = symbol.replace(/\(\)$/, '');
  return sf?.getFunction(name) ?? sf?.getVariableDeclaration(name) ?? sf?.getEnum?.(name) ?? null;
}

function sfForChange(ctx, change) {
  return ctx.project.getSourceFile((f) => relOf(ctx.repo, f) === change.file) ?? null;
}

// graph node id for a repo-relative path (falls back to the path itself).
export function nodeIdFor(graph, relPath) {
  return graph?.idMap?.[relPath] ?? relPath;
}

// One-line evidence snippet (as an add line) for a given 1-based line in a source file.
export function lineSnippet(sf, line) {
  const text = sf ? (sf.getFullText().split('\n')[line - 1] ?? '') : '';
  return [{ t: 'add', text, n: line }];
}

const CHANGED_TYPES = new Set(['signature', 'new', 'refactor', 'callsite']);

export function detectContractDeltas(ctx) {
  const { repo, base, changes, project, graph } = ctx;
  const relPaths = changes.map((c) => c.file);
  const baseProject = loadBaseProject(repo, base, relPaths);
  const out = [];

  for (const c of changes) {
    if (!CHANGED_TYPES.has(c.kind)) continue;
    const headSf = sfForChange(ctx, c);
    const headDecl = declFor(headSf, c.symbol);
    if (!headDecl || !headSf) continue;
    if (!headDecl.isExported?.()) continue; // only exported boundaries
    const baseSf = baseProject.getSourceFile((f) => f.getFilePath().slice(1) === c.file);
    const baseDecl = declFor(baseSf, c.symbol);
    if (!baseDecl) continue; // brand-new export → not a "delta" (Task 7 handles coverage)

    const was = fingerprint(baseDecl);
    const now = fingerprint(headDecl);
    const d = diffContract(was, now);
    if (!d.changed) continue;

    const line = headSf.getLineAndColumnAtPos(headDecl.getStart()).line;
    out.push({
      kind: 'contract-delta',
      source: 'deterministic',
      changeId: c.id,
      node: nodeIdFor(graph, c.file),
      severity: d.breaking ? 'high' : 'medium',
      confidence: was.resolved && now.resolved ? 'high' : 'medium',
      title: `${c.symbol.replace(/\(\)$/, '')} contract ${d.breaking ? 'broke' : 'changed'}`,
      evidence: [{ file: c.file, line, snippet: lineSnippet(headSf, line) }],
      detail: { kind: 'contract-delta', was: d.wasText, now: d.nowText, breaking: d.breaking },
    });
  }
  return out;
}

// Symbols that resolve to a known I/O module or global.
const IO_HINTS = [/(^|\/)fs$/, /(^|\/)http$/, /(^|\/)https$/, /(^|\/)net$/];
function isIoCall(callExpr) {
  const expr = callExpr.getExpression();
  const text = expr.getText();
  if (/^console\./.test(text) || /^fetch\b/.test(text)) return true;
  if (/\bfs\./.test(text) || /\breadFile|writeFile|createReadStream/.test(text)) return true;
  return IO_HINTS.some((re) => re.test(text));
}

export function detectSideEffects(ctx) {
  const { repo, changes, graph } = ctx;
  const out = [];
  for (const c of changes) {
    const sf = sfForChange(ctx, c);
    if (!sf) continue;
    const lines = new Set(c._changedNewLines ?? []);
    if (lines.size === 0) continue;
    const seen = new Set(); // dedupe category per change

    sf.forEachDescendant((n) => {
      const line = sf.getLineAndColumnAtPos(n.getStart()).line;
      if (!lines.has(line)) return;
      let category = null;
      let direction = 'added';

      // env: process.env access
      if (Node.isPropertyAccessExpression(n) && /^process\.env\b/.test(n.getText())) category = 'env';

      // io: known I/O call
      else if (Node.isCallExpression(n) && isIoCall(n)) category = 'io';

      // module-state: assignment whose target resolves to a module-level / imported binding
      else if (Node.isBinaryExpression(n) && n.getOperatorToken().getKind() === SyntaxKind.EqualsToken) {
        const left = n.getLeft();
        const idNode = Node.isPropertyAccessExpression(left) ? left.getExpression() : left;
        if (Node.isIdentifier(idNode)) {
          const decl = idNode.getSymbol()?.getDeclarations?.()[0];
          if (decl) {
            const isLocal = decl.getFirstAncestorByKind(SyntaxKind.FunctionDeclaration)
              || decl.getFirstAncestorByKind(SyntaxKind.MethodDeclaration)
              || decl.getFirstAncestorByKind(SyntaxKind.ArrowFunction);
            if (!isLocal) { category = 'module-state'; direction = 'modified'; }
          }
        }
      }

      if (!category || seen.has(category)) return;
      seen.add(category);
      out.push({
        kind: 'side-effect',
        source: 'deterministic',
        changeId: c.id,
        node: nodeIdFor(graph, c.file),
        severity: category === 'module-state' ? 'medium' : 'low',
        confidence: 'medium',
        title: `${c.symbol.replace(/\(\)$/, '')} introduces a ${category} side-effect`,
        evidence: [{ file: c.file, line, snippet: lineSnippet(sf, line) }],
        detail: { kind: 'side-effect', category, direction },
      });
    });
  }
  return out;
}

// Paths (repo-relative) changed in this PR — a caller in one of these was "updated with the PR".
function changedPathSet(ctx) {
  return new Set(ctx.fileDiffs.map((fd) => fd.path));
}

export function detectUnupdatedCallers(ctx) {
  const { repo, changes, project, graph } = ctx;
  const changedPaths = changedPathSet(ctx);
  const out = [];

  // Head-project diagnostics indexed by "relPath:line" (a new type error at a call site is a bug).
  const diagAt = new Set();
  for (const d of project.getPreEmitDiagnostics()) {
    const sf = d.getSourceFile();
    if (!sf) continue;
    const rel = relOf(repo, sf);
    const start = d.getStart();
    if (typeof start !== 'number') continue;
    const line = sf.getLineAndColumnAtPos(start).line;
    diagAt.add(`${rel}:${line}`);
  }

  for (const c of changes) {
    if (c.kind !== 'signature') continue;
    const sf = sfForChange(ctx, c);
    const decl = declFor(sf, c.symbol);
    if (!decl || typeof decl.findReferences !== 'function') continue;
    const expected = fingerprint(decl);

    for (const r of decl.findReferences()) {
      for (const ref of r.getReferences()) {
        if (ref.isDefinition()) continue;
        const node = ref.getNode();
        if (node.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)) continue;
        const refSf = node.getSourceFile();
        const rel = relOf(repo, refSf);
        if (changedPaths.has(rel)) continue;            // caller was updated in this PR
        const line = refSf.getLineAndColumnAtPos(node.getStart()).line;
        const call = node.getFirstAncestorByKind(SyntaxKind.CallExpression);
        if (!call) continue;

        const hasDiag = diagAt.has(`${rel}:${line}`);
        const argCount = call.getArguments().length;
        const required = expected.params.filter((p) => !p.optional).length;
        const arityMismatch = argCount < required;
        if (!hasDiag && !arityMismatch) continue;       // resolves fine → not stale

        out.push({
          kind: 'unupdated-caller',
          source: 'deterministic',
          changeId: c.id,
          node: nodeIdFor(graph, rel),
          severity: 'high',
          confidence: hasDiag ? 'high' : 'medium',
          title: `Stale caller of ${c.symbol.replace(/\(\)$/, '')} in ${rel.split('/').pop()}`,
          evidence: [{ file: rel, line, snippet: lineSnippet(refSf, line) }],
          detail: {
            kind: 'unupdated-caller',
            expected: `${c.symbol.replace(/\(\)$/, '')}(${expected.params.map((p) => p.name).join(', ')})`,
            actual: call.getText().split('\n')[0].slice(0, 120),
          },
        });
      }
    }
  }
  return out;
}
