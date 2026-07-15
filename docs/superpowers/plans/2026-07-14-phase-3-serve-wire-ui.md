# Phase 3 — Serve & Wire the UI to Live Data Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Serve the built walkthrough UI + a live `changeset.json` over a local web server, swap the UI's hardcoded sample for a runtime fetch (with graceful loading / error / demo-fallback states), and have the `pr-review` skill launch the browser after producing the enriched changeset.

**Architecture:** A dependency-free Node `scripts/serve.mjs` serves the built `ui/` directory as static files plus `/changeset.json` from a given path, and opens the browser. A new `ui-src/Root.tsx` wrapper fetches `changeset.json` and renders the existing prop-driven `<App>`; on a 404 (no server, e.g. the GitHub Pages demo) it falls back to the bundled `sampleChangeset` with a small banner, so one build serves both the plugin (live data) and the static demo (sample). Vite's primary build now emits the plugin's `ui/`; the Pages demo build still emits `docs/`.

**Tech Stack:** Node 20+ ESM (dev v25), Node core `http`/`fs` (no new deps), React 18 + Vite (existing), vitest + @testing-library/react (existing).

## Global Constraints

- Node 20+, ESM only, named exports. `serve.mjs` uses **only Node core modules** (no new dependencies).
- **`App`'s signature is unchanged** (`App({ changeset })`) — all Phase 0/2 tests that render `<App changeset={...} />` must stay green. New live-loading logic lives in a separate `Root` component.
- One build, dual behavior: the UI fetches `changeset.json` (relative, works under `base './'`); **404 → demo fallback to `sampleChangeset`** (with a `demo-banner`); non-404 failure / parse error → an **error** state; while pending → a **loading** state.
- Vite `base` stays `'./'`. Primary `npm run build` → `ui/` (the plugin's shipped UI). `npm run build:demo` → `docs/` (Pages), still passing `verify-demo-build.mjs`.
- `serve.mjs` must not serve files outside its UI root (path-traversal guard).
- New-file "run directly" guards use `pathToFileURL(process.argv[1]).href` (robust), not the raw `file://${process.argv[1]}` form.
- **Built `ui/` is gitignored** (a build artifact); committing the built UI for real installs is part of the deferred **distribution pass** (same bucket as the Phase 2 `node_modules` bootstrap). Phase 3 is verified in dev mode (build locally → serve locally).
- Posting stays out (Phase 4); serve.mjs hosts no approval endpoint yet.
- `${CLAUDE_PLUGIN_ROOT}` for internal paths in the skill; no `../`. Conventional commits. Paths relative to `/home/haz/Projects/pr-story`.

## File / Module Map

```
scripts/serve.mjs                 # createWalkthroughServer + serve() + CLI (Node core only)
scripts/__tests__/serve.test.mjs
ui-src/Root.tsx                   # fetch changeset.json → <App>; loading/error/demo states
ui-src/Root.test.tsx
ui-src/main.tsx                   # renders <Root/> (was <App changeset={sample}/>)
vite.config.ts                    # default outDir → ../ui
package.json                      # build → ui/; build:demo → docs/; + serve script
.gitignore                        # + ui/
skills/pr-review/SKILL.md         # step 6: launch serve.mjs
```

---

### Task 1: `serve.mjs` — static server + `/changeset.json`

**Files:**
- Create: `scripts/serve.mjs`
- Create: `scripts/__tests__/serve.test.mjs`
- Modify: `package.json` (add `serve` script)

**Interfaces:**
- Consumes: nothing (Node core).
- Produces:
  - `createWalkthroughServer({ uiDir, changesetPath }): http.Server` — serves `/changeset.json` from `changesetPath`, `/` → `index.html`, other paths as static files under `uiDir` (path-traversal blocked → 403; missing → 404).
  - `serve({ uiDir, changesetPath, port = 0, open = false }): Promise<{ server, url, port }>` — starts listening; optionally opens the browser.
  - CLI: `node scripts/serve.mjs [--ui <dir>] [--changeset <path>] [--port <n>] [--open]` (default `uiDir` = `<scriptdir>/../ui`, `changeset` = `changeset.json`, port `4173`, opens the browser).

- [ ] **Step 1: Write the failing test `scripts/__tests__/serve.test.mjs`**

```js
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
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/__tests__/serve.test.mjs`
Expected: FAIL — cannot find module `../serve.mjs`.

- [ ] **Step 3: Create `scripts/serve.mjs`**

```js
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_UI = resolve(SCRIPT_DIR, '..', 'ui');

export function createWalkthroughServer({ uiDir = DEFAULT_UI, changesetPath }) {
  const root = resolve(uiDir);
  return createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (pathname === '/changeset.json') {
        const data = await readFile(resolve(changesetPath));
        res.writeHead(200, { 'content-type': MIME['.json'] });
        res.end(data);
        return;
      }
      const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
      const filePath = resolve(root, '.' + rel);
      if (filePath !== root && !filePath.startsWith(root + sep)) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      const data = await readFile(filePath);
      res.writeHead(200, { 'content-type': MIME[extname(filePath)] ?? 'application/octet-stream' });
      res.end(data);
    } catch (err) {
      const code = err && err.code === 'ENOENT' ? 404 : 500;
      res.writeHead(code);
      res.end(code === 404 ? 'not found' : 'server error');
    }
  });
}

export async function serve({ uiDir, changesetPath, port = 0, open = false } = {}) {
  const server = createWalkthroughServer({ uiDir, changesetPath });
  await new Promise((r) => server.listen(port, r));
  const url = `http://localhost:${server.address().port}/`;
  if (open) openBrowser(url);
  return { server, url, port: server.address().port };
}

