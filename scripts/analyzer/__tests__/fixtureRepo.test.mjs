import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { buildFixtureRepo } from './fixtureRepo.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('buildFixtureRepo', () => {
  it('builds a repo with two distinct commits', () => {
    repo = buildFixtureRepo();
    expect(repo.base).toBeTruthy();
    expect(repo.head).toBeTruthy();
    expect(repo.base).not.toBe(repo.head);
  });

  it('has a diff between base and head touching the expected files', () => {
    repo = buildFixtureRepo();
    const names = execFileSync('git', ['diff', '--name-only', `${repo.base}..${repo.head}`], {
      cwd: repo.dir, encoding: 'utf8',
    }).trim().split('\n').sort();
    expect(names).toEqual([
      'src/jobs/retry.job.ts',
      'src/routes/checkout.ts',
      'src/services/payment.ts',
      'test/payment.test.ts',
    ]);
  });
});
