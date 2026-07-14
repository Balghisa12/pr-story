import { describe, it, expect } from 'vitest';
import { buildIdMap, fileIdFor } from '../ids.mjs';
import { classifyKind } from '../classify.mjs';

describe('buildIdMap', () => {
  it('derives short stable ids and disambiguates collisions', () => {
    const map = buildIdMap([
      'src/services/payment.ts',
      'src/routes/checkout.ts',
      'src/a/index.ts',
      'src/b/index.ts',
    ]);
    expect(map['src/services/payment.ts']).toBe('payment');
    expect(map['src/routes/checkout.ts']).toBe('checkout');
    // collision on "index" → disambiguated by parent dir
    expect(map['src/a/index.ts']).toBe('aIndex');
    expect(map['src/b/index.ts']).toBe('bIndex');
    expect(fileIdFor(map, 'src/services/payment.ts')).toBe('payment');
    expect(fileIdFor(map, 'nope.ts')).toBeNull();
  });

  it('camelCases dotted filename segments without stripping semantic suffixes', () => {
    const map = buildIdMap([
      'src/db/payments.repo.ts',
      'src/jobs/retry.job.ts',
      'test/payment.test.ts',
    ]);
    expect(map['src/db/payments.repo.ts']).toBe('paymentsRepo');
    expect(map['src/jobs/retry.job.ts']).toBe('retryJob');
    expect(map['test/payment.test.ts']).toBe('paymentTest');
  });
});

describe('classifyKind', () => {
  it('classifies by path convention', () => {
    expect(classifyKind('src/routes/checkout.ts')).toBe('route');
    expect(classifyKind('src/jobs/retry.job.ts')).toBe('job');
    expect(classifyKind('src/services/payment.ts')).toBe('service');
    expect(classifyKind('src/db/payments.repo.ts')).toBe('db');
    expect(classifyKind('src/db/migrations/001_init.ts')).toBe('migration');
    expect(classifyKind('test/payment.test.ts')).toBe('test');
  });
});
