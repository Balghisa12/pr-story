// File kind from path convention. Order matters (migration before db, test before service).
export function classifyKind(relPath) {
  const p = relPath.toLowerCase();
  if (/(^|\/)migrations?\//.test(p) || /\.migration\.[cm]?tsx?$/.test(p)) return 'migration';
  if (/\.(test|spec)\.[cm]?tsx?$/.test(p) || /(^|\/)(test|tests|__tests__)\//.test(p)) return 'test';
  if (/(^|\/)routes?\//.test(p) || /\.route\.[cm]?tsx?$/.test(p)) return 'route';
  if (/(^|\/)jobs?\//.test(p) || /\.job\.[cm]?tsx?$/.test(p)) return 'job';
  if (/(^|\/)(db|repositor(y|ies)|models?)\//.test(p) || /\.(repo|repository|model|entity)\.[cm]?tsx?$/.test(p)) return 'db';
  if (/(^|\/)(cli|bin)\//.test(p) || /(^|\/)(main|index|server|app)\.[cm]?tsx?$/.test(p)) return 'entry';
  return 'service';
}

// A barrel re-exports other modules and declares nothing of its own.
export function isBarrel(sourceFile) {
  const hasReexport = sourceFile.getExportDeclarations().some((d) => d.getModuleSpecifier());
  if (!hasReexport) return false;
  const declares =
    sourceFile.getFunctions().length +
    sourceFile.getClasses().length +
    sourceFile.getInterfaces().length +
    sourceFile.getVariableStatements().length +
    sourceFile.getTypeAliases().length;
  return declares === 0;
}
