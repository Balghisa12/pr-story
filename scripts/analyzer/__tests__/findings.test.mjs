import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { buildFindingsRepo } from './findingsRepo.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('findings fixture repo', () => {
  it('diffs base..head touching the expected files', () => {
    repo = buildFindingsRepo();
    const names = execFileSync('git', ['diff', '--name-only', `${repo.base}..${repo.head}`], { cwd: repo.dir, encoding: 'utf8' })
      .trim().split('\n').sort();
    expect(names).toEqual(['src/config.ts', 'src/format.ts', 'src/invoice.ts', 'test/format.test.ts']);
  });
});
