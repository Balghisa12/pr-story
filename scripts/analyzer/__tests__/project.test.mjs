import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('loadProject', () => {
  it('loads the repo source files (excluding node_modules)', () => {
    repo = buildFixtureRepo();
    const project = loadProject(repo.dir);
    const rels = project.getSourceFiles()
      .filter((s) => !s.isInNodeModules())
      .map((s) => s.getFilePath().slice(repo.dir.length + 1))
      .sort();
    expect(rels).toContain('src/services/payment.ts');
    expect(rels).toContain('src/routes/checkout.ts');
    expect(rels).toContain('test/payment.test.ts');
  });
});
