import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFixtureRepo } from '../analyzer/__tests__/fixtureRepo.mjs';
import { analyzePr, getBlastRadius, postReviewPreview } from '../tools.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('analyzePr', () => {
  it('writes a changeset and returns a summary', () => {
    repo = buildFixtureRepo();
    const out = join(repo.dir, 'changeset.json');
    const { changesetPath, summary, guidance } = analyzePr({ repo: repo.dir, base: repo.base, head: repo.head, out });
    expect(changesetPath).toBe(out);
    expect(summary.total).toBeGreaterThan(0);
    expect(typeof guidance).toBe('string');
    expect(guidance).toMatch(/## why/);
    expect(summary.byType.primary).toBeGreaterThan(0);
    expect(summary.byType.derived).toBeGreaterThan(0);
    expect(summary.entryPoints).toEqual(expect.arrayContaining(['POST /checkout', 'job:retryCharge']));
  });
});

describe('getBlastRadius', () => {
  it('returns blast-radius facts for a change id, or an error for an unknown id', () => {
    repo = buildFixtureRepo();
    const out = join(repo.dir, 'changeset.json');
    analyzePr({ repo: repo.dir, base: repo.base, head: repo.head, out });
    const cs = JSON.parse(readFileSync(out, 'utf8'));
    const sig = cs.changes.find((c) => c.kind === 'signature');
    const br = getBlastRadius({ changesetPath: out, changeId: sig.id });
    expect(br.symbol).toBe(sig.symbol);
    expect(br.entryPoints).toEqual(expect.arrayContaining(['POST /checkout', 'job:retryCharge']));
    expect(getBlastRadius({ changesetPath: out, changeId: 'C999' }).error).toBeTruthy();
  });
});

describe('postReviewPreview', () => {
  it('never posts — returns a dry-run preview', () => {
    const r = postReviewPreview({ comments: [{ changeId: 'C1', file: 'a.ts', line: 3, body: 'looks good' }] });
    expect(r.posted).toBe(false);
    expect(r.reason).toMatch(/phase 4/i);
    expect(r.preview).toHaveLength(1);
  });
});
