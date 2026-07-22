import { Project } from 'ts-morph';
import { join } from 'node:path';

// Load a type-aware ts-morph project from the target repo's tsconfig (the whole project).
export function loadProject(repo) {
  return new Project({
    tsConfigFilePath: join(repo, 'tsconfig.json'),
    skipAddingFilesFromTsConfig: false,
  });
}

// Load only the given files (repo-relative) + their resolved dependencies, using the repo's
// tsconfig for compiler options/paths but NOT pulling in the whole project. This is how a large
// monorepo stays bounded: findReferences then only searches the change's neighbourhood.
export function loadScopedProject(repo, relFiles) {
  const project = new Project({
    tsConfigFilePath: join(repo, 'tsconfig.json'),
    skipAddingFilesFromTsConfig: true,
  });
  project.addSourceFilesAtPaths(relFiles.map((f) => join(repo, f)));
  project.resolveSourceFileDependencies(); // add the imported files (types) of what we loaded
  return project;
}
