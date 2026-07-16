import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gitShowFile, loadBaseProject } from '../baseProject.mjs';

let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

function git(args) { return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim(); }

function initRepo() {
  dir = mkdtempSync(join(tmpdir(), 'prw-base-'));
  git(['init', '-q', '-b', 'main']);
  git(['config', 'user.email', 't@e.com']); git(['config', 'user.name', 'T']);
  git(['config', 'commit.gpgsign', 'false']);
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'a.ts'), 'export function f(a: number): number { return a; }\n');
  git(['add', '-A']); git(['commit', '-q', '-m', 'base']);
  const base = git(['rev-parse', '--short', 'HEAD']);
  writeFileSync(join(dir, 'src', 'a.ts'), 'export function f(a: number, b: number): number { return a + b; }\n');
  git(['add', '-A']); git(['commit', '-q', '-m', 'head']);
  return base;
}

describe('gitShowFile', () => {
  it('returns file contents at a revision', () => {
    const base = initRepo();
    expect(gitShowFile(dir, base, 'src/a.ts')).toContain('f(a: number): number');
  });
  it('returns empty string for a path absent at the revision', () => {
    const base = initRepo();
    expect(gitShowFile(dir, base, 'src/missing.ts')).toBe('');
  });
});

describe('loadBaseProject', () => {
  it('builds a project resolving the base declaration', () => {
    const base = initRepo();
    const project = loadBaseProject(dir, base, ['src/a.ts']);
    const sf = project.getSourceFile((f) => f.getFilePath().endsWith('src/a.ts'));
    expect(sf).toBeTruthy();
    expect(sf.getFunction('f').getParameters()).toHaveLength(1); // base had 1 param
  });
});
