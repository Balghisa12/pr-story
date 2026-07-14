import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';
import { gitDiff } from '../git.mjs';
import { parseDiff } from '../diff.mjs';
import { extractChangeUnits } from '../changeUnits.mjs';
import { assignCausality } from '../causal.mjs';

let repo;
afterEach(() => repo?.cleanup());

function build() {
  repo = buildFixtureRepo();
  const project = loadProject(repo.dir);
  const units = extractChangeUnits(parseDiff(gitDiff(repo.dir, repo.base, repo.head)), project, repo.dir);
  return assignCausality(units, project, repo.dir);
}

describe('assignCausality', () => {
  it('marks the signature change primary and its call sites derived with that parent', () => {
    const changes = build();
    const sig = changes.find((c) => c.symbol === 'processPayment()' && c.kind === 'signature');
    expect(sig.type).toBe('primary');

    const derived = changes.filter((c) => c.type === 'derived');
    // checkout + retry call sites are derived and point at the signature change
    expect(derived.length).toBeGreaterThanOrEqual(2);
    for (const d of derived) {
      expect(d.kind).toBe('callsite');
      expect(d.parent).toBe(sig.id);
      expect(d.whySource).toBe('causal');
      expect(typeof d.why).toBe('string');
    }
  });

  it('orders each derived change immediately after its parent', () => {
    const changes = build();
    const ids = changes.map((c) => c.id);
    const sig = changes.find((c) => c.kind === 'signature');
    const firstDerived = changes.find((c) => c.type === 'derived');
    expect(ids.indexOf(firstDerived.id)).toBeGreaterThan(ids.indexOf(sig.id));
  });

  it('marks a test-only change inferred', () => {
    const changes = build();
    const test = changes.find((c) => c.file === 'test/payment.test.ts');
    expect(test.type).toBe('inferred');
    expect(test.whySource).toBe('inferred');
    expect(test.why).toBeNull();
  });
});
