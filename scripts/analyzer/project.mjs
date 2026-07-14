import { Project } from 'ts-morph';
import { join } from 'node:path';

// Load a type-aware ts-morph project from the target repo's tsconfig.
export function loadProject(repo) {
  return new Project({
    tsConfigFilePath: join(repo, 'tsconfig.json'),
    skipAddingFilesFromTsConfig: false,
  });
}
