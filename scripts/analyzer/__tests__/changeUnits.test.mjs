import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';
import { gitDiff } from '../git.mjs';
import { parseDiff } from '../diff.mjs';
import { extractChangeUnits } from '../changeUnits.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('extractChangeUnits', () => {
  it('groups diff lines into declaration-scoped units', () => {
    repo = buildFixtureRepo();
    const project = loadProject(repo.dir);
    const units = extractChangeUnits(parseDiff(gitDiff(repo.dir, repo.base, repo.head)), project, repo.dir);

    const paymentUnits = units.filter((u) => u.file === 'src/services/payment.ts');
    // processPayment signature change is present and classified as a signature change
    const proc = paymentUnits.find((u) => u.symbol === 'processPayment()');
    expect(proc).toBeTruthy();
    expect(proc.kind).toBe('signature');

    // the callsite files each produce a unit inside their handler
    const checkout = units.find((u) => u.file === 'src/routes/checkout.ts');
    expect(checkout.symbol).toBe('checkoutHandler()');
    // body-only call-site edit: its signature line is unchanged (only ctx padding),
    // so it must be a refactor, not a signature change (causal stage derives callsite later)
    expect(checkout.kind).toBe('refactor');

    // the Order interface is byte-identical in base and head → no unit at all
    expect(units.find((u) => u.symbol === 'Order')).toBeUndefined();

    // the test file's added function is classified test
    const test = units.find((u) => u.file === 'test/payment.test.ts');
    expect(test.kind).toBe('test');
  });
});
