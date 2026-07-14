import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { gitDiff } from '../git.mjs';
import { parseDiff } from '../diff.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('parseDiff', () => {
  it('parses the fixture diff into per-file hunks', () => {
    repo = buildFixtureRepo();
    const files = parseDiff(gitDiff(repo.dir, repo.base, repo.head));
    const byPath = Object.fromEntries(files.map((f) => [f.path, f]));

    expect(Object.keys(byPath).sort()).toEqual([
      'src/jobs/retry.job.ts',
      'src/routes/checkout.ts',
      'src/services/payment.ts',
      'test/payment.test.ts',
    ]);
    expect(byPath['src/services/payment.ts'].status).toBe('M');

    const payment = byPath['src/services/payment.ts'];
    const added = payment.hunks.flatMap((h) => h.lines).filter((l) => l.t === 'add');
    // the new signature line is among the added lines
    expect(added.some((l) => l.text.includes('idempotencyKey: string'))).toBe(true);
    // added/context lines carry a new-file line number; deletes carry null
    expect(added.every((l) => typeof l.n === 'number')).toBe(true);
    const deleted = payment.hunks.flatMap((h) => h.lines).filter((l) => l.t === 'del');
    expect(deleted.every((l) => l.n === null)).toBe(true);
  });
});
