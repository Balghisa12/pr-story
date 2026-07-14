import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, '..', '..', '..', 'fixtures', 'sample-app');

function git(dir, args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
}

// Build a throwaway git repo: commit the base tree, then replace with the head
// tree and commit again. Returns short SHAs so tests can diff base..head.
export function buildFixtureRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'prw-fixture-'));
  git(dir, ['init', '-q', '-b', 'main']); // fixed branch name → deterministic pr.branch
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  git(dir, ['config', 'commit.gpgsign', 'false']);

  cpSync(join(FIXTURE, 'base'), dir, { recursive: true });
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'base: initial checkout flow']);
  const base = git(dir, ['rev-parse', '--short', 'HEAD']);

  // wipe tracked files, lay down head tree
  git(dir, ['rm', '-rq', '.']);
  cpSync(join(FIXTURE, 'head'), dir, { recursive: true });
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'feat: make checkout charges idempotent on retry\n\nRetried checkout re-ran the charge; processPayment now dedups on idempotencyKey.']);
  const head = git(dir, ['rev-parse', '--short', 'HEAD']);

  return { dir, base, head, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
