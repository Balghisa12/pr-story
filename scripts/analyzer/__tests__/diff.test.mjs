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

  it('keeps binary files and does not treat +++/--- hunk content as headers', () => {
    // Hand-constructed diff string (not the fixture): a binary file with no
    // hunks, plus a normal file whose hunk adds "++ example" and deletes
    // "-- example" (raw lines "+++ example" / "--- example").
    const raw = [
      'diff --git a/img.png b/img.png',
      'index 0000000..1111111 100644',
      'Binary files a/img.png and b/img.png differ',
      'diff --git a/src/real.ts b/src/real.ts',
      'index 2222222..3333333 100644',
      '--- a/src/real.ts',
      '+++ b/src/real.ts',
      '@@ -1,2 +1,2 @@',
      ' context line',
      '--- example',
      '+++ example',
    ].join('\n');

    const files = parseDiff(raw);
    const byPath = Object.fromEntries(files.map((f) => [f.path, f]));

    // Binary file survives the final filter and keeps its header-seeded path.
    expect(byPath['img.png']).toBeDefined();
    expect(byPath['img.png'].path).toBe('img.png');

    // Normal file path was not corrupted by the "+++ example" content line.
    const real = byPath['src/real.ts'];
    expect(real).toBeDefined();
    expect(real.path).toBe('src/real.ts');

    const lines = real.hunks.flatMap((h) => h.lines);
    const added = lines.filter((l) => l.t === 'add');
    const deleted = lines.filter((l) => l.t === 'del');
    // "+++ example" is an add whose content is "++ example", not a header.
    expect(added.some((l) => l.text === '++ example')).toBe(true);
    // "--- example" is a del whose content is "-- example", not a header.
    expect(deleted.some((l) => l.text === '-- example')).toBe(true);
  });
});
