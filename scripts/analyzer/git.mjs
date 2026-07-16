import { execFileSync } from 'node:child_process';

export function runGit(repo, args, opts = {}) {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
}

export function gitDiff(repo, base, head) {
  return runGit(repo, ['diff', '--no-color', '-U3', `${base}..${head}`]);
}

export function gitShow(repo, ref, format) {
  return runGit(repo, ['show', '-s', `--format=${format}`, ref]).trim();
}

export function currentBranch(repo) {
  return runGit(repo, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
}

// File contents at a revision, or '' if the path does not exist there.
export function gitShowFile(repo, ref, relPath) {
  try {
    return runGit(repo, ['show', `${ref}:${relPath}`], { stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return '';
  }
}
