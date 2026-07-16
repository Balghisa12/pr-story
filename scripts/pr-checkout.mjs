import { execFileSync } from 'node:child_process';
import { isMain } from './is-main.mjs';

// Accept a PR number, a branch name, or a full GitHub PR URL.
export function parsePrRef(ref) {
  const s = String(ref).trim();
  const url = s.match(/\/pull\/(\d+)/); // https://github.com/owner/repo/pull/482
  if (url) return { kind: 'number', value: url[1] };
  if (/^#?\d+$/.test(s)) return { kind: 'number', value: s.replace(/^#/, '') };
  return { kind: 'branch', value: s };
}

// Check out the PR into an existing local clone so the analyzer can read its source tree.
// `run` is injected for testing; by default it shells out (cwd = repo).
export function checkoutPr(repo, ref, run) {
  const exec = run ?? ((args) => execFileSync(args[0], args.slice(1), { cwd: repo, encoding: 'utf8' }));
  const { kind, value } = parsePrRef(ref);
  if (kind === 'number') {
    // gh fetches the PR head and checks out its branch
    exec(['gh', 'pr', 'checkout', value]);
  } else {
    try { exec(['git', 'fetch', 'origin', value]); } catch { /* may already be local */ }
    exec(['git', 'checkout', value]);
  }
  const head = String(exec(['git', 'rev-parse', '--short', 'HEAD'])).trim();
  return { kind, value, head };
}

// CLI: node scripts/pr-checkout.mjs <repo> <pr-number|branch|url>
if (isMain(import.meta.url)) {
  const [repo, ref] = process.argv.slice(2);
  if (!repo || !ref) {
    console.error('usage: node scripts/pr-checkout.mjs <repo> <pr-number|branch|url>');
    process.exit(1);
  }
  try {
    const { head } = checkoutPr(repo, ref);
    console.log(`checked out ${ref} @ ${head} — now run the analyzer with --repo ${repo} --out changeset.json`);
  } catch (err) {
    console.error(`pr-checkout failed: ${err.message}\nEnsure ${repo} is a clone of the PR's repo and \`gh auth status\` is OK.`);
    process.exit(1);
  }
}
