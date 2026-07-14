import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { runAnalyzer } from '../../analyze.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const GOLDEN = join(HERE, '..', '..', '..', 'fixtures', 'sample-app.golden.json');

let repo;
afterEach(() => repo?.cleanup());

function normalize(cs) {
  // ids/labels are deterministic; nothing to strip beyond ensuring stable ordering already applied.
  return cs;
}

describe('analyzer integration', () => {
  it('produces a schema-valid changeset with the expected causal structure', () => {
    repo = buildFixtureRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });

    // schema validity is enforced inside runAnalyzer; assert key invariants here
    const sig = cs.changes.find((c) => c.kind === 'signature' && c.symbol === 'processPayment()');
    expect(sig.type).toBe('primary');
    const derived = cs.changes.filter((c) => c.type === 'derived');
    expect(derived.length).toBeGreaterThanOrEqual(2);
    derived.forEach((d) => expect(d.parent).toBe(sig.id));

    expect(sig.entryPoints.sort()).toEqual(['POST /checkout', 'job:retryCharge']);
    // why/role rules
    expect(cs.changes.every((c) => (c.type === 'derived' ? c.whySource === 'causal' : true))).toBe(true);
    expect(Object.values(cs.files).every((f) => f.role === null)).toBe(true);
    const inferred = cs.changes.find((c) => c.type === 'inferred');
    expect(inferred.why).toBeNull();

    // graph contains the core files
    const nodeIds = cs.graph.nodes.map((n) => n.id);
    expect(nodeIds).toEqual(expect.arrayContaining(['payment', 'checkout', 'retryJob']));
  });

  it('matches the committed golden snapshot', () => {
    repo = buildFixtureRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
    const golden = JSON.parse(readFileSync(GOLDEN, 'utf8'));
    expect(normalize(cs)).toEqual(normalize(golden));
  });
});
