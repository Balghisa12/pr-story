import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PROBE = join(HERE, 'ismain-probe.mjs');

let dir;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

function run(scriptPath) {
  return execFileSync('node', [scriptPath], { encoding: 'utf8' }).trim();
}

describe('isMain', () => {
  it('is MAIN when the script is run directly by its real path', () => {
    expect(run(PROBE)).toBe('MAIN');
  });

  it('is MAIN when the script is run through a symlink (skills-dir install)', () => {
    dir = mkdtempSync(join(tmpdir(), 'prw-ismain-'));
    const link = join(dir, 'linked-probe.mjs');
    symlinkSync(PROBE, link); // Node resolves import.meta.url to the realpath; argv[1] stays the link
    expect(run(link)).toBe('MAIN');
  });
});
