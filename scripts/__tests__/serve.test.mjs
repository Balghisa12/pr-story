import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve } from '../serve.mjs';

let ctx;
let dir;
afterEach(async () => {
  if (ctx) await new Promise((r) => ctx.server.close(r));
  ctx = undefined;
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

function setup() {
  dir = mkdtempSync(join(tmpdir(), 'prw-serve-'));
  mkdirSync(join(dir, 'ui', 'assets'), { recursive: true });
  writeFileSync(join(dir, 'ui', 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(join(dir, 'ui', 'assets', 'app.js'), 'console.log(1)');
  writeFileSync(join(dir, 'changeset.json'), JSON.stringify({ pr: {}, changes: [] }));
  return dir;
}

describe('serve', () => {
  it('serves index, changeset, and assets; blocks traversal; 404s missing', async () => {
    setup();
    ctx = await serve({ uiDir: join(dir, 'ui'), changesetPath: join(dir, 'changeset.json'), port: 0, open: false });

    const idx = await fetch(ctx.url);
    expect(idx.status).toBe(200);
    expect(await idx.text()).toContain('id="root"');

    const cs = await fetch(ctx.url + 'changeset.json');
    expect(cs.status).toBe(200);
    expect((await cs.json()).changes).toEqual([]);

    const asset = await fetch(ctx.url + 'assets/app.js');
    expect(asset.status).toBe(200);
    expect(asset.headers.get('content-type')).toContain('javascript');

    // encoded traversal must NOT return file contents (403 or 404, never 200)
    const trav = await fetch(ctx.url + '%2e%2e/%2e%2e/package.json');
    expect(trav.status).not.toBe(200);

    const miss = await fetch(ctx.url + 'nope.js');
    expect(miss.status).toBe(404);
  });
});
