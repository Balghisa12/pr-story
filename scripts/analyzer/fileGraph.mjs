import { buildIdMap, fileIdFor } from './ids.mjs';
import { classifyKind, isBarrel } from './classify.mjs';

function rel(repo, sf) {
  return sf.getFilePath().slice(repo.length + 1);
}

// Follow a resolved import target through barrels to the concrete definition file(s).
function resolveThroughBarrels(target, seen = new Set()) {
  if (!target || seen.has(target)) return [];
  seen.add(target);
  if (!isBarrel(target)) return [target];
  const out = [];
  for (const ed of target.getExportDeclarations()) {
    const next = ed.getModuleSpecifierSourceFile();
    if (next) out.push(...resolveThroughBarrels(next, seen));
  }
  return out;
}

export function buildFileGraph(project, repo) {
  const files = project.getSourceFiles().filter((s) => !s.isInNodeModules());
  const paths = files.map((s) => rel(repo, s));
  const idMap = buildIdMap(paths);

  const kinds = {};
  for (const p of paths) kinds[fileIdFor(idMap, p)] = classifyKind(p);

  const calls = {};
  const calledBy = {};
  const edgeSet = new Set();
  for (const id of Object.values(idMap)) {
    calls[id] = [];
    calledBy[id] = [];
  }

  for (const sf of files) {
    const fromId = fileIdFor(idMap, rel(repo, sf));
    for (const imp of sf.getImportDeclarations()) {
      const direct = imp.getModuleSpecifierSourceFile();
      if (!direct || direct.isInNodeModules()) continue;
      for (const resolved of resolveThroughBarrels(direct)) {
        const toId = fileIdFor(idMap, rel(repo, resolved));
        if (!toId || toId === fromId) continue;
        const key = `${fromId}->${toId}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          calls[fromId].push(toId);
          calledBy[toId].push(fromId);
        }
      }
    }
  }
  const edges = [...edgeSet].map((k) => k.split('->'));
  return { idMap, kinds, calls, calledBy, edges };
}
