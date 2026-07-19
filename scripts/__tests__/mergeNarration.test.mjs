import { describe, it, expect } from 'vitest';
import { mergeNarration } from '../merge-narration.mjs';

// Minimal valid changeset with one causal, one primary, one inferred change.
const base = {
  pr: { number: 0, title: 't', branch: 'main', description: '' },
  graph: { nodes: [{ id: 'a', label: 'a.ts', kind: 'service' }], edges: [] },
  files: { a: { name: 'a.ts', path: 'src/a.ts', kind: 'service', role: null, lines: [], calls: [], calledBy: [], changes: ['C1'], reach: [] } },
  changes: [
    { id: 'C1', symbol: 'f()', file: 'src/a.ts', kind: 'signature', type: 'primary', parent: null, whySource: null, why: null, diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
    { id: 'C2', symbol: 'g()', file: 'src/a.ts', kind: 'callsite', type: 'derived', parent: 'C1', whySource: 'causal', why: 'traced', diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
    { id: 'C3', symbol: 'h()', file: 'src/a.ts', kind: 'test', type: 'inferred', parent: null, whySource: 'inferred', why: null, diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
  ],
};

describe('mergeNarration', () => {
  it('fills primary why + file role, protects causal, and keeps inferred labeled', () => {
    const narration = {
      why: {
        C1: { text: 'Adds an idempotency key.', source: 'pr' },
        C2: { text: 'DO NOT OVERRIDE', source: 'inferred' }, // causal → must be ignored
        C3: { text: 'Probably covers the new guard.', source: 'pr' }, // inferred → source forced back to inferred
      },
      roles: { a: 'Core service.' },
    };
    const out = mergeNarration(base, narration);
    const byId = Object.fromEntries(out.changes.map((c) => [c.id, c]));

    expect(byId.C1.why).toBe('Adds an idempotency key.');
    expect(byId.C1.whySource).toBe('pr');

    expect(byId.C2.why).toBe('traced');        // untouched
    expect(byId.C2.whySource).toBe('causal');  // protected

    expect(byId.C3.why).toBe('Probably covers the new guard.');
    expect(byId.C3.whySource).toBe('inferred'); // forced, not 'pr'

    expect(out.files.a.role).toBe('Core service.');
  });

  it('applies optional apiImpact + suggestion (incl. on causal-protected changes)', () => {
    const out = mergeNarration(base, {
      apiImpact: {
        C1: { breaking: true, text: 'Adds a required param.' },
        C2: { breaking: false, text: 'Derived call-site update.' },
      },
      suggestions: { C1: 'Consider a persistent store.' },
      risks: { C1: [{ node: 'b', severity: 'high', note: 'Caller not updated.' }] },
    });
    const byId = Object.fromEntries(out.changes.map((c) => [c.id, c]));
    // C1 has no analyzer apiImpact here, so a narration-only apiImpact is admitted with breaking
    // forced to false (Fix 3): the LLM cannot mint a BREAKING badge the analyzer never asserted.
    expect(byId.C1.apiImpact).toEqual({ breaking: false, text: 'Adds a required param.' });
    expect(byId.C1.suggestion).toBe('Consider a persistent store.');
    expect(byId.C1.risks).toEqual([{ node: 'b', severity: 'high', note: 'Caller not updated.' }]);
    // review layer applies even to causal-protected changes (it's additive, not a why)
    expect(byId.C2.apiImpact).toEqual({ breaking: false, text: 'Derived call-site update.' });
    expect(byId.C2.whySource).toBe('causal'); // why still protected
    expect(byId.C3.apiImpact).toBeUndefined();
  });

  it('applies an optional PR-level summary', () => {
    const out = mergeNarration(base, { prSummary: 'This PR makes charges idempotent.' });
    expect(out.pr.summary).toBe('This PR makes charges idempotent.');
  });

  it('does not mutate the input changeset', () => {
    const before = JSON.stringify(base);
    mergeNarration(base, { why: { C1: { text: 'x', source: 'pr' } }, roles: {} });
    expect(JSON.stringify(base)).toBe(before);
  });

  it('throws if the merged result violates the schema', () => {
    expect(() => mergeNarration(base, { why: { C1: { text: 'x', source: 'BOGUS' } }, roles: {} })).toThrow();
  });
});

const withFindings = {
  ...base,
  files: {
    ...base.files,
    // src/b.ts is a real consumer of C1 (in its impacted set); give it a graph node so Fix 2's
    // path→node lookup can ground a regression's node to it.
    b: { name: 'b.ts', path: 'src/b.ts', kind: 'service', role: null, lines: [], calls: [], calledBy: [], changes: [], reach: [] },
  },
  changes: [
    { ...base.changes[0], impacted: ['src/b.ts'], apiImpact: { breaking: true, text: '' } },
    base.changes[1], base.changes[2],
  ],
  findings: [
    { id: 'F1', kind: 'contract-delta', source: 'deterministic', changeId: 'C1', node: 'a', severity: 'high', confidence: 'high', title: 'f contract broke', evidence: [{ file: 'src/a.ts', line: 1, snippet: [] }], detail: { kind: 'contract-delta', was: '(a)', now: '(a,b)', breaking: true } },
  ],
};

describe('mergeNarration — findings', () => {
  it('attaches a Tier-A explanation by id (text only)', () => {
    const out = mergeNarration(withFindings, { findingExplanations: { F1: 'Callers passing one arg now under-supply.' } });
    expect(out.findings.find((f) => f.id === 'F1').explanation).toMatch(/under-supply/);
  });

  it('ignores an attempt to change a deterministic finding severity via explanation map', () => {
    const out = mergeNarration(withFindings, { findingExplanations: { F1: 'x' } });
    expect(out.findings.find((f) => f.id === 'F1').severity).toBe('high'); // unchanged
  });

  it('preserves analyzer breaking, taking only text from narration apiImpact', () => {
    const out = mergeNarration(withFindings, { apiImpact: { C1: { breaking: false, text: 'Adds currency.' } } });
    const c1 = out.changes.find((c) => c.id === 'C1');
    expect(c1.apiImpact).toEqual({ breaking: true, text: 'Adds currency.' }); // breaking NOT overridden
  });

  it('admits a grounded Tier-B regression', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{ probeChangeId: 'C1', node: 'a', severity: 'high', title: 'Under-charges', evidence: [{ file: 'src/b.ts', line: 4, snippet: [] }], explanation: 'b passes no currency.' }],
    });
    const reg = out.findings.find((f) => f.kind === 'behavioural-regression');
    expect(reg.source).toBe('inferred');
    expect(reg.evidence[0].file).toBe('src/b.ts');
  });

  it('drops a Tier-B regression that cites a file outside the probe', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{ probeChangeId: 'C1', node: 'a', severity: 'high', title: 'x', evidence: [{ file: 'src/NOT-A-CONSUMER.ts', line: 1, snippet: [] }], explanation: 'y' }],
    });
    expect(out.findings.some((f) => f.kind === 'behavioural-regression')).toBe(false);
  });

  it('drops a Tier-B regression referencing an unknown probe', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{ probeChangeId: 'C999', node: 'a', severity: 'high', title: 'x', evidence: [{ file: 'src/b.ts', line: 1, snippet: [] }], explanation: 'y' }],
    });
    expect(out.findings.some((f) => f.kind === 'behavioural-regression')).toBe(false);
  });
});

