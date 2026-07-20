import { describe, it, expect } from 'vitest';
import { makeBudget, unlimitedBudget } from '../budget.mjs';

const fakeDecl = { findReferences: () => ['refset'] };

describe('makeBudget', () => {
  it('runs findReferences while under the call cap, then stops (partial)', () => {
    const b = makeBudget({ maxRefCalls: 2 });
    expect(b.refs(fakeDecl)).toEqual(['refset']); // 1
    expect(b.refs(fakeDecl)).toEqual(['refset']); // 2
    expect(b.refs(fakeDecl)).toBeNull();          // cap hit → null (caller treats as partial)
    expect(b.exhausted()).toBe(true);
    expect(b.reasons()).toContain('call-cap');
    expect(b.calls()).toBe(2);
  });

  it('returns [] for a null/invalid decl without spending budget', () => {
    const b = makeBudget({ maxRefCalls: 1 });
    expect(b.refs(null)).toEqual([]);
    expect(b.refs({})).toEqual([]);
    expect(b.calls()).toBe(0); // neither counted against the cap
    expect(b.exhausted()).toBe(false);
  });

  it('unlimitedBudget never exhausts', () => {
    const b = unlimitedBudget();
    for (let i = 0; i < 100; i++) expect(b.refs(fakeDecl)).toEqual(['refset']);
    expect(b.exhausted()).toBe(false);
  });
});