function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
  import('node:child_process').then(({ spawn }) => {
    try {
      spawn(cmd, [url], { stdio: 'ignore', detached: true }).unref();
    } catch {
      /* best effort — the URL is printed regardless */
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--open') args.open = true;
    else if (argv[i].startsWith('--')) args[argv[i].slice(2)] = argv[++i];
  }
  const { url } = await serve({
    uiDir: args.ui,
    changesetPath: args.changeset ?? 'changeset.json',
    port: args.port ? Number(args.port) : 4173,
    open: args.open ?? true,
  });
  console.log(`pr-walkthrough serving at ${url}  (Ctrl-C to stop)`);
}
```

- [ ] **Step 4: Add the `serve` script to `package.json` scripts**

```json
    "serve": "node scripts/serve.mjs",
```

- [ ] **Step 5: Run to verify it passes**

Run: `npm test -- scripts/__tests__/serve.test.mjs`
Expected: PASS (1 test, all assertions).

- [ ] **Step 6: Commit**

```bash
git add scripts/serve.mjs scripts/__tests__/serve.test.mjs package.json
git commit -m "feat: dependency-free local server for the walkthrough UI + changeset.json"
```

---

### Task 2: UI live-data loader (`Root`)

**Files:**
- Create: `ui-src/Root.tsx`
- Create: `ui-src/Root.test.tsx`
- Modify: `ui-src/main.tsx`

**Interfaces:**
- Consumes: `App` (unchanged), `sampleChangeset`, `css`, `Changeset` type.
- Produces: `Root()` — fetches `changeset.json` on mount and renders `<App changeset=...>`; states: `loading` (`data-testid="loading"`), `error` (`data-testid="load-error"`, on non-404/parse failure), `demo` (404 → sample fallback, renders a fixed `data-testid="demo-banner"` + `<App>`), `ready` (renders `<App>`). `main.tsx` renders `<Root/>`.

- [ ] **Step 1: Write the failing test `ui-src/Root.test.tsx`**

```tsx
import { render, screen, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Root } from './Root';
import { sampleChangeset } from './sample/changeset.sample';

afterEach(() => vi.unstubAllGlobals());

describe('Root', () => {
  it('renders the fetched changeset (no demo banner)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => sampleChangeset })));
    render(<Root />);
    await waitFor(() => expect(screen.getByTestId('spine')).toBeInTheDocument());
    expect(screen.queryByTestId('demo-banner')).not.toBeInTheDocument();
  });

  it('falls back to sample data with a demo banner on 404', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
    render(<Root />);
    await waitFor(() => expect(screen.getByTestId('spine')).toBeInTheDocument());
    expect(screen.getByTestId('demo-banner')).toBeInTheDocument();
  });

  it('shows an error state on a non-404 failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
    render(<Root />);
    await waitFor(() => expect(screen.getByTestId('load-error')).toBeInTheDocument());
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- ui-src/Root.test.tsx`
Expected: FAIL — cannot find module `./Root`.

- [ ] **Step 3: Create `ui-src/Root.tsx`**

```tsx
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type { Changeset } from '../schema/types';
import { App } from './App';
import { sampleChangeset } from './sample/changeset.sample';
import { css } from './theme';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; changeset: Changeset }
  | { status: 'demo'; changeset: Changeset }
  | { status: 'error'; message: string };

export function Root() {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    fetch('changeset.json')
      .then((r) => {
        if (r.status === 404) return null; // no live data → demo fallback
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => {
        if (cancelled) return;
        setState(data === null ? { status: 'demo', changeset: sampleChangeset } : { status: 'ready', changeset: data });
      })
      .catch((err) => {
        if (!cancelled) setState({ status: 'error', message: String(err?.message ?? err) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === 'loading') return <Centered testid="loading">Loading changeset…</Centered>;
  if (state.status === 'error')
    return <Centered testid="load-error">Couldn’t load changeset.json — {state.message}</Centered>;

  return (
    <>
      {state.status === 'demo' && (
        <div
          data-testid="demo-banner"
          style={{
            position: 'fixed', bottom: 8, left: 8, zIndex: 10,
            background: 'var(--bg-3)', color: 'var(--fg-dim)', border: '1px solid var(--line)',
            borderRadius: 6, padding: '4px 10px', fontSize: 12, fontFamily: 'var(--sans)',
          }}
        >
          Sample data — run the analyzer on a real PR to replace it.
        </div>
      )}
      <App changeset={state.changeset} />
    </>
  );
}

function Centered({ testid, children }: { testid: string; children: ReactNode }) {
  return (
    <div
      data-testid={testid}
      style={{ display: 'grid', placeItems: 'center', height: '100vh', color: 'var(--fg-dim)', fontFamily: 'var(--sans)' }}
    >
      <style>{css}</style>
      {children}
    </div>
  );
}
```

- [ ] **Step 4: Update `ui-src/main.tsx` to render `<Root/>`**

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './Root';

const el = document.getElementById('root');
if (el) {
  createRoot(el).render(
    <StrictMode>
      <Root />
    </StrictMode>,
  );
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- ui-src/Root.test.tsx ui-src/App.test.tsx`
Expected: PASS — Root's 3 tests pass and the existing App tests still pass (App is unchanged).

- [ ] **Step 6: Commit**

```bash
git add ui-src/Root.tsx ui-src/Root.test.tsx ui-src/main.tsx
git commit -m "feat: live-data Root loader with loading/error/demo-fallback states"
```

---

### Task 3: build to `ui/`, wire the skill, verify end-to-end

**Files:**
- Modify: `vite.config.ts` (default `outDir` → `../ui`)
- Modify: `package.json` (`build:demo` targets `docs/`)
- Modify: `.gitignore` (add `ui/`)
- Modify: `skills/pr-review/SKILL.md` (step 6 launches serve.mjs; allowed-tools + serve rule)

**Interfaces:**
- Consumes: `serve.mjs`, the built `ui/`, the analyzer.
- Produces: `npm run build` → `ui/` (plugin UI, fetches live data); `npm run build:demo` → `docs/` (Pages, sample fallback); the skill launches the browser after producing the enriched changeset. Verified end-to-end in dev mode.

- [ ] **Step 1: Point the default build at `ui/` in `vite.config.ts`**

Change the `build.outDir`:

```ts
  build: {
    outDir: '../ui',
    emptyOutDir: false,
  },
```

- [ ] **Step 2: Keep the demo build targeting `docs/` in `package.json`**

Update the `build:demo` script so it still emits and verifies `docs/`:

```json
    "build:demo": "vite build --outDir ../docs && node scripts/verify-demo-build.mjs",
```

(`build` stays `vite build` and now emits `ui/` via the config default.)

- [ ] **Step 3: Gitignore the built `ui/`**

Add to `.gitignore`:

```gitignore
ui/
```

- [ ] **Step 4: Wire the skill's launch step in `skills/pr-review/SKILL.md`**

Add the serve rule to `allowed-tools` (append to the existing list):

```
Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/serve.mjs *)
```

Replace the step-6 line (currently the Phase-3 placeholder) with:

```markdown
6. **Launch the walkthrough.** Start the local UI over the enriched changeset:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/serve.mjs" --changeset changeset.json --open

   This serves the built UI (`${CLAUDE_PLUGIN_ROOT}/ui`) and `changeset.json`, and opens the browser. It runs until stopped (Ctrl-C). If the UI hasn't been built yet in a dev checkout, run `npm run build` first.
```

- [ ] **Step 5: Build the plugin UI and verify it emits `ui/` referencing hashed assets**

Run: `npm run build`
Then verify:
```bash
node -e "const fs=require('node:fs'); const h=fs.readFileSync('ui/index.html','utf8'); if(!h.includes('<div id=\"root\">')) throw new Error('no root div'); if(!/src=\"\.\/assets\/.*\.js\"/.test(h)) throw new Error('no hashed asset ref'); console.log('OK: ui/ build present');"
```
Expected: `OK: ui/ build present`.

- [ ] **Step 6: End-to-end dev verification — analyze a fixture, serve it, fetch both routes**

```bash
node --input-type=module -e "
import { buildFixtureRepo } from './scripts/analyzer/__tests__/fixtureRepo.mjs';
import { analyzePr } from './scripts/tools.mjs';
import { serve } from './scripts/serve.mjs';
import { join } from 'node:path';
const r = buildFixtureRepo();
const out = join(r.dir, 'changeset.json');
analyzePr({ repo: r.dir, base: r.base, head: r.head, out });
const { server, url } = await serve({ uiDir: 'ui', changesetPath: out, port: 0, open: false });
const idx = await fetch(url); const cs = await (await fetch(url + 'changeset.json')).json();
console.log('index', idx.status, '| changeset changes', cs.changes.length, '| entryPoints on sig',
  cs.changes.find(c => c.kind === 'signature')?.entryPoints);
await new Promise((res) => server.close(res)); r.cleanup();
"
```
Expected: `index 200 | changeset changes 7 | entryPoints on sig [ 'POST /checkout', 'job:retryCharge' ]`.

- [ ] **Step 7: Confirm the demo build still works and the full suite is green**

Run: `npm run build:demo`
Expected: Vite build + `OK: demo build present at docs/index.html`.

Run: `npm test`
Expected: entire suite green (all phases + the new serve + Root tests).

Run: `npm run plugin:validate`
Expected: exits 0 (the SKILL.md edit keeps valid frontmatter).

- [ ] **Step 8: Commit**

```bash
git add vite.config.ts package.json .gitignore skills/pr-review/SKILL.md
git commit -m "feat: build plugin UI to ui/, launch walkthrough from the skill"
```

---

## Self-Review

**1. Spec coverage (design §E / SPEC §7 Phase 3):**
- `serve.mjs` serves built `ui/` + live `changeset.json`, opens browser → Task 1. ✓
- UI swaps hardcoded sample for `fetch('/changeset.json')` with loading/empty/error states → Task 2 (`Root`; empty is handled inside `App` from Phase 0, wrapped by the loader's ready state). ✓
- Vite build → the plugin `ui/` → Task 3. ✓
- `/pr-walkthrough:review` (the skill) launches it → Task 3 (SKILL.md step 6). ✓
- `${CLAUDE_PLUGIN_ROOT}`, no `../` → Task 3. ✓

**Deferred (documented, consistent with prior decisions):** committing the built `ui/` for real installs (distribution pass, with the `node_modules` bootstrap); the Phase 4 approval endpoint on serve.mjs (posting is Phase 4). Phase 3 is verified in dev mode.

**2. Placeholder scan:** No TODO/TBD. The `App` empty-changeset case is genuinely handled (Phase 0 added `app-empty`); the loader's ready state just renders `<App>` and relies on that.

**3. Type/interface consistency:** `serve({ uiDir, changesetPath, port, open })` and `createWalkthroughServer({ uiDir, changesetPath })` are consistent across `serve.mjs`, its test, and the Task 3 verification one-liner. `Root` renders the unchanged `App({ changeset })`. `main.tsx` imports `Root`. The Task 6 verification reuses `analyzePr` (`scripts/tools.mjs`) and `buildFixtureRepo` with the exact signatures from Phases 1–2. `data-testid`s (`loading`, `load-error`, `demo-banner`, and the reused `spine`) are consistent between `Root.tsx` and `Root.test.tsx`.

**4. Risk notes for the implementer:** the path-traversal test asserts "not 200" rather than a specific code because the WHATWG URL parser may normalize `../` client-side — the real guard is the `startsWith(root + sep)` check. `serve.mjs` uses `pathToFileURL` for its main-guard (the robust form). Building in a vitest test is intentionally avoided; the build + serve end-to-end check is a manual step (Task 3 steps 5–6), while routing and loading logic are unit-tested (Tasks 1–2).
```