// A fixture whose sole finding is INFERRED, to prove the Tier-A explanation guard is
// deterministic-only (an inferred finding must never receive an explanation via the map).
const withInferredFinding = {
  ...withFindings,
  findings: [
    { id: 'F1', kind: 'behavioural-regression', source: 'inferred', changeId: 'C1', node: 'a', severity: 'medium', confidence: 'medium', title: 'inferred reg', evidence: [{ file: 'src/a.ts', line: 1, snippet: [] }], detail: { kind: 'behavioural-regression' } },
  ],
};

describe('mergeNarration — adversarial admission locks (T10/M4)', () => {
  it('does NOT attach a Tier-A explanation to an inferred finding', () => {
    const out = mergeNarration(withInferredFinding, { findingExplanations: { F1: 'should be ignored' } });
    const f1 = out.findings.find((f) => f.id === 'F1');
    expect(f1.source).toBe('inferred');
    expect(f1.explanation ?? null).toBeNull(); // deterministic-only guard held
  });

  it('ignores a non-string explanation value', () => {
    const out = mergeNarration(withFindings, { findingExplanations: { F1: { x: 1 } } });
    const f1 = out.findings.find((f) => f.id === 'F1');
    expect(f1.explanation ?? null).toBeNull(); // non-string dropped, not stringified/attached
  });

  it('drops a Tier-B regression whose evidence mixes a valid + an invalid file (every-semantics)', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{
        probeChangeId: 'C1', node: 'a', severity: 'high', title: 'x',
        evidence: [{ file: 'src/b.ts', line: 4, snippet: [] }, { file: 'src/NOT-A-CONSUMER.ts', line: 2, snippet: [] }],
        explanation: 'y',
      }],
    });
    expect(out.findings.some((f) => f.kind === 'behavioural-regression')).toBe(false);
  });

  it('drops a grounded regression with a bad severity WITHOUT aborting the merge (Fix 1)', () => {
    let out;
    expect(() => {
      out = mergeNarration(withFindings, {
        prSummary: 'still applied',
        regressions: [{ probeChangeId: 'C1', node: 'b', severity: 'critical', title: 'x', evidence: [{ file: 'src/b.ts', line: 4, snippet: [] }], explanation: 'y' }],
      });
    }).not.toThrow();
    expect(out.findings.some((f) => f.kind === 'behavioural-regression')).toBe(false);
    expect(out.pr.summary).toBe('still applied'); // rest of the merge survived the bad entry
  });

  it('grounds an admitted regression node to a real changeset node, ignoring a bogus narration node (Fix 2)', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{ probeChangeId: 'C1', node: 'bogus', severity: 'high', title: 'Under-charges', evidence: [{ file: 'src/b.ts', line: 4, snippet: [] }], explanation: 'z' }],
    });
    const reg = out.findings.find((f) => f.kind === 'behavioural-regression');
    expect(reg).toBeDefined();
    expect(reg.node).toBe('b'); // files['b'].path === 'src/b.ts' — grounded, not 'bogus'
    expect(reg.node).not.toBe('bogus');
  });
});

