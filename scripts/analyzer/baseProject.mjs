import { Project } from 'ts-morph';
import { join } from 'node:path';
import { gitShowFile } from './git.mjs';

export { gitShowFile };

// An in-memory ts-morph project holding the given files as they were at `base`.
// Cross-file type resolution is best-effort (only the passed files are present); callers
// treat unresolved types as lower-confidence rather than errors.
export function loadBaseProject(repo, base, relPaths) {
  const project = new Project({
    useInMemoryFileSystem: true,
    compilerOptions: { allowJs: true, skipLibCheck: true, noEmit: true },
  });
  for (const rel of [...new Set(relPaths)]) {
    const text = gitShowFile(repo, base, rel);
    if (text) project.createSourceFile(join('/', rel), text, { overwrite: true });
  }
  return project;
}
