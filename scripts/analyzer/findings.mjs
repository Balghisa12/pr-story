import { Node, SyntaxKind } from 'ts-morph';
import { loadBaseProject } from './baseProject.mjs';
import { fingerprint, diffContract } from './contract.mjs';
import { classifyKind } from './classify.mjs';
import { gitShowFile } from './git.mjs';
import { unlimitedBudget } from './budget.mjs';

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

const MAX_TYPECHECK_FILES = 2000; // above this, a full-program typecheck is too costly — degrade

export function detectUnupdatedCallers(ctx) {
  const { repo, changes, project, graph } = ctx;
  const budget = ctx.budget ?? unlimitedBudget();
  const changedPaths = changedPathSet(ctx);
  const out = [];

  const signatureChanges = changes.filter((c) => c.kind === 'signature');
  if (signatureChanges.length === 0) return out; // nothing to check → skip the whole (costly) pass

  // Head-project diagnostics indexed by "relPath:line" (a new type error at a call site is a bug).
  // A full-program typecheck is O(repo); skip it on very large projects (or when the budget is
  // already spent) and fall back to the structural arity check (medium confidence).
  const diagAt = new Set();
  // Count only first-party files: the scoped loader's resolveSourceFileDependencies() pulls in
  // node_modules .d.ts as tracked source files, which would otherwise inflate this past the
  // threshold on a small change and falsely trip the fallback.
  const firstPartyCount = project.getSourceFiles().filter((s) => !s.isInNodeModules()).length;
  const tooBigToTypecheck = firstPartyCount > MAX_TYPECHECK_FILES;
  if (!tooBigToTypecheck && !budget.exhausted()) {
    for (const d of project.getPreEmitDiagnostics()) {
      const sf = d.getSourceFile();
      if (!sf) continue;
      const rel = relOf(repo, sf);
      const start = d.getStart();
      if (typeof start !== 'number') continue;
      const line = sf.getLineAndColumnAtPos(start).line;
      diagAt.add(`${rel}:${line}`);
    }
  } else if (tooBigToTypecheck) {
    console.error(`[analyze] skipping full typecheck for un-updated-caller detection (${firstPartyCount} files > ${MAX_TYPECHECK_FILES}); using structural arity check (medium confidence).`);
  }

  for (const c of signatureChanges) {
    const sf = sfForChange(ctx, c);
    const decl = declFor(sf, c.symbol);
    if (!decl) continue;
    const expected = fingerprint(decl);

    const refs = budget.refs(decl);
    if (!refs) break; // budget exhausted → stop probing (partial)
    for (const r of refs) {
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

// Is `decl` referenced from any test file in the head project?
function referencedByTest(decl, repo) {
  if (!decl || typeof decl.findReferences !== 'function') return false;
  for (const r of decl.findReferences()) {
    for (const ref of r.getReferences()) {
      if (ref.isDefinition()) continue;
      if (classifyKind(relOf(repo, ref.getNode().getSourceFile())) === 'test') return true;
    }
  }
  return false;
}

export function detectCoverageGaps(ctx) {
  const { repo, base, changes, graph, fileDiffs } = ctx;
  const out = [];

  // never-tested: a changed/new exported symbol with no referencing test.
  for (const c of changes) {
    if (classifyKind(c.file) === 'test') continue;
    const sf = sfForChange(ctx, c);
    const decl = declFor(sf, c.symbol);
    if (!decl || !decl.isExported?.()) continue;
    if (referencedByTest(decl, repo)) continue;
    const line = sf.getLineAndColumnAtPos(decl.getStart()).line;
    out.push({
      kind: 'coverage-gap',
      source: 'deterministic',
      changeId: c.id,
      node: nodeIdFor(graph, c.file),
      severity: 'low',
      confidence: 'high',
      title: `${c.symbol.replace(/\(\)$/, '')} has no referencing test`,
      evidence: [{ file: c.file, line, snippet: lineSnippet(sf, line) }],
      detail: { kind: 'coverage-gap', state: 'never-tested' },
    });
  }

  // test-removed: a deleted test file (base content) that referenced a symbol still in the changeset.
  const deletedTests = fileDiffs.filter((fd) => fd.status === 'D' && classifyKind(fd.path) === 'test');
  for (const fd of deletedTests) {
    const baseText = gitShowFile(repo, base, fd.path);
    if (!baseText) continue;
    for (const c of changes) {
      const bare = c.symbol.replace(/\(\)$/, '');
      if (!baseText.includes(bare)) continue; // cheap substring heuristic (flagged: not AST)
      out.push({
        kind: 'coverage-gap',
        source: 'deterministic',
        changeId: c.id,
        node: nodeIdFor(graph, c.file),
        severity: 'medium',
        confidence: 'medium',
        title: `Test for ${bare} was removed (${fd.path.split('/').pop()})`,
        evidence: [{ file: fd.path, line: 1, snippet: [{ t: 'del', text: `// removed test referencing ${bare}`, n: null }] }],
        detail: { kind: 'coverage-gap', state: 'test-removed' },
      });
    }
  }
  return out;
}

// Bump a coverage gap when the same change also has a contract-delta / side-effect / unupdated-caller.
export function escalateCoverage(findings) {
  const heavy = new Set(findings.filter((f) => f.kind === 'contract-delta' || f.kind === 'side-effect' || f.kind === 'unupdated-caller').map((f) => f.changeId));
  for (const f of findings) {
    if (f.kind === 'coverage-gap' && heavy.has(f.changeId) && f.severity === 'low') {
      f.severity = 'medium';
      f.title = `Behaviour changed but ${f.title}`;
    }
  }
}

export function detectFindings(ctx) {
  const raw = [
    ...detectContractDeltas(ctx),
    ...detectUnupdatedCallers(ctx),
    ...detectSideEffects(ctx),
    ...detectCoverageGaps(ctx),
  ];
  escalateCoverage(raw);
  // stable ordering: severity (high→low), then changeId, then kind
  const rank = { high: 0, medium: 1, low: 2 };
  raw.sort((a, b) =>
    (rank[a.severity] - rank[b.severity]) ||
    (a.changeId < b.changeId ? -1 : a.changeId > b.changeId ? 1 : 0) ||
    (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
  return raw.map((f, i) => ({ id: `F${i + 1}`, ...f }));
}