// Fixture for chapters: two causal clusters + a standalone test change, with a breaking finding.
const chFix = {
  pr: { number: 1, title: 't', branch: 'main', description: '' },
  graph: { nodes: [{ id: 'a', label: 'a.ts', kind: 'service' }], edges: [] },
  files: { a: { name: 'a.ts', path: 'src/a.ts', kind: 'service', role: null, lines: [], calls: [], calledBy: [], changes: [], reach: [] } },
  changes: [
    { id: 'C1', symbol: 'f()', file: 'src/a.ts', kind: 'signature', type: 'primary', parent: null, whySource: null, why: null, diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [], apiImpact: { breaking: true, text: '' } },
    { id: 'C2', symbol: 'callsF()', file: 'src/a.ts', kind: 'callsite', type: 'derived', parent: 'C1', whySource: 'causal', why: 'traced', diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
    { id: 'C3', symbol: 'log()', file: 'src/a.ts', kind: 'refactor', type: 'primary', parent: null, whySource: null, why: null, diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
    { id: 'C4', symbol: 'orphan()', file: 'src/a.ts', kind: 'refactor', type: 'primary', parent: null, whySource: null, why: null, diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
  ],
  findings: [],
};

describe('mergeNarration — chapters', () => {
  it('is undefined when narration supplies no chapters', () => {
    const out = mergeNarration(chFix, {});
    expect(out.chapters).toBeUndefined();
  });

  it('builds an exhaustive, disjoint partition and routes leftovers to Housekeeping', () => {
    // narration groups C1 + C3, forgets C2 (a ripple) and C4 entirely
    const out = mergeNarration(chFix, { chapters: [{ title: 'Core', summary: 's', changeIds: ['C1', 'C3'] }] });
    const all = out.chapters.flatMap((ch) => ch.changeIds).sort();
    expect(all).toEqual(['C1', 'C2', 'C3', 'C4']); // every change placed exactly once
    const hk = out.chapters.find((ch) => ch.title === 'Housekeeping');
    expect(hk.changeIds).toContain('C4');
  });

  it('keeps a causal cluster intact — a stranded ripple is pulled into its parent chapter', () => {
    const out = mergeNarration(chFix, {
      chapters: [
        { title: 'Core', summary: '', changeIds: ['C1'] },      // parent here
        { title: 'Elsewhere', summary: '', changeIds: ['C2'] },  // LLM stranded the ripple here
      ],
    });
    const coreCh = out.chapters.find((ch) => ch.title === 'Core');
    expect(coreCh.changeIds).toEqual(expect.arrayContaining(['C1', 'C2']));
    // C2 must not also appear in Elsewhere (which should have been dropped as empty)
    expect(out.chapters.filter((ch) => ch.changeIds.includes('C2'))).toHaveLength(1);
  });

  it('drops unknown change ids and keeps a change in only its first chapter', () => {
    const out = mergeNarration(chFix, {
      chapters: [
        { title: 'One', summary: '', changeIds: ['C1', 'NOPE', 'C3'] },
        { title: 'Two', summary: '', changeIds: ['C3', 'C4'] }, // C3 duplicate → first wins
      ],
    });
    const one = out.chapters.find((ch) => ch.title === 'One');
    const two = out.chapters.find((ch) => ch.title === 'Two');
    expect(one.changeIds).toContain('C3');
    expect(two.changeIds).not.toContain('C3');
    expect(out.chapters.flatMap((ch) => ch.changeIds)).not.toContain('NOPE');
  });

  it('derives chapter severity from findings/breaking, not from narration', () => {
    const out = mergeNarration(chFix, { chapters: [{ title: 'Core', summary: '', changeIds: ['C1', 'C2'] }, { title: 'Log', summary: '', changeIds: ['C3', 'C4'] }] });
    const core = out.chapters.find((ch) => ch.title === 'Core');
    const log = out.chapters.find((ch) => ch.title === 'Log');
    expect(core.severity).toBe('high'); // C1 apiImpact.breaking
    expect(log.severity).toBeNull();    // no findings/breaking
  });

  it('pins the most-consequential chapter first, keeping the LLM order for the rest', () => {
    const out = mergeNarration(chFix, {
      chapters: [
        { title: 'Log', summary: '', changeIds: ['C3'] },        // LLM put the safe one first
        { title: 'Core', summary: '', changeIds: ['C1', 'C2'] }, // breaking cluster
        { title: 'Orphan', summary: '', changeIds: ['C4'] },
      ],
    });
    expect(out.chapters[0].title).toBe('Core');  // breaking pinned to CH1
    expect(out.chapters[0].id).toBe('CH1');
    // the rest keep their LLM relative order: Log before Orphan
    const restTitles = out.chapters.slice(1).map((ch) => ch.title);
    expect(restTitles).toEqual(['Log', 'Orphan']);
  });

  it('orders members causally within a chapter (parent before ripple)', () => {
    const out = mergeNarration(chFix, { chapters: [{ title: 'Core', summary: '', changeIds: ['C2', 'C1'] }] });
    const core = out.chapters.find((ch) => ch.title === 'Core');
    expect(core.changeIds.indexOf('C1')).toBeLessThan(core.changeIds.indexOf('C2'));
  });
});

describe('mergeNarration — blocks', () => {
  it('is undefined when narration supplies no blocks', () => {
    expect(mergeNarration(chFix, {}).blocks).toBeUndefined();
  });

  it('partitions a file\'s changes into blocks and preserves the explanation', () => {
    const out = mergeNarration(chFix, { blocks: [{ file: 'src/a.ts', title: 'Core', explanation: 'the why', changeIds: ['C1', 'C2'] }] });
    const b1 = out.blocks.find((b) => b.title === 'Core');
    expect(b1.explanation).toBe('the why');
    expect(b1.file).toBe('src/a.ts');
    expect(b1.changeIds).toEqual(['C1', 'C2']);
    expect(b1.id).toBe('B1');
  });

  it('drops unknown ids and collects leftovers into an "Other edits" block per file', () => {
    const out = mergeNarration(chFix, { blocks: [{ file: 'src/a.ts', title: 'Core', explanation: '', changeIds: ['C1', 'NOPE'] }] });
    const all = out.blocks.flatMap((b) => b.changeIds).sort();
    expect(all).toEqual(['C1', 'C2', 'C3', 'C4']); // every real change placed once
    expect(all).not.toContain('NOPE');
    expect(out.blocks.some((b) => b.title === 'Other edits')).toBe(true);
  });

  it('keeps a block single-file: a cross-file member is dropped from it', () => {
    // chFix: C1..C4 all in src/a.ts, so craft a fixture with a second file
    const twoFile = {
      ...chFix,
      files: { a: chFix.files.a, b: { name: 'b.ts', path: 'src/b.ts', kind: 'service', role: null, lines: [], calls: [], calledBy: [], changes: [], reach: [] } },
      changes: [...chFix.changes, { id: 'C5', symbol: 'z()', file: 'src/b.ts', kind: 'refactor', type: 'primary', parent: null, whySource: null, why: null, diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'b', nodes: ['b'], edges: [] }],
    };
    const out = mergeNarration(twoFile, { blocks: [{ file: 'src/a.ts', title: 'Mixed', explanation: '', changeIds: ['C1', 'C5'] }] });
    const mixed = out.blocks.find((b) => b.title === 'Mixed');
    expect(mixed.changeIds).toEqual(['C1']);        // C5 (src/b.ts) dropped from the src/a.ts block
    expect(mixed.file).toBe('src/a.ts');
    // C5 re-collected into its own file's Other edits
    const other = out.blocks.find((b) => b.file === 'src/b.ts');
    expect(other.changeIds).toContain('C5');
  });
});
