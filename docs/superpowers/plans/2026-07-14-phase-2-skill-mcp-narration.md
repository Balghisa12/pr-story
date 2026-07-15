# Phase 2 — Skill, Command, MCP Server & Narration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Phase 1 analyzer into an installable Claude Code plugin: a `/pr-walkthrough:review` command + `pr-review` skill that runs the analyzer, has the user's own Claude session fill in the narration (`why` / file `role`), and exposes `analyze_pr` / `get_blast_radius` / `post_review` via a bundled MCP server.

**Architecture:** **Root-as-plugin** — the repo root IS the plugin (no `plugins/` subdir, no copy step). Plugin manifests live in `.claude-plugin/`; `.mcp.json`, `skills/`, and `commands/` sit at the root alongside the existing `scripts/`, `schema/`, and `ui-src/`. The MCP server (`scripts/mcp-server.mjs`) is thin: it wires three pure tool functions (`scripts/tools.mjs`) that reuse the Phase 1 `runAnalyzer`. Narration is applied deterministically by `scripts/merge-narration.mjs`, which the skill drives. Posting is a dry-run preview only (real posting is Phase 4).

**Tech Stack:** Node 20+ ESM (dev v25), `@modelcontextprotocol/sdk@^1.29.0` (stdio `McpServer`), `zod@^4` (tool input schemas), vitest, ajv (existing), the Claude Code plugin system.

## Global Constraints

- **Root-as-plugin layout** (decided): `.claude-plugin/plugin.json` + `.claude-plugin/marketplace.json`; `.mcp.json`, `skills/pr-review/SKILL.md`, `commands/review.md` all at repo root. Marketplace plugin `source` is `"./"`.
- Node 20+, ESM only, named exports. New analyzer-adjacent files are `.mjs`.
- **MCP SDK is `@modelcontextprotocol/sdk` pinned `^1.29.0`** — import `McpServer` from `@modelcontextprotocol/sdk/server/mcp.js`, `StdioServerTransport` from `@modelcontextprotocol/sdk/server/stdio.js`; `registerTool(name, { title, description, inputSchema }, handler)` where `inputSchema` is a **raw zod shape** (`{ repo: z.string() }`); handler returns `{ content: [{ type: "text", text }] }`. Do **NOT** use the unreleased v2 `@modelcontextprotocol/server` package.
- Scoped MCP tool names (for `allowed-tools` / docs): `mcp__plugin_pr-walkthrough_analyzer__<tool>`.
- `${CLAUDE_PLUGIN_ROOT}` is used for every internal path in `.mcp.json`, SKILL.md, and command.md. Never `../`.
- **Human-in-the-loop:** `post_review` NEVER posts in Phase 2 — it returns a dry-run preview with `posted: false`. Real posting is Phase 4.
- **Why-source trust hierarchy:** `causal` > `commit` > `pr` > `inferred`. Narration must never overwrite a deterministic `causal` why; every `inferred` change stays labeled `inferred` (unverified). `merge-narration.mjs` enforces both structurally.
- The `changeset.json` contract (`schema/changeset.schema.json`) is locked; every emitted/merged changeset is re-validated against it.
- `claude plugin validate . --strict` must pass (run as a verification step; the `claude` CLI is at `/home/haz/.local/bin/claude`).
- **Install-time `node_modules` bootstrap is OUT OF SCOPE** (deferred to a distribution pass). Phase 2 is verified in dev mode (`claude --plugin-dir .`), where root `node_modules` resolve.
- Conventional commits. Paths relative to `/home/haz/Projects/pr-story`.

## File / Module Map

```
.claude-plugin/
  plugin.json              # plugin manifest (name, description, version, author)
  marketplace.json         # marketplace catalog (source "./")
.mcp.json                  # declares the bundled "analyzer" stdio MCP server
skills/pr-review/SKILL.md  # the review workflow + narration guardrails
commands/review.md         # thin /pr-walkthrough:review entry point
scripts/
  tools.mjs                # pure tool logic: analyzePr, getBlastRadius, postReviewPreview
  mcp-server.mjs           # buildServer() wires tools to registerTool; stdio main
  merge-narration.mjs      # mergeNarration(changeset, narration) → validated enriched changeset
  __tests__/
    tools.test.mjs
    mcpServer.test.mjs
    mergeNarration.test.mjs
    integration.test.mjs   # end-to-end: analyze → narrate → merge → blast radius
    narration.sample.json  # fixture narration used by merge + integration tests
package.json               # + @modelcontextprotocol/sdk, zod deps; + plugin:validate, mcp scripts
README.md                  # install + usage (marketplace add / plugin install)
```

