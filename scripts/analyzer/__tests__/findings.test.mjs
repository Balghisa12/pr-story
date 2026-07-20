import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { buildFindingsRepo } from './findingsRepo.mjs';
import { runAnalyzer } from '../../analyze.mjs';
import { detectContractDeltas, detectSideEffects, detectUnupdatedCallers, detectCoverageGaps, escalateCoverage } from '../findings.mjs';
import { loadProject } from '../project.mjs';
import { parseDiff } from '../diff.mjs';
import { gitDiff } from '../git.mjs';
import { extractChangeUnits } from '../changeUnits.mjs';
import { assignCausality } from '../causal.mjs';
import { buildFileGraph } from '../fileGraph.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('findings fixture repo', () => {
  it('diffs base..head touching the expected files', () => {
    repo = buildFindingsRepo();
    const names = execFileSync('git', ['diff', '--name-only', `${repo.base}..${repo.head}`], { cwd: repo.dir, encoding: 'utf8' })
      .trim().split('\n').sort();
    expect(names).toEqual(['src/config.ts', 'src/format.ts', 'src/invoice.ts', 'test/format.test.ts']);
  });
});

describe('detectContractDeltas + detectSideEffects (via runAnalyzer)', () => {
  it('emits a breaking contract-delta for formatAmount and marks apiImpact', () => {
    repo = buildFindingsRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
    const cd = cs.findings.find((f) => f.kind === 'contract-delta' && f.title.includes('formatAmount'));
    expect(cd).toBeTruthy();
    expect(cd.detail.breaking).toBe(true);
    expect(cd.evidence.length).toBeGreaterThanOrEqual(1);
    const change = cs.changes.find((c) => c.id === cd.changeId);
    expect(change.apiImpact.breaking).toBe(true);
  });

  it('emits env + module-state side-effects for getRate', () => {
    repo = buildFindingsRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
    const cats = cs.findings.filter((f) => f.kind === 'side-effect').map((f) => f.detail.category);
    expect(cats).toEqual(expect.arrayContaining(['env', 'module-state']));
  });
});

function analyzeCtx(repo) {
  const fileDiffs = parseDiff(gitDiff(repo.dir, repo.base, repo.head));
  const project = loadProject(repo.dir);
  const graph = buildFileGraph(project, repo.dir);
  const units = extractChangeUnits(fileDiffs, project, repo.dir);
  const changes = assignCausality(units, project, repo.dir);
  return { repo: repo.dir, base: repo.base, head: repo.head, fileDiffs, project, graph, changes };
}

describe('detectContractDeltas (unit)', () => {
  it('finds the breaking formatAmount delta', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const found = detectContractDeltas(ctx);
    const cd = found.find((f) => f.title.includes('formatAmount'));
    expect(cd.detail.breaking).toBe(true);
    expect(cd.source).toBe('deterministic');
  });
});

describe('detectSideEffects (unit)', () => {
  it('flags env + module-state in getRate', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const cats = detectSideEffects(ctx).map((f) => f.detail.category);
    expect(cats).toEqual(expect.arrayContaining(['env', 'module-state']));
  });
});

describe('detectUnupdatedCallers (unit)', () => {
  it('flags report.ts (unchanged) still calling formatAmount with the old arity', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const found = detectUnupdatedCallers(ctx);
    const stale = found.find((f) => f.evidence.some((e) => e.file === 'src/report.ts'));
    expect(stale).toBeTruthy();
    expect(stale.kind).toBe('unupdated-caller');
    expect(stale.confidence).toBe('high'); // a real type diagnostic fired
  });

  it('does NOT flag invoice.ts (updated in the PR)', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const found = detectUnupdatedCallers(ctx);
    expect(found.some((f) => f.evidence.some((e) => e.file === 'src/invoice.ts'))).toBe(false);
  });
});

describe('detectCoverageGaps (unit)', () => {
  it('flags the brand-new exported computeTax as never-tested', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const gaps = detectCoverageGaps(ctx);
    const g = gaps.find((f) => f.title.includes('computeTax'));
    expect(g).toBeTruthy();
    expect(g.detail.state).toBe('never-tested');
  });

  it('escalates a coverage gap that coincides with another finding on the same change', () => {
    const cov = { kind: 'coverage-gap', changeId: 'C9', severity: 'low', title: 'x untested', detail: { kind: 'coverage-gap', state: 'never-tested' } };
    const other = { kind: 'side-effect', changeId: 'C9' };
    escalateCoverage([cov, other]);
    expect(cov.severity).toBe('medium');
    expect(cov.title).toMatch(/untested/i);
  });
});

describe('findings orchestration', () => {
  it('assigns sequential F# ids ordered by severity', () => {
    repo = buildFindingsRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
    expect(cs.findings[0].id).toBe('F1');
    expect(cs.findings.every((f, i, a) => i === 0 || (({ high: 0, medium: 1, low: 2 })[a[i - 1].severity] <= ({ high: 0, medium: 1, low: 2 })[f.severity]))).toBe(true);
  });
});

describe('detectUnupdatedCallers (budget/typecheck guards)', () => {
  it('returns [] and skips the typecheck pass when there is no signature change', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const noSig = { ...ctx, changes: ctx.changes.filter((c) => c.kind !== 'signature') };
    expect(detectUnupdatedCallers(noSig)).toEqual([]);
  });
});
