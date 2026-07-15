import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// True when the module at `metaUrl` is the process entry script — robust to symlinks.
// Node resolves symlinks for import.meta.url (→ realpath) but leaves process.argv[1] as the
// path as invoked (e.g. a skills-dir symlink like ~/.claude/skills/pr-walkthrough/...), so a
// naive `import.meta.url === file://process.argv[1]` check never matches when the plugin is
// loaded via a symlink and the CLI `main` block silently never runs. Compare realpaths.
export function isMain(metaUrl) {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(metaUrl));
  } catch {
    return false;
  }
}
