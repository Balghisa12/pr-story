import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFixtureRepo } from '../analyzer/__tests__/fixtureRepo.mjs';
import { analyzePr, getBlastRadius } from '../tools.mjs';
import { mergeNarration } from '../merge-narration.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const NARRATION = JSON.parse(readFileSync(join(HERE, 'narration.sample.json'), 'utf8'));

let repo;
afterEach(() => repo?.cleanup());

describe('Phase 2 end-to-end', () => {
  it('analyzes, narrates, merges, and re-validates — preserving causal, labeling inferred', () => {
    repo = buildFixtureRepo();
    const out = join(repo.dir, 'changeset.json');
    analyzePr({ repo: repo.dir, base: repo.base, head: repo.head, out });

    const cs = JSON.parse(readFileSync(out, 'utf8'));
    const enriched = mergeNarration(cs, NARRATION); // throws if invalid

    const byId = Object.fromEntries(enriched.changes.map((c) => [c.id, c]));
    const sig = enriched.changes.find((c) => c.kind === 'signature');
    // primary signature change got its narrated why
    expect(sig.why).toMatch(/idempotencyKey/i);
    // derived (causal) changes keep their traced why-source
    for (const c of enriched.changes.filter((x) => x.type === 'derived')) {
      expect(c.whySource).toBe('causal');
    }
    // inferred changes stay labeled inferred even though narration claimed 'pr'
    for (const c of enriched.changes.filter((x) => x.type === 'inferred')) {
      expect(c.whySource).toBe('inferred');
    }
    // a role got filled
    expect(enriched.files.payment.role).toMatch(/payment/i);

    // blast radius still queryable off the enriched changeset
    const br = getBlastRadius({ changesetPath: out, changeId: sig.id });
    expect(br.entryPoints).toEqual(expect.arrayContaining(['POST /checkout', 'job:retryCharge']));
  });
});
