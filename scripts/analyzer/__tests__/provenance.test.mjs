import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { headProvenance, applyCommitProvenance } from '../provenance.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('provenance', () => {
  it('reads the head commit subject/body', () => {
    repo = buildFixtureRepo();
    const p = headProvenance(repo.dir, repo.head);
    expect(p.subject).toMatch(/idempotent/i);
  });

  it('applies commit provenance only to primary changes lacking a whySource', () => {
    repo = buildFixtureRepo();
    const p = headProvenance(repo.dir, repo.head);
    const changes = [
      { id: 'C1', type: 'primary', whySource: null, why: null },
      { id: 'C2', type: 'derived', whySource: 'causal', why: 'x' },
      { id: 'C3', type: 'inferred', whySource: 'inferred', why: null },
    ];
    applyCommitProvenance(changes, p);
    expect(changes[0].whySource).toBe('commit');
    expect(typeof changes[0].why).toBe('string');
    expect(changes[1].whySource).toBe('causal'); // untouched
    expect(changes[2].why).toBeNull(); // untouched
  });
});
