import { Node } from 'ts-morph';
import { fileIdFor } from './ids.mjs';

const HTTP = ['post', 'get', 'put', 'delete', 'patch'];

function rel(repo, sf) { return sf.getFilePath().slice(repo.length + 1); }

export function findEntryPoints(project, repo, kinds, idMap) {
  const eps = [];
  for (const sf of project.getSourceFiles()) {
    if (sf.isInNodeModules()) continue;
    const relPath = rel(repo, sf);
    const fileId = fileIdFor(idMap, relPath);
    if (!fileId) continue;
    const kind = kinds[fileId];

    if (kind === 'route') {
      sf.forEachDescendant((node) => {
        if (!Node.isCallExpression(node)) return;
        const expr = node.getExpression();
        if (!Node.isPropertyAccessExpression(expr)) return;
        const method = expr.getName().toLowerCase();
        if (!HTTP.includes(method)) return;
        const arg0 = node.getArguments()[0];
        if (arg0 && Node.isStringLiteral(arg0)) {
          eps.push({ label: `${method.toUpperCase()} ${arg0.getLiteralText()}`, fileId, fnName: null });
        }
      });
    } else if (kind === 'job') {
      for (const [name, decls] of sf.getExportedDeclarations()) {
        if (!decls.some((d) => Node.isFunctionDeclaration(d))) continue;
        eps.push({ label: `job:${name}`, fileId, fnName: name });
      }
    } else if (kind === 'entry') {
      for (const [name, decls] of sf.getExportedDeclarations()) {
        if (!decls.some((d) => Node.isFunctionDeclaration(d))) continue;
        eps.push({ label: `cli:${name}`, fileId, fnName: name });
      }
    }
  }
  return eps;
}