Existing (Phase 1) analyzer modules under `scripts/analyzer/` are reused unchanged. Vitest `include` already covers `scripts/**/*.test.mjs`.

---

### Task 1: Plugin manifests (root-as-plugin) + validate wiring

**Files:**
- Create: `.claude-plugin/plugin.json`
- Create: `.claude-plugin/marketplace.json`
- Modify: `package.json` (add `plugin:validate` script)
- Create: `scripts/__tests__/manifests.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: valid plugin + marketplace manifests at the repo root, an npm `plugin:validate` script, and a test asserting the manifest JSON shape. Later tasks add `.mcp.json`, skill, and command that these manifests govern.

- [ ] **Step 1: Write the failing test `scripts/__tests__/manifests.test.mjs`**

```js
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const plugin = JSON.parse(readFileSync('.claude-plugin/plugin.json', 'utf8'));
const market = JSON.parse(readFileSync('.claude-plugin/marketplace.json', 'utf8'));

describe('plugin manifest', () => {
  it('names the plugin and has a description + semver version', () => {
    expect(plugin.name).toBe('pr-walkthrough');
    expect(typeof plugin.description).toBe('string');
    expect(plugin.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('marketplace manifest', () => {
  it('lists the pr-walkthrough plugin sourced from the repo root', () => {
    expect(market.name).toBe('pr-walkthrough');
    expect(Array.isArray(market.plugins)).toBe(true);
    const entry = market.plugins.find((p) => p.name === 'pr-walkthrough');
    expect(entry).toBeTruthy();
    expect(entry.source).toBe('./');
    // plugin.json and marketplace entry must agree on version (claude plugin tag checks this)
    expect(entry.version).toBe(plugin.version);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/__tests__/manifests.test.mjs`
Expected: FAIL — cannot read `.claude-plugin/plugin.json`.

- [ ] **Step 3: Create `.claude-plugin/plugin.json`**

```json
{
  "name": "pr-walkthrough",
  "description": "Grounded, visual PR review: explains what each change does, why it exists, what it impacts, and the causal links between changes.",
  "version": "0.1.0",
  "author": {
    "name": "Hazim Benslimane"
  },
  "keywords": ["code-review", "pull-request", "walkthrough", "typescript", "ts-morph"]
}
```

- [ ] **Step 4: Create `.claude-plugin/marketplace.json`**

```json
{
  "name": "pr-walkthrough",
  "description": "Marketplace for the pr-walkthrough plugin.",
  "owner": {
    "name": "Hazim Benslimane"
  },
  "plugins": [
    {
      "name": "pr-walkthrough",
      "description": "Grounded, visual PR review: explains what each change does, why it exists, what it impacts, and the causal links between changes.",
      "version": "0.1.0",
      "source": "./"
    }
  ]
}
```

- [ ] **Step 5: Add the `plugin:validate` script to `package.json` scripts block**

```json
    "plugin:validate": "claude plugin validate . --strict",
```

- [ ] **Step 6: Run the test to verify it passes, then run the live validator**

Run: `npm test -- scripts/__tests__/manifests.test.mjs`
Expected: PASS (2 tests).

Run: `npm run plugin:validate`
Expected: exits 0 (manifests valid). If the `claude` binary reports an unknown top-level field, remove it; `--strict` treats warnings as errors. Capture the output in your report.

- [ ] **Step 7: Commit**

```bash
git add .claude-plugin/ package.json scripts/__tests__/manifests.test.mjs
git commit -m "feat: root-as-plugin manifests (plugin.json + marketplace.json)"
```

---

### Task 2: MCP tool logic (pure functions)

**Files:**
- Create: `scripts/tools.mjs`
- Create: `scripts/__tests__/tools.test.mjs`

**Interfaces:**
- Consumes: `runAnalyzer` from `scripts/analyze.mjs`; `buildFixtureRepo` (test).
- Produces:
  - `analyzePr({ repo, base, head, out }): { changesetPath, summary }` — runs `runAnalyzer({ ..., write: true })`, returns the written path and a `summary` `{ pr, total, byType: { primary, derived, inferred }, entryPoints: string[] }`.
  - `getBlastRadius({ changesetPath, changeId }): { symbol, file, kind, type, impacted, entryPoints, relates } | { error }` — reads a changeset file and returns the named change's blast-radius facts, or `{ error }` if the id is absent.
  - `postReviewPreview({ comments }): { posted: false, reason, preview }` — formats comments; **never posts**.

- [ ] **Step 1: Write the failing test `scripts/__tests__/tools.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFixtureRepo } from '../analyzer/__tests__/fixtureRepo.mjs';
import { analyzePr, getBlastRadius, postReviewPreview } from '../tools.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('analyzePr', () => {
  it('writes a changeset and returns a summary', () => {
    repo = buildFixtureRepo();
    const out = join(repo.dir, 'changeset.json');
    const { changesetPath, summary } = analyzePr({ repo: repo.dir, base: repo.base, head: repo.head, out });
    expect(changesetPath).toBe(out);
    expect(summary.total).toBeGreaterThan(0);
    expect(summary.byType.primary).toBeGreaterThan(0);
    expect(summary.byType.derived).toBeGreaterThan(0);
    expect(summary.entryPoints).toEqual(expect.arrayContaining(['POST /checkout', 'job:retryCharge']));
  });
});

describe('getBlastRadius', () => {
  it('returns blast-radius facts for a change id, or an error for an unknown id', () => {
    repo = buildFixtureRepo();
    const out = join(repo.dir, 'changeset.json');
    analyzePr({ repo: repo.dir, base: repo.base, head: repo.head, out });
    const cs = JSON.parse(require('node:fs').readFileSync(out, 'utf8'));
    const sig = cs.changes.find((c) => c.kind === 'signature');
    const br = getBlastRadius({ changesetPath: out, changeId: sig.id });
    expect(br.symbol).toBe(sig.symbol);
    expect(br.entryPoints).toEqual(expect.arrayContaining(['POST /checkout', 'job:retryCharge']));
    expect(getBlastRadius({ changesetPath: out, changeId: 'C999' }).error).toBeTruthy();
  });
});

describe('postReviewPreview', () => {
  it('never posts — returns a dry-run preview', () => {
    const r = postReviewPreview({ comments: [{ changeId: 'C1', file: 'a.ts', line: 3, body: 'looks good' }] });
    expect(r.posted).toBe(false);
    expect(r.reason).toMatch(/phase 4/i);
    expect(r.preview).toHaveLength(1);
  });
});
```

Note: prefer `import { readFileSync } from 'node:fs'` at the top instead of the inline `require` shown above — `require` is not defined in ESM. Use `readFileSync` directly.

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/__tests__/tools.test.mjs`
Expected: FAIL — cannot find module `../tools.mjs`.

- [ ] **Step 3: Create `scripts/tools.mjs`**

```js
import { readFileSync } from 'node:fs';
import { runAnalyzer } from './analyze.mjs';

function summarize(cs) {
  const byType = { primary: 0, derived: 0, inferred: 0 };
  const eps = new Set();
  for (const c of cs.changes) {
    byType[c.type] = (byType[c.type] ?? 0) + 1;
    for (const e of c.entryPoints) eps.add(e);
  }
  return { pr: cs.pr, total: cs.changes.length, byType, entryPoints: [...eps].sort() };
}

export function analyzePr({ repo, base, head = 'HEAD', out }) {
  const { changeset, out: writtenPath } = runAnalyzer({ repo, base, head, out, write: true });
  return { changesetPath: writtenPath, summary: summarize(changeset) };
}

export function getBlastRadius({ changesetPath, changeId }) {
  const cs = JSON.parse(readFileSync(changesetPath, 'utf8'));
  const c = cs.changes.find((x) => x.id === changeId);
  if (!c) return { error: `no change with id ${changeId}` };
  return {
    symbol: c.symbol,
    file: c.file,
    kind: c.kind,
    type: c.type,
    impacted: c.impacted,
    entryPoints: c.entryPoints,
    relates: c.relates,
  };
}

// Human-in-the-loop: Phase 2 NEVER posts. This is a dry-run preview only.
export function postReviewPreview({ comments }) {
  const preview = (comments ?? []).map((c) => ({
    changeId: c.changeId,
    location: c.line ? `${c.file}:${c.line}` : c.file,
    body: c.body,
  }));
  return {
    posted: false,
    reason: 'Human-in-the-loop posting is implemented in Phase 4; this is a dry-run preview.',
    preview,
  };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- scripts/__tests__/tools.test.mjs`
Expected: PASS (3 tests). (Fix the test's `require` to a top-level `readFileSync` import if you copied it verbatim.)

- [ ] **Step 5: Commit**

```bash
git add scripts/tools.mjs scripts/__tests__/tools.test.mjs
git commit -m "feat: MCP tool logic — analyzePr, getBlastRadius, postReviewPreview"
```

---

### Task 3: MCP server + `.mcp.json`

**Files:**
- Modify: `package.json` (add `@modelcontextprotocol/sdk` + `zod` deps; add `mcp` script)
- Create: `scripts/mcp-server.mjs`
- Create: `.mcp.json`
- Create: `scripts/__tests__/mcpServer.test.mjs`

**Interfaces:**
- Consumes: `analyzePr`, `getBlastRadius`, `postReviewPreview` from `scripts/tools.mjs`; MCP SDK.
- Produces: `buildServer(): McpServer` registering `analyze_pr`, `get_blast_radius`, `post_review`; a stdio `main` when run directly; `.mcp.json` declaring the server. The three tools are surfaced to Claude as `mcp__plugin_pr-walkthrough_analyzer__<tool>`.

- [ ] **Step 1: Add deps + script to `package.json`**

In `dependencies` add:
```json
    "@modelcontextprotocol/sdk": "^1.29.0",
    "zod": "^4.0.0"
```
In `scripts` add:
```json
    "mcp": "node scripts/mcp-server.mjs",
```
Run `npm install` after editing.

- [ ] **Step 2: Write the failing test `scripts/__tests__/mcpServer.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildServer } from '../mcp-server.mjs';
import { buildFixtureRepo } from '../analyzer/__tests__/fixtureRepo.mjs';
import { join } from 'node:path';

let repo;
afterEach(() => repo?.cleanup());

async function connect() {
  const server = buildServer();
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverT), client.connect(clientT)]);
  return { client, server };
}

describe('MCP server', () => {
  it('exposes the three tools', async () => {
    const { client, server } = await connect();
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(['analyze_pr', 'get_blast_radius', 'post_review']);
    await client.close();
    await server.close();
  });

  it('runs analyze_pr end to end', async () => {
    repo = buildFixtureRepo();
    const { client, server } = await connect();
    const out = join(repo.dir, 'changeset.json');
    const res = await client.callTool({
      name: 'analyze_pr',
      arguments: { repo: repo.dir, base: repo.base, head: repo.head, out },
    });
    const payload = JSON.parse(res.content[0].text);
    expect(payload.changesetPath).toBe(out);
    expect(payload.summary.total).toBeGreaterThan(0);
    await client.close();
    await server.close();
  });

  it('post_review never posts', async () => {
    const { client, server } = await connect();
    const res = await client.callTool({
      name: 'post_review',
      arguments: { comments: [{ changeId: 'C1', file: 'a.ts', body: 'x' }] },
    });
    expect(JSON.parse(res.content[0].text).posted).toBe(false);
    await client.close();
    await server.close();
  });
});
```

- [ ] **Step 3: Run to verify it fails**

Run: `npm test -- scripts/__tests__/mcpServer.test.mjs`
Expected: FAIL — cannot find module `../mcp-server.mjs`.

- [ ] **Step 4: Create `scripts/mcp-server.mjs`**

```js
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { analyzePr, getBlastRadius, postReviewPreview } from './tools.mjs';

const asText = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });

export function buildServer() {
  const server = new McpServer({ name: 'pr-walkthrough', version: '0.1.0' });

  server.registerTool(
    'analyze_pr',
    {
      title: 'Analyze PR',
      description: 'Run the analyzer on a repo diff (base..head) and write changeset.json. Returns the path and a summary.',
      inputSchema: { repo: z.string(), base: z.string().optional(), head: z.string().optional(), out: z.string().optional() },
    },
    async (args) => asText(analyzePr(args)),
  );

  server.registerTool(
    'get_blast_radius',
    {
      title: 'Get blast radius',
      description: 'Return impacted files, entry points, and correlated changes for a change id in a changeset.',
      inputSchema: { changesetPath: z.string(), changeId: z.string() },
    },
    async (args) => asText(getBlastRadius(args)),
  );

  server.registerTool(
    'post_review',
    {
      title: 'Post review (dry-run)',
      description: 'Preview approved review comments. Does NOT post — posting is Phase 4 (human-in-the-loop).',
      inputSchema: {
        comments: z.array(z.object({ changeId: z.string(), file: z.string(), line: z.number().optional(), body: z.string() })),
      },
    },
    async (args) => asText(postReviewPreview(args)),
  );

  return server;
}

// stdio entry when run directly (e.g. by .mcp.json)
if (import.meta.url === `file://${process.argv[1]}`) {
  const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
  await buildServer().connect(new StdioServerTransport());
}
```

- [ ] **Step 5: Create `.mcp.json` at the repo root**

```json
{
  "mcpServers": {
    "analyzer": {
      "command": "node",
      "args": ["${CLAUDE_PLUGIN_ROOT}/scripts/mcp-server.mjs"]
    }
  }
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm test -- scripts/__tests__/mcpServer.test.mjs`
Expected: PASS (3 tests). If `zod` type errors on the raw shape, confirm the installed versions are `@modelcontextprotocol/sdk@1.29.x` and `zod@4.x` (both verified compatible).

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json scripts/mcp-server.mjs .mcp.json scripts/__tests__/mcpServer.test.mjs
git commit -m "feat: bundled MCP server exposing analyze_pr, get_blast_radius, post_review"
```

---

### Task 4: Narration merge

**Files:**
- Create: `scripts/merge-narration.mjs`
- Create: `scripts/__tests__/narration.sample.json`
- Create: `scripts/__tests__/mergeNarration.test.mjs`

**Interfaces:**
- Consumes: `validateChangeset` from `scripts/analyzer/assemble.mjs`.
- Produces: `mergeNarration(changeset, narration): Changeset` — returns a validated deep copy with `why`/`whySource` and file `role` filled from `narration`, enforcing the trust hierarchy: a change whose `whySource` is `causal` is never overwritten; any change of `type: 'inferred'` keeps `whySource: 'inferred'` regardless of what the narration claims. `narration` shape: `{ why: { [changeId]: { text, source } }, roles: { [fileId]: string } }`.

- [ ] **Step 1: Write the failing test `scripts/__tests__/mergeNarration.test.mjs`**

```js
import { describe, it, expect } from 'vitest';
import { mergeNarration } from '../merge-narration.mjs';

// Minimal valid changeset with one causal, one primary, one inferred change.
const base = {
  pr: { number: 0, title: 't', branch: 'main', description: '' },
  graph: { nodes: [{ id: 'a', label: 'a.ts', kind: 'service' }], edges: [] },
  files: { a: { name: 'a.ts', path: 'src/a.ts', kind: 'service', role: null, lines: [], calls: [], calledBy: [], changes: ['C1'], reach: [] } },
  changes: [
    { id: 'C1', symbol: 'f()', file: 'src/a.ts', kind: 'signature', type: 'primary', parent: null, whySource: null, why: null, diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
    { id: 'C2', symbol: 'g()', file: 'src/a.ts', kind: 'callsite', type: 'derived', parent: 'C1', whySource: 'causal', why: 'traced', diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
    { id: 'C3', symbol: 'h()', file: 'src/a.ts', kind: 'test', type: 'inferred', parent: null, whySource: 'inferred', why: null, diff: [], callSites: [], impacted: [], entryPoints: [], relates: [], focus: 'a', nodes: ['a'], edges: [] },
  ],
};

describe('mergeNarration', () => {
  it('fills primary why + file role, protects causal, and keeps inferred labeled', () => {
    const narration = {
      why: {
        C1: { text: 'Adds an idempotency key.', source: 'pr' },
        C2: { text: 'DO NOT OVERRIDE', source: 'inferred' }, // causal → must be ignored
        C3: { text: 'Probably covers the new guard.', source: 'pr' }, // inferred → source forced back to inferred
      },
      roles: { a: 'Core service.' },
    };
    const out = mergeNarration(base, narration);
    const byId = Object.fromEntries(out.changes.map((c) => [c.id, c]));

    expect(byId.C1.why).toBe('Adds an idempotency key.');
    expect(byId.C1.whySource).toBe('pr');

    expect(byId.C2.why).toBe('traced');        // untouched
    expect(byId.C2.whySource).toBe('causal');  // protected

    expect(byId.C3.why).toBe('Probably covers the new guard.');
    expect(byId.C3.whySource).toBe('inferred'); // forced, not 'pr'

    expect(out.files.a.role).toBe('Core service.');
  });

  it('does not mutate the input changeset', () => {
    const before = JSON.stringify(base);
    mergeNarration(base, { why: { C1: { text: 'x', source: 'pr' } }, roles: {} });
    expect(JSON.stringify(base)).toBe(before);
  });

  it('throws if the merged result violates the schema', () => {
    expect(() => mergeNarration(base, { why: { C1: { text: 'x', source: 'BOGUS' } }, roles: {} })).toThrow();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/__tests__/mergeNarration.test.mjs`
Expected: FAIL — cannot find module `../merge-narration.mjs`.

- [ ] **Step 3: Create `scripts/merge-narration.mjs`**

```js
import { validateChangeset } from './analyzer/assemble.mjs';

// Apply LLM-produced narration to a changeset, enforcing the why-source trust hierarchy.
export function mergeNarration(changeset, narration) {
  const cs = structuredClone(changeset);
  const why = narration?.why ?? {};
  const roles = narration?.roles ?? {};

  for (const c of cs.changes) {
    const n = why[c.id];
    if (!n) continue;
    if (c.whySource === 'causal') continue; // never override a deterministic trace
    c.why = n.text;
    // inferred changes must stay labeled inferred regardless of what the narration claims
    c.whySource = c.type === 'inferred' ? 'inferred' : n.source;
  }

  for (const [fileId, role] of Object.entries(roles)) {
    if (cs.files[fileId]) cs.files[fileId].role = role;
  }

  validateChangeset(cs); // throws on any contract violation (e.g. bad whySource enum)
  return cs;
}
```

- [ ] **Step 4: Create `scripts/__tests__/narration.sample.json`** (used by the integration test in Task 6; keys use the fixture's real ids — the signature change is `C4`, its file id `payment`)

```json
{
  "why": {
    "C4": { "text": "processPayment now takes an idempotencyKey so retried checkouts don't double-charge.", "source": "pr" },
    "C3": { "text": "Tracks seen keys in-process to dedup repeated charges.", "source": "commit" },
    "C5": { "text": "Likely added to cover the new dedup path — unverified.", "source": "pr" },
    "C6": { "text": "Likely added to cover the new dedup path — unverified.", "source": "pr" },
    "C7": { "text": "Local test setup.", "source": "pr" }
  },
  "roles": {
    "payment": "Core payment orchestration; charges an order and now dedups on an idempotency key.",
    "checkout": "HTTP checkout route handler.",
    "retryJob": "Background job that retries failed charges."
  }
}
```

- [ ] **Step 5: Run the merge test to verify it passes**

Run: `npm test -- scripts/__tests__/mergeNarration.test.mjs`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add scripts/merge-narration.mjs scripts/__tests__/mergeNarration.test.mjs scripts/__tests__/narration.sample.json
git commit -m "feat: deterministic narration merge with trust-hierarchy enforcement"
```

---

### Task 5: The skill + the command

**Files:**
- Create: `skills/pr-review/SKILL.md`
- Create: `commands/review.md`

**Interfaces:**
- Consumes: the MCP tools, `scripts/merge-narration.mjs`, the analyzer, and `${CLAUDE_PLUGIN_ROOT}` substitution.
- Produces: the model-facing workflow (`pr-review` skill) and the user-facing `/pr-walkthrough:review` command. These are prose/config; they're validated by `claude plugin validate` (Task 6). No test code — but the content must reference real paths and the real tool names.

- [ ] **Step 1: Create `skills/pr-review/SKILL.md`**

```markdown
---
name: pr-review
description: Grounded, visual review of a pull request or working diff. Runs the analyzer to build a changeset (what each change does, why, and its blast radius), then narrates the why/role. Use when the user asks to review, walk through, or explain a PR or diff.
allowed-tools: Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/analyze.mjs *), Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/merge-narration.mjs *), mcp__plugin_pr-walkthrough_analyzer__analyze_pr, mcp__plugin_pr-walkthrough_analyzer__get_blast_radius
argument-hint: "[base-ref]"
---

# PR Walkthrough — Review

Build a grounded walkthrough of a change: **what** each change does, **why** it exists, and **what it impacts** — with the causal links between changes.

## Steps

1. **Analyze.** Call the `analyze_pr` MCP tool (or run `node "${CLAUDE_PLUGIN_ROOT}/scripts/analyze.mjs" --repo . --out changeset.json`) for the current repo. Default base is the merge-base against the default branch; pass `base`/`head` if the user specified refs. This writes `changeset.json` with `why` and file `role` left `null`.

2. **Read the ground truth.** Read `changeset.json`, the diff, the PR description (if available), and the commit messages. Understand the whole goal of the change and the causal graph (primary changes and their derived ripples).

3. **Narrate — never invent motives.** Produce a `narration.json` `{ "why": { "<changeId>": { "text": ..., "source": ... }, ... }, "roles": { "<fileId>": ... } }` following the trust hierarchy:
   - **`causal`** (derived changes): already traced by the analyzer — **do not touch these**. The merge step ignores any narration for them.
   - **`commit`**: quote the commit message when it explains a primary change.
   - **`pr`**: use the PR description when it explains a primary change.
   - **`inferred`**: only when there is no stated reason. Write it as an explicit guess and **label it unverified** ("Likely … — verify."). The merge step forces `whySource: "inferred"` for any `inferred` change, so never dress an inferred guess up as `pr`/`commit`.
   Also write a short one-line `role` per touched file.

4. **Merge + validate.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/merge-narration.mjs" changeset.json narration.json changeset.json` (see the script's CLI). This applies the narration, enforces the trust hierarchy, and re-validates against the contract.

5. **Blast radius on demand.** Use the `get_blast_radius` MCP tool to answer "what does change X touch / what is it reachable from" while walking the reviewer through the change.

6. **(Phase 3)** Launch the local web walkthrough over the enriched `changeset.json`.

## Guardrails

- Never state a motive you cannot ground in the diff, a commit, the PR text, or a causal trace. Uncertain → `inferred`, labeled unverified.
- Posting comments to the PR is **human-in-the-loop** and is not enabled here (Phase 4). The `post_review` tool only previews.
- Check Node is available (`node --version`); warn if not (the analyzer requires Node 20+).
```

- [ ] **Step 2: Add a tiny CLI to `scripts/merge-narration.mjs` so the skill's Step 4 command works**

Append to `scripts/merge-narration.mjs`:

```js
// CLI: node merge-narration.mjs <changeset.json> <narration.json> [out.json]
if (import.meta.url === `file://${process.argv[1]}`) {
  const { readFileSync, writeFileSync } = await import('node:fs');
  const [csPath, narrPath, outPath = csPath] = process.argv.slice(2);
  if (!csPath || !narrPath) {
    console.error('usage: node merge-narration.mjs <changeset.json> <narration.json> [out.json]');
    process.exit(1);
  }
  const merged = mergeNarration(
    JSON.parse(readFileSync(csPath, 'utf8')),
    JSON.parse(readFileSync(narrPath, 'utf8')),
  );
  writeFileSync(outPath, JSON.stringify(merged, null, 2) + '\n');
  console.log(`wrote ${outPath}`);
}
```

- [ ] **Step 3: Create `commands/review.md`** (thin, user-only per the posting guardrail)

```markdown
---
description: Review the current PR / working diff and build a grounded walkthrough (what changed, why, and its blast radius).
disable-model-invocation: true
argument-hint: "[base-ref]"
---

Use the **pr-review** skill to review the current repository's diff for $ARGUMENTS.

Follow the skill's steps: analyze → read the diff/PR/commits → narrate the why/role (never invent motives; label inferred as unverified) → merge + validate. Do not post any comments — posting is human-in-the-loop and not enabled.
```

- [ ] **Step 4: Verify the merge CLI works and nothing regressed**

Run: `node scripts/merge-narration.mjs 2>&1 || true` → expect the usage line.
Run: `npm test` → full suite still green.

- [ ] **Step 5: Commit**

```bash
git add skills/ commands/ scripts/merge-narration.mjs
git commit -m "feat: pr-review skill + /pr-walkthrough:review command with narration guardrails"
```

---

### Task 6: End-to-end integration + plugin validation

**Files:**
- Create: `scripts/__tests__/integration.test.mjs`
- Create/Modify: `README.md` (install + usage)

**Interfaces:**
- Consumes: everything above.
- Produces: an end-to-end test (analyze → merge sample narration → validated enriched changeset → blast-radius query) and a README documenting install/usage. Plus a run of `claude plugin validate . --strict` with the skill + command present.

- [ ] **Step 1: Write the integration test `scripts/__tests__/integration.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFixtureRepo } from '../analyzer/__tests__/fixtureRepo.mjs';
import { analyzePr, getBlastRadius } from '../tools.mjs';
import { mergeNarration } from '../merge-narration.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const NARRATION = JSON.parse(readFileSync(join(HERE, 'narration.sample.json'), 'utf8'));

let repo;
afterEach(() => repo?.cleanup());

describe('Phase 2 end-to-end', () => {
  it('analyzes, narrates, merges, and re-validates — preserving causal, labeling inferred', () => {
    repo = buildFixtureRepo();
    const out = join(repo.dir, 'changeset.json');
    analyzePr({ repo: repo.dir, base: repo.base, head: repo.head, out });

    const cs = JSON.parse(readFileSync(out, 'utf8'));
    const enriched = mergeNarration(cs, NARRATION); // throws if invalid

    const byId = Object.fromEntries(enriched.changes.map((c) => [c.id, c]));
    const sig = enriched.changes.find((c) => c.kind === 'signature');
    // primary signature change got its narrated why
    expect(sig.why).toMatch(/idempotencyKey/i);
    // derived (causal) changes keep their traced why-source
    for (const c of enriched.changes.filter((x) => x.type === 'derived')) {
      expect(c.whySource).toBe('causal');
    }
    // inferred changes stay labeled inferred even though narration claimed 'pr'
    for (const c of enriched.changes.filter((x) => x.type === 'inferred')) {
      expect(c.whySource).toBe('inferred');
    }
    // a role got filled
    expect(enriched.files.payment.role).toMatch(/payment/i);

    // blast radius still queryable off the enriched changeset
    const br = getBlastRadius({ changesetPath: out, changeId: sig.id });
    expect(br.entryPoints).toEqual(expect.arrayContaining(['POST /checkout', 'job:retryCharge']));
  });
});
```

- [ ] **Step 2: Run to verify it passes**

Run: `npm test -- scripts/__tests__/integration.test.mjs`
Expected: PASS. (If the sample narration's ids drift from the analyzer's real ids, update `narration.sample.json` to match — the signature change is `C4`, file id `payment`.)

- [ ] **Step 3: Write `README.md`**

```markdown
# pr-walkthrough

Grounded, visual code review for pull requests. Instead of guessing what a diff does, it explains **what each change does, why it exists, and what it impacts** — and shows the **causal links between changes**.

## Install (Claude Code plugin)

```
/plugin marketplace add <owner>/pr-walkthrough
/plugin install pr-walkthrough@pr-walkthrough
```

Then run `/pr-walkthrough:review` in a repository to build a walkthrough of the current diff.

## What it does

1. Analyzes the diff with ts-morph → a `changeset.json` (change units, causal graph, blast radius, reachability).
2. Your own Claude session narrates the *why* (grounded in the PR/commits, or labeled inferred) and per-file *role*.
3. (Phase 3) Opens a local web walkthrough. (Phase 4) Optionally posts approved comments — always human-in-the-loop.

## Development

- `npm test` — run the suite.
- `npm run analyze -- --repo <path>` — run the analyzer directly.
- `npm run mcp` — start the MCP server on stdio.
- `npm run plugin:validate` — validate the plugin manifests.
- Dev the plugin live: `claude --plugin-dir .`

Requires Node 20+.
```

- [ ] **Step 4: Run the full suite + the live plugin validator**

Run: `npm test`
Expected: entire suite green (Phase 0 + Phase 1 + Phase 2).

Run: `npm run plugin:validate`
Expected: exits 0 with the skill + command + manifests all present. Capture the output. If `--strict` flags an unrecognized frontmatter field in SKILL.md/command.md, correct it to a documented field and re-run.

- [ ] **Step 5: Commit**

```bash
git add scripts/__tests__/integration.test.mjs README.md
git commit -m "test: phase 2 end-to-end (analyze → narrate → merge → blast radius); add README"
```

---

## Self-Review

**1. Spec coverage (design §D / SPEC §7 Phase 2):**
- Skill wrapping the analyzer → Task 5 (SKILL.md). ✓
- `/pr-walkthrough:review` command → Task 5 (command.md). ✓
- Claude fills `why`/`role` (narration) → Task 4 (merge) + Task 5 (skill workflow). ✓
- MCP server exposing `analyze_pr`, `get_blast_radius`, `post_review` via `.mcp.json` → Tasks 2 + 3. ✓
- Narration guardrail (never invent motives; trust tiers; inferred labeled) → enforced in merge (Task 4) + documented in skill (Task 5). ✓
- Node presence check/warn → skill guardrail (Task 5). ✓
- Plugin installable + validated → Tasks 1 + 6 (`claude plugin validate . --strict`). ✓

**Deferred (documented, consistent with decisions):** install-time `node_modules` bootstrap (SessionStart hook + `NODE_PATH`) — a distribution-pass concern; Phase 2 runs in dev mode. Real PR posting — Phase 4 (`post_review` is dry-run only). UI launch — Phase 3.

**2. Placeholder scan:** No TODO/TBD. The test's inline `require` in Task 2 is explicitly called out to be replaced with a top-level `readFileSync` import (ESM has no `require`).

**3. Type/interface consistency:** `analyzePr`/`getBlastRadius`/`postReviewPreview` signatures match between `tools.mjs` (Task 2), the MCP wiring (Task 3), and the integration test (Task 6). `mergeNarration(changeset, narration)` signature consistent across Task 4 + Task 5 CLI + Task 6. `runAnalyzer({ ..., write: true })` returns `{ changeset, out }` — consumed correctly by `analyzePr`. `validateChangeset` is imported from `scripts/analyzer/assemble.mjs` (exported in Phase 1). Fixture ids referenced (`C4` signature, `payment` file id) match Phase 1's verified output.

**4. Risk notes for the implementer:** the MCP SDK API (`McpServer`, `registerTool` raw zod shape, `InMemoryTransport.createLinkedPair`, `client.listTools`/`callTool`) was verified against `@modelcontextprotocol/sdk@1.29.0` during planning — do not substitute the v2 `@modelcontextprotocol/server` package. `claude plugin validate . --strict` is the gate for the prose artifacts (skill/command frontmatter); run it in Tasks 1 and 6 and fix any flagged fields.
```
