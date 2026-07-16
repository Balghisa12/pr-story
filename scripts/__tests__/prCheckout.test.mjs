import { describe, it, expect } from 'vitest';
import { parsePrRef, checkoutPr } from '../pr-checkout.mjs';

describe('parsePrRef', () => {
  it('parses a PR URL, a number (with/without #), and a branch', () => {
    expect(parsePrRef('https://github.com/o/r/pull/482')).toEqual({ kind: 'number', value: '482' });
    expect(parsePrRef('482')).toEqual({ kind: 'number', value: '482' });
    expect(parsePrRef('#482')).toEqual({ kind: 'number', value: '482' });
    expect(parsePrRef('feature/foo')).toEqual({ kind: 'branch', value: 'feature/foo' });
  });
});

describe('checkoutPr', () => {
  it('uses `gh pr checkout` for a PR number, then reads HEAD', () => {
    const calls = [];
    const run = (args) => { calls.push(args.join(' ')); return args[1] === 'rev-parse' ? 'abc1234\n' : ''; };
    const out = checkoutPr('/repo', '482', run);
    expect(calls).toContain('gh pr checkout 482');
    expect(calls).toContain('git rev-parse --short HEAD');
    expect(out).toEqual({ kind: 'number', value: '482', head: 'abc1234' });
  });

  it('fetches + checks out a branch for a branch ref', () => {
    const calls = [];
    const run = (args) => { calls.push(args.join(' ')); return 'def5678\n'; };
    checkoutPr('/repo', 'feature/foo', run);
    expect(calls).toContain('git fetch origin feature/foo');
    expect(calls).toContain('git checkout feature/foo');
  });
});
