import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, '..', '..', '..', 'fixtures', 'findings-app');

function git(dir, args) { return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim(); }

export function buildFindingsRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'prw-findings-'));
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  git(dir, ['config', 'commit.gpgsign', 'false']);

  cpSync(join(FIXTURE, 'base'), dir, { recursive: true });
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'base: formatting + config']);
  const base = git(dir, ['rev-parse', '--short', 'HEAD']);

  git(dir, ['rm', '-rq', '.']);
  cpSync(join(FIXTURE, 'head'), dir, { recursive: true });
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'feat: currency-aware formatting + env-driven rate cache\n\nformatAmount now needs a currency; getRate reads RATE and memoizes.']);
  const head = git(dir, ['rev-parse', '--short', 'HEAD']);

  return { dir, base, head, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
