import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildImportGraph, interestingFiles, listSourceFiles } from '../scope.mjs';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { runAnalyzer } from '../../analyze.mjs';

let dir, fx;
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = null; fx?.cleanup(); fx = null; });

function git(args) { return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }); }
function write(rel, text) { mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), text); }

// A tiny "monorepo": a chain a → b → c, plus an unrelated island. Changing b, its interesting
// set is {b, c (dep), a (importer)} — the island must NOT be pulled in.
function buildGraphRepo() {
  dir = mkdtempSync(join(tmpdir(), 'prw-scope-'));
  git(['init', '-q', '-b', 'main']);
  git(['config', 'user.email', 't@e.com']); git(['config', 'user.name', 'T']);
  git(['config', 'commit.gpgsign', 'false']);
  write('tsconfig.json', JSON.stringify({ compilerOptions: { target: 'ES2020', module: 'ES2020', moduleResolution: 'node', strict: true }, include: ['src'] }));
  write('src/a.ts', "import { b } from './b';\nexport const a = () => b();\n");
  write('src/b.ts', "import { c } from './c';\nexport const b = () => c();\n");
  write('src/c.ts', 'export const c = () => 1;\n');
  write('src/island.ts', 'export const island = () => 42;\n');
  git(['add', '-A']); git(['commit', '-q', '-m', 'init']);
}

describe('import graph + interesting set', () => {
  it('resolves forward (imports) and reverse (importers) edges', () => {
    buildGraphRepo();
    const g = buildImportGraph(dir);
    expect(listSourceFiles(dir).sort()).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/island.ts']);
    expect([...g.forward.get('src/a.ts')]).toEqual(['src/b.ts']);
    expect([...g.forward.get('src/b.ts')]).toEqual(['src/c.ts']);
    expect([...g.reverse.get('src/c.ts')]).toEqual(['src/b.ts']);
    expect([...g.reverse.get('src/b.ts')]).toEqual(['src/a.ts']);
  });

  it('interestingFiles(b) = b + its dep c + its importer a, and excludes the island', () => {
    buildGraphRepo();
    const { keep } = interestingFiles(dir, ['src/b.ts']);
    expect([...keep].sort()).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts']);
    expect(keep.has('src/island.ts')).toBe(false);
  });

  it('caps the interesting set at maxFiles', () => {
    buildGraphRepo();
    const { keep } = interestingFiles(dir, ['src/b.ts'], { maxFiles: 1 });
    expect(keep.size).toBe(1);
  });
});

describe('scoped vs whole-project parity', () => {
  it('scoped load yields the same change set + reachability for the changed symbol', () => {
    fx = buildFixtureRepo();
    const whole = runAnalyzer({ repo: fx.dir, base: fx.base, head: fx.head, write: false, scope: 'off' });
    const scoped = runAnalyzer({ repo: fx.dir, base: fx.base, head: fx.head, write: false, scope: 'on' });

    const ids = (cs) => cs.changes.map((c) => `${c.id}:${c.kind}`).sort();
    expect(ids(scoped)).toEqual(ids(whole));

    const sigOf = (cs) => cs.changes.find((c) => c.kind === 'signature' && c.symbol === 'processPayment()');
    const w = sigOf(whole), s = sigOf(scoped);
    expect(s.entryPoints.sort()).toEqual(w.entryPoints.sort());
    expect(s.impacted.sort()).toEqual(w.impacted.sort());
  });
});
