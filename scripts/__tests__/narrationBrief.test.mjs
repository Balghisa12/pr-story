import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from '../analyzer/__tests__/fixtureRepo.mjs';
import { runAnalyzer } from '../analyze.mjs';
import { buildNarrationBrief } from '../narration-brief.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('buildNarrationBrief', () => {
  it('enumerates the changeset-specific narration work, grounded in the analysis', () => {
    repo = buildFixtureRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
    const brief = buildNarrationBrief(cs);

    // the four sections + the grounding rule are present
    expect(brief).toMatch(/GROUND EVERYTHING/);
    expect(brief).toMatch(/## prSummary/);
    expect(brief).toMatch(/## why/);
    expect(brief).toMatch(/## apiImpact/);
    expect(brief).toMatch(/## risks/);
    expect(brief).toMatch(/## roles/);

    // the signature change is listed for a why and for API-impact assessment
    const sig = cs.changes.find((c) => c.kind === 'signature');
    expect(brief).toContain(sig.id);
    expect(brief).toContain(sig.symbol);

    // the risk section names the actual downstream files to check
    expect(brief).toMatch(/check:.*(checkout|retry)/);

    // every file id shows up in the roles checklist
    for (const id of Object.keys(cs.files)) expect(brief).toContain(id);
  });
});
