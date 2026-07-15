import { Node } from 'ts-morph';
import { classifyKind } from './classify.mjs';

function declPredicate(a) {
  return (
    Node.isFunctionDeclaration(a) ||
    Node.isMethodDeclaration(a) ||
    Node.isClassDeclaration(a) ||
    Node.isInterfaceDeclaration(a) ||
    Node.isVariableStatement(a) ||
    Node.isTypeAliasDeclaration(a)
  );
}

function declName(decl) {
  if (Node.isFunctionDeclaration(decl) || Node.isMethodDeclaration(decl)) {
    return (decl.getName() ?? 'anonymous') + '()';
  }
  if (Node.isClassDeclaration(decl) || Node.isInterfaceDeclaration(decl) || Node.isTypeAliasDeclaration(decl)) {
    return decl.getName() ?? 'anonymous';
  }
  if (Node.isVariableStatement(decl)) {
    const d = decl.getDeclarations()[0];
    return d ? d.getName() : 'var';
  }
  return 'unknown';
}

// signature span = decl start line .. body start line (inclusive). No body → just the decl line.
function signatureLines(sf, decl) {
  const start = sf.getLineAndColumnAtPos(decl.getStart()).line;
  const body = typeof decl.getBody === 'function' ? decl.getBody() : undefined;
  const end = body ? sf.getLineAndColumnAtPos(body.getStart()).line : sf.getLineAndColumnAtPos(decl.getEnd()).line;
  return { start, end };
}

export function extractChangeUnits(fileDiffs, project, repo) {
  const units = [];
  for (const fd of fileDiffs) {
    if (fd.status === 'D') continue; // deletions produce no navigable unit in Phase 1
    const sf = project.getSourceFile((f) => f.getFilePath().slice(repo.length + 1) === fd.path);
    if (!sf) continue; // Phase 1 is TS-first: files ts-morph didn't load (non-TS, or outside tsconfig include) are not analyzed
    const fileKind = classifyKind(fd.path);
    const changedNewLines = fd.hunks
      .flatMap((h) => h.lines)
      .filter((l) => l.t === 'add' && typeof l.n === 'number')
      .map((l) => l.n)
      .sort((a, b) => a - b);

    // Group changed new-lines by enclosing declaration.
    const byDecl = new Map(); // decl node (or null) -> {decl, lines:Set}
    for (const n of changedNewLines) {
      let decl = null;
      if (sf) {
        const lastLine = sf.compilerNode.getLineStarts().length - 1;
        const pos = sf.compilerNode.getPositionOfLineAndCharacter(Math.min(n - 1, lastLine), 0);
        const node = sf.getDescendantAtPos(Math.min(pos, sf.getEnd() - 1));
        const found = node?.getFirstAncestor(declPredicate);
        if (found) decl = found;
      }
      const key = decl ?? 'file';
      if (!byDecl.has(key)) byDecl.set(key, { decl, lines: new Set() });
      byDecl.get(key).lines.add(n);
    }
    if (byDecl.size === 0) byDecl.set('file', { decl: null, lines: new Set() });

    // Emit declaration-scoped units first, then the file-level leftover unit.
    const groups = [...byDecl.values()].sort((a, b) => (a.decl ? 0 : 1) - (b.decl ? 0 : 1));
    for (const { decl, lines } of groups) {
      let kind;
      let symbol;
      if (!decl) {
        kind = fileKind === 'test' ? 'test' : fileKind === 'migration' ? 'migration' : 'refactor';
        symbol = fd.path.split('/').pop();
      } else {
        symbol = declName(decl);
        const declStartLine = sf.getLineAndColumnAtPos(decl.getStart()).line;
        const declEndLine = sf.getLineAndColumnAtPos(decl.getEnd()).line;
        const isNew = [...lines].every((n) => n >= declStartLine && n <= declEndLine) &&
          fd.hunks.flatMap((h) => h.lines).filter((l) => l.n && l.n >= declStartLine && l.n <= declEndLine)
            .every((l) => l.t === 'add');
        const sig = signatureLines(sf, decl);
        const hitsSignature = [...lines].some((n) => n >= sig.start && n <= sig.end);
        if (fileKind === 'test') kind = 'test';
        else if (fileKind === 'migration') kind = 'migration';
        else if (isNew) kind = 'new';
        else if (hitsSignature) kind = 'signature';
        else kind = 'refactor';
      }
      units.push({
        file: fd.path,
        symbol,
        kind,
        diff: fd.hunks.flatMap((h) => h.lines),
        changedNewLines: [...lines].sort((a, b) => a - b),
      });
    }
  }
  return units;
}
