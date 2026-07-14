# Phase 1 — Analyzer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `scripts/analyze.mjs` — take a git diff between two refs of a TypeScript repo and emit a `changeset.json` that matches the locked contract (`schema/changeset.schema.json`), with `why` and file `role` left `null` (Phase 2 fills them).

**Architecture:** A pipeline of small, single-responsibility ESM modules under `scripts/analyzer/`, orchestrated by `scripts/analyze.mjs`. `git` provides the diff and commit provenance; **ts-morph** (TS compiler API) provides the type-aware file graph, reference resolution, causal edges, and reachability. Every module is unit-tested against a synthetic fixture repo (`fixtures/sample-app/`, a base tree + a head tree assembled into a throwaway git repo at test time); the final integration test asserts the assembled changeset both matches explicit invariants and deep-equals a committed golden snapshot.

**Tech Stack:** Node 20+ ESM (dev has v25), ts-morph 24, vitest, ajv (already a dep), git CLI.

## Global Constraints

- Node 20+, ESM only. Analyzer files are `.mjs`; the ts-morph API surface used is verified in this plan (see each task).
- Named exports only. Each module exports pure, independently testable functions.
- Output MUST validate against `schema/changeset.schema.json` before being written; a validation failure is a hard error (non-zero exit).
- **Deterministic:** no `Math.random`, no wall-clock in output. Same repo + same refs → byte-identical `changeset.json`. `why` (for primary/inferred) and file `role` are always `null` in Phase 1; `whySource`/`why` for **derived** changes are set deterministically (`causal`), and `whySource: "commit"` + quoted `why` may be set from commit provenance for primary changes.
- Change `type` values: `primary` | `derived` | `inferred`. Change `kind`: `signature` | `new` | `callsite` | `test` | `migration` | `refactor`. File `kind`: `entry` | `route` | `job` | `service` | `db` | `test` | `migration`. `whySource`: `pr` | `commit` | `causal` | `inferred` (or `null`).
- ts-morph is loaded from the repo's own `tsconfig.json` of the target repo (the fixture provides one). Barrel files (pure re-export `index.ts`) are collapsed so graph edges point at real definitions.
- Contract is authoritative (`schema/types.ts` + `schema/changeset.schema.json`, from Phase 0). The analyzer conforms to it; never change the schema to fit the analyzer.
- Conventional commits (`feat:`/`fix:`/`test:`/`chore:`). All paths relative to repo root `/home/haz/Projects/pr-story`.

## Module / File Map

```
scripts/
  analyze.mjs                 # CLI entry: parse args, run pipeline, validate + write
  analyzer/
    git.mjs                   # git wrappers: diff, refs, blame/log (child_process)
    diff.mjs                  # parse unified diff → structured per-file hunks
    project.mjs               # load ts-morph Project from a repo's tsconfig
    ids.mjs                   # PATH_TO_ID stable id map + fileIdFor
    classify.mjs              # file kind + barrel detection (path + content heuristics)
    fileGraph.mjs             # calls/calledBy graph (one ts-morph pass, barrels collapsed)
    changeUnits.mjs           # map diff hunks → change units (+ structural kind)
    causal.mjs                # references → derived/callsite + parent + causal why; ordering
    entryPoints.mjs           # detect entry points (routes/jobs) + labels
    reachability.mjs          # transitive callers → impacted, entryPoints, per-file reach
    provenance.mjs            # commit message provenance for primary changes
    assemble.mjs              # build final Changeset (graph/files/changes + focus/nodes/edges/relates), validate
  __tests__/                  # analyzer unit + integration tests (*.test.mjs)
    fixtureRepo.mjs           # test helper: build throwaway git repo from fixtures/sample-app
fixtures/
  sample-app/
    base/                     # base TS project (tsconfig + src + test) — compiles
    head/                     # base with the PR applied
  sample-app.golden.json      # committed analyzer output snapshot (deterministic fields)
```

Test runner note: vitest's `include` must be extended to pick up `scripts/**/*.test.mjs` (Task 1).

---

### Task 1: Phase 1 scaffold — deps, fixture repo (base + head), fixture harness

**Files:**
- Modify: `package.json` (add `ts-morph` dependency; no script changes)
- Modify: `vitest.config.ts` (add `scripts/**/*.test.mjs` to `include`)
- Create: `fixtures/sample-app/base/tsconfig.json`
- Create: `fixtures/sample-app/base/src/services/payment.ts`
- Create: `fixtures/sample-app/base/src/db/payments.repo.ts`
- Create: `fixtures/sample-app/base/src/db/migrations/001_init.ts`
- Create: `fixtures/sample-app/base/src/routes/router.ts`
- Create: `fixtures/sample-app/base/src/routes/checkout.ts`
- Create: `fixtures/sample-app/base/src/jobs/retry.job.ts`
- Create: `fixtures/sample-app/base/test/payment.test.ts`
- Create: `fixtures/sample-app/head/**` (same tree, PR applied — see Step 4)
- Create: `scripts/analyzer/__tests__/fixtureRepo.mjs`
- Create: `scripts/analyzer/__tests__/fixtureRepo.test.mjs`

**Interfaces:**
- Consumes: nothing.
- Produces: the fixture trees and `buildFixtureRepo()` → `{ dir, base, head, cleanup }` where `dir` is a temp path holding a git repo with two commits (base tree, then head tree), `base`/`head` are the short SHAs, and `cleanup()` removes the temp dir. Every later task's tests call `buildFixtureRepo()`.

- [ ] **Step 1: Add ts-morph and update vitest include**

In `package.json` `dependencies`, add (keep alphabetical-ish, after `react-dom` or wherever fits):
```json
    "ts-morph": "^24.0.0"
```
Run `npm install` after editing.

In `vitest.config.ts`, change the `include` array to:
```ts
    include: ['ui-src/**/*.test.{ts,tsx}', 'schema/**/*.test.ts', 'scripts/**/*.test.mjs'],
```

- [ ] **Step 2: Create the base fixture project**

`fixtures/sample-app/base/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "skipLibCheck": true
  },
  "include": ["src", "test"]
}
```

`fixtures/sample-app/base/src/services/payment.ts`:
```ts
import { saveCharge, Charge } from '../db/payments.repo';

export interface Order { id: string; amount: number; }

export async function processPayment(order: Order): Promise<Charge> {
  return saveCharge(order.id, order.amount);
}
```

`fixtures/sample-app/base/src/db/payments.repo.ts`:
```ts
export interface Charge { orderId: string; amount: number; }

const charges: Charge[] = [];

export async function saveCharge(orderId: string, amount: number): Promise<Charge> {
  const c = { orderId, amount };
  charges.push(c);
  return c;
}
```

`fixtures/sample-app/base/src/db/migrations/001_init.ts`:
```ts
export const up = 'CREATE TABLE charges (order_id text, amount int);';
```

`fixtures/sample-app/base/src/routes/router.ts`:
```ts
type Handler = (...args: unknown[]) => unknown;

export const router = {
  post(_path: string, _handler: Handler): void {},
  get(_path: string, _handler: Handler): void {},
};
```

`fixtures/sample-app/base/src/routes/checkout.ts`:
```ts
import { processPayment, Order } from '../services/payment';
import { router } from './router';

export async function checkoutHandler(order: Order) {
  return processPayment(order);
}

router.post('/checkout', checkoutHandler);
```

`fixtures/sample-app/base/src/jobs/retry.job.ts`:
```ts
import { processPayment, Order } from '../services/payment';

export async function retryCharge(order: Order) {
  return processPayment(order);
}
```

`fixtures/sample-app/base/test/payment.test.ts`:
```ts
import { processPayment } from '../src/services/payment';

export async function chargesOnce() {
  const order = { id: 'a', amount: 10 };
  return processPayment(order);
}
```

- [ ] **Step 3: Create the head fixture project (the "PR")**

Copy the entire `base/` tree to `head/`, then apply these edits. Files NOT listed below are byte-identical to their `base/` counterpart — copy them unchanged (`payments.repo.ts`, `migrations/001_init.ts`, `router.ts`).

`fixtures/sample-app/head/src/services/payment.ts` (signature change C1 + dedup guard C2):
```ts
import { saveCharge, Charge } from '../db/payments.repo';

export interface Order { id: string; amount: number; }

const seen = new Set<string>();

export async function processPayment(order: Order, idempotencyKey: string): Promise<Charge> {
  if (seen.has(idempotencyKey)) {
    return saveCharge(order.id, 0);
  }
  seen.add(idempotencyKey);
  return saveCharge(order.id, order.amount);
}
```

`fixtures/sample-app/head/src/routes/checkout.ts` (call-site update C3):
```ts
import { processPayment, Order } from '../services/payment';
import { router } from './router';

export async function checkoutHandler(order: Order) {
  return processPayment(order, 'idem-' + order.id);
}

router.post('/checkout', checkoutHandler);
```

`fixtures/sample-app/head/src/jobs/retry.job.ts` (call-site update C4):
```ts
import { processPayment, Order } from '../services/payment';

export async function retryCharge(order: Order) {
  return processPayment(order, order.id);
}
```

`fixtures/sample-app/head/test/payment.test.ts` (new test C5):
```ts
import { processPayment } from '../src/services/payment';

export async function chargesOnce() {
  const order = { id: 'a', amount: 10 };
  return processPayment(order, 'k');
}

export async function dedupsRepeatedCharges() {
  const order = { id: 'b', amount: 20 };
  await processPayment(order, 'dup');
  return processPayment(order, 'dup');
}
```

- [ ] **Step 4: Write the fixture harness `scripts/analyzer/__tests__/fixtureRepo.mjs`**

```js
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
```

- [ ] **Step 5: Write the harness test `scripts/analyzer/__tests__/fixtureRepo.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { buildFixtureRepo } from './fixtureRepo.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('buildFixtureRepo', () => {
  it('builds a repo with two distinct commits', () => {
    repo = buildFixtureRepo();
    expect(repo.base).toBeTruthy();
    expect(repo.head).toBeTruthy();
    expect(repo.base).not.toBe(repo.head);
  });

  it('has a diff between base and head touching the expected files', () => {
    repo = buildFixtureRepo();
    const names = execFileSync('git', ['diff', '--name-only', `${repo.base}..${repo.head}`], {
      cwd: repo.dir, encoding: 'utf8',
    }).trim().split('\n').sort();
    expect(names).toEqual([
      'src/jobs/retry.job.ts',
      'src/routes/checkout.ts',
      'src/services/payment.ts',
      'test/payment.test.ts',
    ]);
  });
});
```

- [ ] **Step 6: Run and verify**

Run: `npm install && npm test -- scripts/analyzer/__tests__/fixtureRepo.test.mjs`
Expected: 2 tests pass; the diff name list matches exactly.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json vitest.config.ts fixtures/ scripts/analyzer/__tests__/fixtureRepo.mjs scripts/analyzer/__tests__/fixtureRepo.test.mjs
git commit -m "test: add sample-app fixture repo and build harness for the analyzer"
```

---

### Task 2: git wrappers + unified diff parser

**Files:**
- Create: `scripts/analyzer/git.mjs`
- Create: `scripts/analyzer/diff.mjs`
- Create: `scripts/analyzer/__tests__/diff.test.mjs`

**Interfaces:**
- Consumes: `buildFixtureRepo`.
- Produces:
  - `git.mjs`: `gitDiff(repo, base, head): string` (unified diff, `--no-color -U3`), `gitShow(repo, ref, format): string`, `currentBranch(repo): string`, `runGit(repo, args): string`.
  - `diff.mjs`: `parseDiff(unified: string): FileDiff[]` where `FileDiff = { path, oldPath, status, hunks }`, `status` ∈ `'A'|'M'|'D'|'R'`, and `hunks = [{ oldStart, newStart, lines: [{ t, text, n }] }]` with `t` ∈ `'ctx'|'add'|'del'` and `n` = the line number in the **new** file (for `add`/`ctx`) or `null` for `del`.

- [ ] **Step 1: Write the failing test `scripts/analyzer/__tests__/diff.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { gitDiff } from '../git.mjs';
import { parseDiff } from '../diff.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('parseDiff', () => {
  it('parses the fixture diff into per-file hunks', () => {
    repo = buildFixtureRepo();
    const files = parseDiff(gitDiff(repo.dir, repo.base, repo.head));
    const byPath = Object.fromEntries(files.map((f) => [f.path, f]));

    expect(Object.keys(byPath).sort()).toEqual([
      'src/jobs/retry.job.ts',
      'src/routes/checkout.ts',
      'src/services/payment.ts',
      'test/payment.test.ts',
    ]);
    expect(byPath['src/services/payment.ts'].status).toBe('M');

    const payment = byPath['src/services/payment.ts'];
    const added = payment.hunks.flatMap((h) => h.lines).filter((l) => l.t === 'add');
    // the new signature line is among the added lines
    expect(added.some((l) => l.text.includes('idempotencyKey: string'))).toBe(true);
    // added/context lines carry a new-file line number; deletes carry null
    expect(added.every((l) => typeof l.n === 'number')).toBe(true);
    const deleted = payment.hunks.flatMap((h) => h.lines).filter((l) => l.t === 'del');
    expect(deleted.every((l) => l.n === null)).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/analyzer/__tests__/diff.test.mjs`
Expected: FAIL — cannot find module `../git.mjs`.

- [ ] **Step 3: Create `scripts/analyzer/git.mjs`**

```js
import { execFileSync } from 'node:child_process';

export function runGit(repo, args) {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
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
```

- [ ] **Step 4: Create `scripts/analyzer/diff.mjs`**

```js
// Minimal unified-diff parser. Emits per-file hunks with new-file line numbers.
const HUNK_RE = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

export function parseDiff(unified) {
  const files = [];
  let file = null;
  let hunk = null;
  let newLine = 0;

  const lines = unified.split('\n');
  for (const line of lines) {
    if (line.startsWith('diff --git ')) {
      file = { path: null, oldPath: null, status: 'M', hunks: [] };
      files.push(file);
      hunk = null;
      continue;
    }
    if (!file) continue;

    if (line.startsWith('new file mode')) file.status = 'A';
    else if (line.startsWith('deleted file mode')) file.status = 'D';
    else if (line.startsWith('rename from ')) { file.status = 'R'; file.oldPath = line.slice(12); }
    else if (line.startsWith('rename to ')) file.path = line.slice(10);
    else if (line.startsWith('--- ')) {
      const p = line.slice(4);
      file.oldPath = p === '/dev/null' ? null : p.replace(/^a\//, '');
    } else if (line.startsWith('+++ ')) {
      const p = line.slice(4);
      if (p !== '/dev/null') file.path = p.replace(/^b\//, '');
    } else {
      const m = HUNK_RE.exec(line);
      if (m) {
        newLine = Number(m[2]);
        hunk = { oldStart: Number(m[1]), newStart: Number(m[2]), lines: [] };
        file.hunks.push(hunk);
      } else if (hunk) {
        if (line.startsWith('+')) hunk.lines.push({ t: 'add', text: line.slice(1), n: newLine++ });
        else if (line.startsWith('-')) hunk.lines.push({ t: 'del', text: line.slice(1), n: null });
        else if (line.startsWith(' ')) hunk.lines.push({ t: 'ctx', text: line.slice(1), n: newLine++ });
        // '\ No newline at end of file' and others are ignored
      }
    }
  }
  // path fallback for pure-mode changes
  for (const f of files) if (!f.path && f.oldPath) f.path = f.oldPath;
  return files.filter((f) => f.path);
}
```

- [ ] **Step 5: Run to verify it passes**

Run: `npm test -- scripts/analyzer/__tests__/diff.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add scripts/analyzer/git.mjs scripts/analyzer/diff.mjs scripts/analyzer/__tests__/diff.test.mjs
git commit -m "feat: git wrappers and unified diff parser for the analyzer"
```

---

### Task 3: ts-morph project loader

**Files:**
- Create: `scripts/analyzer/project.mjs`
- Create: `scripts/analyzer/__tests__/project.test.mjs`

**Interfaces:**
- Consumes: `buildFixtureRepo`; ts-morph.
- Produces: `loadProject(repo): Project` — a ts-morph `Project` created from `<repo>/tsconfig.json`, loading the head working tree. Verified API: `new Project({ tsConfigFilePath })`, `project.getSourceFiles()`, `sf.getFilePath()`, `sf.isInNodeModules()`.

- [ ] **Step 1: Write the failing test `scripts/analyzer/__tests__/project.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('loadProject', () => {
  it('loads the repo source files (excluding node_modules)', () => {
    repo = buildFixtureRepo();
    const project = loadProject(repo.dir);
    const rels = project.getSourceFiles()
      .filter((s) => !s.isInNodeModules())
      .map((s) => s.getFilePath().slice(repo.dir.length + 1))
      .sort();
    expect(rels).toContain('src/services/payment.ts');
    expect(rels).toContain('src/routes/checkout.ts');
    expect(rels).toContain('test/payment.test.ts');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/analyzer/__tests__/project.test.mjs`
Expected: FAIL — cannot find module `../project.mjs`.

- [ ] **Step 3: Create `scripts/analyzer/project.mjs`**

```js
import { Project } from 'ts-morph';
import { join } from 'node:path';

// Load a type-aware ts-morph project from the target repo's tsconfig.
export function loadProject(repo) {
  return new Project({
    tsConfigFilePath: join(repo, 'tsconfig.json'),
    skipAddingFilesFromTsConfig: false,
  });
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- scripts/analyzer/__tests__/project.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/analyzer/project.mjs scripts/analyzer/__tests__/project.test.mjs
git commit -m "feat: ts-morph project loader"
```

---

### Task 4: stable ids + file classification

**Files:**
- Create: `scripts/analyzer/ids.mjs`
- Create: `scripts/analyzer/classify.mjs`
- Create: `scripts/analyzer/__tests__/classify.test.mjs`

**Interfaces:**
- Consumes: nothing (pure functions over paths + ts-morph source files).
- Produces:
  - `ids.mjs`: `buildIdMap(paths: string[]): Record<string,string>` mapping repo-relative path → short stable id (basename without extension, camel-ish; collisions disambiguated by prefixing the parent dir). `fileIdFor(idMap, path)` returns the id or `null`.
  - `classify.mjs`: `classifyKind(relPath): FileKind` (`entry`|`route`|`job`|`service`|`db`|`test`|`migration`) via path heuristics; `isBarrel(sourceFile): boolean` true when a file only re-exports (`export ... from`) and declares nothing.

- [ ] **Step 1: Write the failing test `scripts/analyzer/__tests__/classify.test.mjs`**

```js
import { describe, it, expect } from 'vitest';
import { buildIdMap, fileIdFor } from '../ids.mjs';
import { classifyKind } from '../classify.mjs';

describe('buildIdMap', () => {
  it('derives short stable ids and disambiguates collisions', () => {
    const map = buildIdMap([
      'src/services/payment.ts',
      'src/routes/checkout.ts',
      'src/a/index.ts',
      'src/b/index.ts',
    ]);
    expect(map['src/services/payment.ts']).toBe('payment');
    expect(map['src/routes/checkout.ts']).toBe('checkout');
    // collision on "index" → disambiguated by parent dir
    expect(map['src/a/index.ts']).toBe('aIndex');
    expect(map['src/b/index.ts']).toBe('bIndex');
    expect(fileIdFor(map, 'src/services/payment.ts')).toBe('payment');
    expect(fileIdFor(map, 'nope.ts')).toBeNull();
  });
});

describe('classifyKind', () => {
  it('classifies by path convention', () => {
    expect(classifyKind('src/routes/checkout.ts')).toBe('route');
    expect(classifyKind('src/jobs/retry.job.ts')).toBe('job');
    expect(classifyKind('src/services/payment.ts')).toBe('service');
    expect(classifyKind('src/db/payments.repo.ts')).toBe('db');
    expect(classifyKind('src/db/migrations/001_init.ts')).toBe('migration');
    expect(classifyKind('test/payment.test.ts')).toBe('test');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/analyzer/__tests__/classify.test.mjs`
Expected: FAIL — cannot find module `../ids.mjs`.

- [ ] **Step 3: Create `scripts/analyzer/ids.mjs`**

```js
function baseId(relPath) {
  const file = relPath.split('/').pop() ?? relPath;
  return file.replace(/\.(ts|tsx|mts|cts)$/, '').replace(/\.(test|spec|repo|job|service)$/, '');
}

// Camel-join two path words: "a" + "index" → "aIndex".
function camel(prefix, name) {
  return prefix + name.charAt(0).toUpperCase() + name.slice(1);
}

export function buildIdMap(paths) {
  const map = {};
  const taken = new Map(); // id → path that claimed it
  for (const p of paths) {
    let id = baseId(p);
    if (taken.has(id) || Object.values(map).includes(id)) {
      const parts = p.split('/');
      const parent = parts[parts.length - 2] ?? 'x';
      id = camel(parent, baseId(p));
    }
    // final collision guard: append an index
    let unique = id;
    let i = 2;
    while (Object.values(map).includes(unique)) unique = id + i++;
    map[p] = unique;
    taken.set(unique, p);
  }
  return map;
}

export function fileIdFor(idMap, path) {
  return idMap[path] ?? null;
}
```

- [ ] **Step 4: Create `scripts/analyzer/classify.mjs`**

```js
// File kind from path convention. Order matters (migration before db, test before service).
export function classifyKind(relPath) {
  const p = relPath.toLowerCase();
  if (/(^|\/)migrations?\//.test(p) || /\.migration\.[cm]?tsx?$/.test(p)) return 'migration';
  if (/\.(test|spec)\.[cm]?tsx?$/.test(p) || /(^|\/)(test|tests|__tests__)\//.test(p)) return 'test';
  if (/(^|\/)routes?\//.test(p) || /\.route\.[cm]?tsx?$/.test(p)) return 'route';
  if (/(^|\/)jobs?\//.test(p) || /\.job\.[cm]?tsx?$/.test(p)) return 'job';
  if (/(^|\/)(db|repositor(y|ies)|models?)\//.test(p) || /\.(repo|repository|model|entity)\.[cm]?tsx?$/.test(p)) return 'db';
  if (/(^|\/)(cli|bin)\//.test(p) || /(^|\/)(main|index|server|app)\.[cm]?tsx?$/.test(p)) return 'entry';
  return 'service';
}

// A barrel re-exports other modules and declares nothing of its own.
export function isBarrel(sourceFile) {
  const hasReexport = sourceFile.getExportDeclarations().some((d) => d.getModuleSpecifier());
  if (!hasReexport) return false;
  const declares =
    sourceFile.getFunctions().length +
    sourceFile.getClasses().length +
    sourceFile.getInterfaces().length +
    sourceFile.getVariableStatements().length +
    sourceFile.getTypeAliases().length;
  return declares === 0;
}
```

Note: `classifyKind('src/db/migrations/001_init.ts')` must return `migration` — the migrations rule is checked first, so it wins over the `db` rule.

- [ ] **Step 5: Run to verify it passes**

Run: `npm test -- scripts/analyzer/__tests__/classify.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add scripts/analyzer/ids.mjs scripts/analyzer/classify.mjs scripts/analyzer/__tests__/classify.test.mjs
git commit -m "feat: stable file ids and path-based file classification"
```

---

### Task 5: file dependency graph (calls / calledBy)

**Files:**
- Create: `scripts/analyzer/fileGraph.mjs`
- Create: `scripts/analyzer/__tests__/fileGraph.test.mjs`

**Interfaces:**
- Consumes: `loadProject`, `buildIdMap`, `classifyKind`, `isBarrel`.
- Produces: `buildFileGraph(project, repo): { idMap, kinds, calls, calledBy, edges }` where `calls`/`calledBy` are `Record<fileId, fileId[]>`, `edges` is `[fileId, fileId][]` (importer → imported, deduped), and `kinds` is `Record<fileId, FileKind>`. Barrel files are collapsed: an import that resolves to a barrel is followed through to the barrel's own re-export targets. Verified API: `sf.getImportDeclarations()`, `imp.getModuleSpecifierSourceFile()`, `sf.isInNodeModules()`, `sf.getExportDeclarations()`, `ed.getModuleSpecifierSourceFile()`.

- [ ] **Step 1: Write the failing test `scripts/analyzer/__tests__/fileGraph.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';
import { buildFileGraph } from '../fileGraph.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('buildFileGraph', () => {
  it('computes calls/calledBy edges for the fixture', () => {
    repo = buildFixtureRepo();
    const g = buildFileGraph(loadProject(repo.dir), repo.dir);

    // importer -> imported
    const edgeSet = new Set(g.edges.map((e) => e.join('->')));
    expect(edgeSet.has('checkout->payment')).toBe(true);
    expect(edgeSet.has('retryJob->payment')).toBe(true);
    expect(edgeSet.has('payment->paymentsRepo') || edgeSet.has('payment->payments')).toBe(true);

    // calledBy is the inverse
    expect(g.calledBy['payment']).toEqual(expect.arrayContaining(['checkout', 'retryJob']));
    expect(g.kinds['checkout']).toBe('route');
    expect(g.kinds['payment']).toBe('service');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/analyzer/__tests__/fileGraph.test.mjs`
Expected: FAIL — cannot find module `../fileGraph.mjs`.

- [ ] **Step 3: Create `scripts/analyzer/fileGraph.mjs`**

```js
import { buildIdMap, fileIdFor } from './ids.mjs';
import { classifyKind, isBarrel } from './classify.mjs';

function rel(repo, sf) {
  return sf.getFilePath().slice(repo.length + 1);
}

// Follow a resolved import target through barrels to the concrete definition file(s).
function resolveThroughBarrels(target, seen = new Set()) {
  if (!target || seen.has(target)) return [];
  seen.add(target);
  if (!isBarrel(target)) return [target];
  const out = [];
  for (const ed of target.getExportDeclarations()) {
    const next = ed.getModuleSpecifierSourceFile();
    if (next) out.push(...resolveThroughBarrels(next, seen));
  }
  return out;
}

export function buildFileGraph(project, repo) {
  const files = project.getSourceFiles().filter((s) => !s.isInNodeModules());
  const paths = files.map((s) => rel(repo, s));
  const idMap = buildIdMap(paths);

  const kinds = {};
  for (const p of paths) kinds[fileIdFor(idMap, p)] = classifyKind(p);

  const calls = {};
  const calledBy = {};
  const edgeSet = new Set();
  for (const id of Object.values(idMap)) { calls[id] = []; calledBy[id] = []; }

  for (const sf of files) {
    const fromId = fileIdFor(idMap, rel(repo, sf));
    for (const imp of sf.getImportDeclarations()) {
      const direct = imp.getModuleSpecifierSourceFile();
      if (!direct || direct.isInNodeModules()) continue;
      for (const resolved of resolveThroughBarrels(direct)) {
        const toId = fileIdFor(idMap, rel(repo, resolved));
        if (!toId || toId === fromId) continue;
        const key = `${fromId}->${toId}`;
        if (!edgeSet.has(key)) {
          edgeSet.add(key);
          calls[fromId].push(toId);
          calledBy[toId].push(fromId);
        }
      }
    }
  }
  const edges = [...edgeSet].map((k) => k.split('->'));
  return { idMap, kinds, calls, calledBy, edges };
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- scripts/analyzer/__tests__/fileGraph.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/analyzer/fileGraph.mjs scripts/analyzer/__tests__/fileGraph.test.mjs
git commit -m "feat: ts-morph file dependency graph with barrel collapse"
```

---

### Task 6: change-unit extraction

**Files:**
- Create: `scripts/analyzer/changeUnits.mjs`
- Create: `scripts/analyzer/__tests__/changeUnits.test.mjs`

**Interfaces:**
- Consumes: `parseDiff` output, the ts-morph `project`, `repo`.
- Produces: `extractChangeUnits(fileDiffs, project, repo): ChangeUnit[]` where each `ChangeUnit = { file, symbol, kind, diff, changedNewLines }`:
  - `file`: repo-relative path.
  - `symbol`: enclosing declaration name + `()` for functions/methods (e.g. `processPayment()`), or the declaration name, or the file basename for top-level/unknown.
  - `kind`: `signature` (changed lines hit the declaration's signature span: decl start → body start), `new` (declaration entirely within added lines), `test` (test file), `migration` (migration file), `refactor` (body-only change), `callsite` (only call expressions changed — assigned later by causal.mjs, so extraction emits `refactor` for these and causal reclassifies).
  - `diff`: the file's diff lines (`{t,text,n}`) for this unit's hunks.
  - `changedNewLines`: sorted array of new-file line numbers touched (add/ctx-adjacent) — used by causal/reachability.
  - One unit per (file, enclosing declaration). Lines not inside any declaration group under a single file-level unit with `symbol` = basename and `kind` = `refactor`.
  - Verified API: `sf.getDescendantAtPos(pos)`, `node.getFirstAncestor(pred)`, `Node.isFunctionDeclaration/isMethodDeclaration/isClassDeclaration/isVariableStatement/isInterfaceDeclaration`, `sf.compilerNode.getPositionOfLineAndCharacter(line0, 0)`, `decl.getStart()/getEnd()`, `decl.getBody?.()`, `sf.getLineAndColumnAtPos(pos).line`.

- [ ] **Step 1: Write the failing test `scripts/analyzer/__tests__/changeUnits.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';
import { gitDiff } from '../git.mjs';
import { parseDiff } from '../diff.mjs';
import { extractChangeUnits } from '../changeUnits.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('extractChangeUnits', () => {
  it('groups diff lines into declaration-scoped units', () => {
    repo = buildFixtureRepo();
    const project = loadProject(repo.dir);
    const units = extractChangeUnits(parseDiff(gitDiff(repo.dir, repo.base, repo.head)), project, repo.dir);

    const paymentUnits = units.filter((u) => u.file === 'src/services/payment.ts');
    // processPayment signature change is present and classified as a signature change
    const proc = paymentUnits.find((u) => u.symbol === 'processPayment()');
    expect(proc).toBeTruthy();
    expect(proc.kind).toBe('signature');

    // the callsite files each produce a unit inside their handler
    const checkout = units.find((u) => u.file === 'src/routes/checkout.ts');
    expect(checkout.symbol).toBe('checkoutHandler()');

    // the test file's added function is classified test
    const test = units.find((u) => u.file === 'test/payment.test.ts');
    expect(test.kind).toBe('test');
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/analyzer/__tests__/changeUnits.test.mjs`
Expected: FAIL — cannot find module `../changeUnits.mjs`.

- [ ] **Step 3: Create `scripts/analyzer/changeUnits.mjs`**

```js
import { Node } from 'ts-morph';
import { classifyKind } from './classify.mjs';

function declPredicate(a) {
  return (
    Node.isFunctionDeclaration(a) ||
    Node.isMethodDeclaration(a) ||
    Node.isClassDeclaration(a) ||
    Node.isInterfaceDeclaration(a) ||
    Node.isVariableStatement(a) ||
    Node.isTypeAliasDeclaration(a)
  );
}

function declName(decl) {
  if (Node.isFunctionDeclaration(decl) || Node.isMethodDeclaration(decl)) {
    return (decl.getName() ?? 'anonymous') + '()';
  }
  if (Node.isClassDeclaration(decl) || Node.isInterfaceDeclaration(decl) || Node.isTypeAliasDeclaration(decl)) {
    return decl.getName() ?? 'anonymous';
  }
  if (Node.isVariableStatement(decl)) {
    const d = decl.getDeclarations()[0];
    return d ? d.getName() : 'var';
  }
  return 'unknown';
}

// signature span = decl start line .. body start line (inclusive). No body → just the decl line.
function signatureLines(sf, decl) {
  const start = sf.getLineAndColumnAtPos(decl.getStart()).line;
  const body = typeof decl.getBody === 'function' ? decl.getBody() : undefined;
  const end = body ? sf.getLineAndColumnAtPos(body.getStart()).line : sf.getLineAndColumnAtPos(decl.getEnd()).line;
  return { start, end };
}

export function extractChangeUnits(fileDiffs, project, repo) {
  const units = [];
  for (const fd of fileDiffs) {
    if (fd.status === 'D') continue; // deletions produce no navigable unit in Phase 1
    const sf = project.getSourceFile((f) => f.getFilePath().slice(repo.length + 1) === fd.path);
    const fileKind = classifyKind(fd.path);
    const changedNewLines = fd.hunks
      .flatMap((h) => h.lines)
      .filter((l) => l.t !== 'del' && typeof l.n === 'number')
      .map((l) => l.n)
      .sort((a, b) => a - b);

    // Group changed new-lines by enclosing declaration.
    const byDecl = new Map(); // decl node (or null) -> {decl, lines:Set}
    for (const n of changedNewLines) {
      let decl = null;
      if (sf) {
        const pos = sf.compilerNode.getPositionOfLineAndCharacter(n - 1, 0);
        const node = sf.getDescendantAtPos(Math.min(pos, sf.getEnd() - 1));
        const found = node?.getFirstAncestor(declPredicate);
        if (found) decl = found;
      }
      const key = decl ?? 'file';
      if (!byDecl.has(key)) byDecl.set(key, { decl, lines: new Set() });
      byDecl.get(key).lines.add(n);
    }
    if (byDecl.size === 0) byDecl.set('file', { decl: null, lines: new Set() });

    for (const { decl, lines } of byDecl.values()) {
      let kind;
      let symbol;
      if (!decl) {
        kind = fileKind === 'test' ? 'test' : fileKind === 'migration' ? 'migration' : 'refactor';
        symbol = fd.path.split('/').pop();
      } else {
        symbol = declName(decl);
        const declStartLine = sf.getLineAndColumnAtPos(decl.getStart()).line;
        const declEndLine = sf.getLineAndColumnAtPos(decl.getEnd()).line;
        const isNew = [...lines].every((n) => n >= declStartLine && n <= declEndLine) &&
          fd.hunks.flatMap((h) => h.lines).filter((l) => l.n && l.n >= declStartLine && l.n <= declEndLine)
            .every((l) => l.t === 'add');
        const sig = signatureLines(sf, decl);
        const hitsSignature = [...lines].some((n) => n >= sig.start && n <= sig.end);
        if (fileKind === 'test') kind = 'test';
        else if (fileKind === 'migration') kind = 'migration';
        else if (isNew) kind = 'new';
        else if (hitsSignature) kind = 'signature';
        else kind = 'refactor';
      }
      units.push({
        file: fd.path,
        symbol,
        kind,
        diff: fd.hunks.flatMap((h) => h.lines),
        changedNewLines: [...lines].sort((a, b) => a - b),
      });
    }
  }
  return units;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- scripts/analyzer/__tests__/changeUnits.test.mjs`
Expected: PASS. (If `processPayment()` comes back as `new` rather than `signature`, the guard block added the `seen`/`if` body lines under the same declaration — confirm the signature line `processPayment(order: Order, idempotencyKey: string)` is among the changed lines and hits the signature span; the fixture is constructed so it does.)

- [ ] **Step 5: Commit**

```bash
git add scripts/analyzer/changeUnits.mjs scripts/analyzer/__tests__/changeUnits.test.mjs
git commit -m "feat: declaration-scoped change-unit extraction"
```

---

### Task 7: causal graph (derived changes, parents, ordering)

**Files:**
- Create: `scripts/analyzer/causal.mjs`
- Create: `scripts/analyzer/__tests__/causal.test.mjs`

**Interfaces:**
- Consumes: change units (Task 6), `project`, `repo`.
- Produces: `assignCausality(units, project, repo): Change[]` — assigns each unit an `id` (`C1`, `C2`, … in a stable order: source-file path then start line), a `type` (`primary`|`derived`|`inferred`), `parent`, `whySource`, and (for derived) a causal `why`; reclassifies call-site-only units to `kind: 'callsite'`. Rule: for each `signature` unit for symbol S in file F, find references to S (via ts-morph) that fall on a changed line of another changed unit → that unit becomes `derived`, `kind: 'callsite'`, `parent` = S's change id, `whySource: 'causal'`, `why` = a traced sentence. Units in a `test` file with no stated reason → `type: 'inferred'`, `whySource: 'inferred'`, `why: null`. All other units → `type: 'primary'`, `why: null`, `whySource: null` (Task 9 may set `commit`). Then order: primary first (stable), each derived immediately after its parent. Verified API: `sf.getFunction/getFunctions`, `fn.findReferences()`, `ref.isDefinition()`, `ref.getNode()`, `node.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)`, `node.getSourceFile()`, `sf.getLineAndColumnAtPos(pos).line`.

- [ ] **Step 1: Write the failing test `scripts/analyzer/__tests__/causal.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';
import { gitDiff } from '../git.mjs';
import { parseDiff } from '../diff.mjs';
import { extractChangeUnits } from '../changeUnits.mjs';
import { assignCausality } from '../causal.mjs';

let repo;
afterEach(() => repo?.cleanup());

function build() {
  repo = buildFixtureRepo();
  const project = loadProject(repo.dir);
  const units = extractChangeUnits(parseDiff(gitDiff(repo.dir, repo.base, repo.head)), project, repo.dir);
  return assignCausality(units, project, repo.dir);
}

describe('assignCausality', () => {
  it('marks the signature change primary and its call sites derived with that parent', () => {
    const changes = build();
    const sig = changes.find((c) => c.symbol === 'processPayment()' && c.kind === 'signature');
    expect(sig.type).toBe('primary');

    const derived = changes.filter((c) => c.type === 'derived');
    // checkout + retry call sites are derived and point at the signature change
    expect(derived.length).toBeGreaterThanOrEqual(2);
    for (const d of derived) {
      expect(d.kind).toBe('callsite');
      expect(d.parent).toBe(sig.id);
      expect(d.whySource).toBe('causal');
      expect(typeof d.why).toBe('string');
    }
  });

  it('orders each derived change immediately after its parent', () => {
    const changes = build();
    const ids = changes.map((c) => c.id);
    const sig = changes.find((c) => c.kind === 'signature');
    const firstDerived = changes.find((c) => c.type === 'derived');
    expect(ids.indexOf(firstDerived.id)).toBeGreaterThan(ids.indexOf(sig.id));
  });

  it('marks a test-only change inferred', () => {
    const changes = build();
    const test = changes.find((c) => c.file === 'test/payment.test.ts');
    expect(test.type).toBe('inferred');
    expect(test.whySource).toBe('inferred');
    expect(test.why).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/analyzer/__tests__/causal.test.mjs`
Expected: FAIL — cannot find module `../causal.mjs`.

- [ ] **Step 3: Create `scripts/analyzer/causal.mjs`**

```js
import { Node, SyntaxKind } from 'ts-morph';
import { classifyKind } from './classify.mjs';

function sfFor(project, repo, relPath) {
  return project.getSourceFile((f) => f.getFilePath().slice(repo.length + 1) === relPath);
}

// Find the declaration matching a signature unit (function by base name).
function declFor(sf, symbol) {
  const name = symbol.replace(/\(\)$/, '');
  return sf?.getFunction(name) ?? sf?.getVariableDeclaration(name) ?? null;
}

// Referencing units: unit indices whose changed lines contain a reference to `decl`.
function referencingUnits(decl, units, project, repo, selfIdx) {
  const hits = new Set();
  if (!decl || typeof decl.findReferences !== 'function') return hits;
  for (const r of decl.findReferences()) {
    for (const ref of r.getReferences()) {
      if (ref.isDefinition()) continue;
      const node = ref.getNode();
      if (node.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)) continue;
      const sf = node.getSourceFile();
      const relPath = sf.getFilePath().slice(repo.length + 1);
      const line = sf.getLineAndColumnAtPos(node.getStart()).line;
      units.forEach((u, i) => {
        if (i === selfIdx) return;
        if (u.file === relPath && u.changedNewLines.includes(line)) hits.add(i);
      });
    }
  }
  return hits;
}

export function assignCausality(units, project, repo) {
  // stable order: file path, then first changed line
  const ordered = units
    .map((u, i) => ({ u, i }))
    .sort((a, b) =>
      a.u.file < b.u.file ? -1 : a.u.file > b.u.file ? 1 :
      (a.u.changedNewLines[0] ?? 0) - (b.u.changedNewLines[0] ?? 0),
    )
    .map((x) => x.u);

  const changes = ordered.map((u, idx) => ({
    id: `C${idx + 1}`,
    symbol: u.symbol,
    file: u.file,
    kind: u.kind,
    type: 'primary',
    parent: null,
    whySource: null,
    why: null,
    diff: u.diff,
    _changedNewLines: u.changedNewLines,
  }));

  // derive call sites from signature changes
  for (let i = 0; i < changes.length; i++) {
    if (changes[i].kind !== 'signature') continue;
    const sf = sfFor(project, repo, changes[i].file);
    const decl = declFor(sf, changes[i].symbol);
    const hits = referencingUnits(decl, ordered, project, repo, i);
    for (const j of hits) {
      // don't turn another signature/new change into a derived callsite
      if (changes[j].kind === 'signature' || changes[j].kind === 'new') continue;
      changes[j].type = 'derived';
      changes[j].kind = 'callsite';
      changes[j].parent = changes[i].id;
      changes[j].whySource = 'causal';
      changes[j].why = `Updated because ${changes[i].symbol} (${changes[i].id}) changed its signature.`;
    }
  }

  // inferred: test-file changes with no causal parent and no stated reason
  for (const c of changes) {
    if (c.type === 'primary' && classifyKind(c.file) === 'test') {
      c.type = 'inferred';
      c.whySource = 'inferred';
      c.why = null;
    }
  }

  // final ordering: roots (primary/inferred) in current order, each derived after its parent
  const byId = new Map(changes.map((c) => [c.id, c]));
  const childrenOf = new Map();
  const roots = [];
  for (const c of changes) {
    if (c.parent && byId.has(c.parent)) {
      (childrenOf.get(c.parent) ?? childrenOf.set(c.parent, []).get(c.parent)).push(c);
    } else roots.push(c);
  }
  const out = [];
  const visit = (c) => { out.push(c); for (const ch of childrenOf.get(c.id) ?? []) visit(ch); };
  roots.forEach(visit);
  return out; // each change retains _changedNewLines for Tasks 8 and 10; assemble omits it
}
```

Note: `_changedNewLines` is retained on each change for Task 8 (reachability) and Task 10 (assembly), and stripped before final schema validation in Task 10.

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- scripts/analyzer/__tests__/causal.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/analyzer/causal.mjs scripts/analyzer/__tests__/causal.test.mjs
git commit -m "feat: causal graph — derived call sites, parents, and ordering"
```

---

### Task 8: entry points + reachability (blast radius)

**Files:**
- Create: `scripts/analyzer/entryPoints.mjs`
- Create: `scripts/analyzer/reachability.mjs`
- Create: `scripts/analyzer/__tests__/reachability.test.mjs`

**Interfaces:**
- Consumes: `project`, `repo`, the file graph (`buildFileGraph`), changes (Task 7).
- Produces:
  - `entryPoints.mjs`: `findEntryPoints(project, repo, kinds, idMap): EntryPoint[]` where `EntryPoint = { label, fileId, fnName }`. Route files → parse `.post('/x', ...)`/`.get(...)` calls → `POST /x`. Job files → each exported function → `job:<fnName>`. Verified API: `sf.forEachDescendant`, `Node.isCallExpression`, `Node.isPropertyAccessExpression`, `expr.getName()`, `node.getArguments()`, `Node.isStringLiteral`, `arg.getLiteralText()`, `sf.getExportedDeclarations()`.
  - `reachability.mjs`: `computeReachability(changes, project, repo, graph, entryPoints): { perChange, perFileReach }` — for each change, `impacted` (repo-relative files that reference the change's symbol, excluding its own file) and `entryPoints` (labels of entry points that transitively reach the change's symbol, ≤ 6 hops). `perFileReach[fileId]` = the reachability chain (entry file id → … → this file id) for files that ARE entry points. Uses a memoized transitive-caller walk built on `findReferences`.

- [ ] **Step 1: Write the failing test `scripts/analyzer/__tests__/reachability.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { loadProject } from '../project.mjs';
import { gitDiff } from '../git.mjs';
import { parseDiff } from '../diff.mjs';
import { extractChangeUnits } from '../changeUnits.mjs';
import { assignCausality } from '../causal.mjs';
import { buildFileGraph } from '../fileGraph.mjs';
import { findEntryPoints } from '../entryPoints.mjs';
import { computeReachability } from '../reachability.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('entry points + reachability', () => {
  it('detects the checkout route and the retry job as entry points', () => {
    repo = buildFixtureRepo();
    const project = loadProject(repo.dir);
    const graph = buildFileGraph(project, repo.dir);
    const eps = findEntryPoints(project, repo.dir, graph.kinds, graph.idMap);
    const labels = eps.map((e) => e.label).sort();
    expect(labels).toContain('POST /checkout');
    expect(labels).toContain('job:retryCharge');
  });

  it('reaches processPayment from both entry points and lists impacted files', () => {
    repo = buildFixtureRepo();
    const project = loadProject(repo.dir);
    const graph = buildFileGraph(project, repo.dir);
    const eps = findEntryPoints(project, repo.dir, graph.kinds, graph.idMap);
    const units = extractChangeUnits(parseDiff(gitDiff(repo.dir, repo.base, repo.head)), project, repo.dir);
    const changes = assignCausality(units, project, repo.dir);
    const { perChange } = computeReachability(changes, project, repo.dir, graph, eps);

    const sig = changes.find((c) => c.kind === 'signature');
    expect(perChange[sig.id].entryPoints.sort()).toEqual(['POST /checkout', 'job:retryCharge']);
    expect(perChange[sig.id].impacted).toEqual(
      expect.arrayContaining(['src/routes/checkout.ts', 'src/jobs/retry.job.ts']),
    );
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/analyzer/__tests__/reachability.test.mjs`
Expected: FAIL — cannot find module `../entryPoints.mjs`.

- [ ] **Step 3: Create `scripts/analyzer/entryPoints.mjs`**

```js
import { Node } from 'ts-morph';
import { fileIdFor } from './ids.mjs';

const HTTP = ['post', 'get', 'put', 'delete', 'patch'];

function rel(repo, sf) { return sf.getFilePath().slice(repo.length + 1); }

export function findEntryPoints(project, repo, kinds, idMap) {
  const eps = [];
  for (const sf of project.getSourceFiles()) {
    if (sf.isInNodeModules()) continue;
    const relPath = rel(repo, sf);
    const fileId = fileIdFor(idMap, relPath);
    if (!fileId) continue;
    const kind = kinds[fileId];

    if (kind === 'route') {
      sf.forEachDescendant((node) => {
        if (!Node.isCallExpression(node)) return;
        const expr = node.getExpression();
        if (!Node.isPropertyAccessExpression(expr)) return;
        const method = expr.getName().toLowerCase();
        if (!HTTP.includes(method)) return;
        const arg0 = node.getArguments()[0];
        if (arg0 && Node.isStringLiteral(arg0)) {
          eps.push({ label: `${method.toUpperCase()} ${arg0.getLiteralText()}`, fileId, fnName: null });
        }
      });
    } else if (kind === 'job') {
      for (const [name] of sf.getExportedDeclarations()) {
        eps.push({ label: `job:${name}`, fileId, fnName: name });
      }
    } else if (kind === 'entry') {
      for (const [name] of sf.getExportedDeclarations()) {
        eps.push({ label: `cli:${name}`, fileId, fnName: name });
      }
    }
  }
  return eps;
}
```

- [ ] **Step 4: Create `scripts/analyzer/reachability.mjs`**

```js
import { Node, SyntaxKind } from 'ts-morph';

function rel(repo, sf) { return sf.getFilePath().slice(repo.length + 1); }

function declFor(sf, symbol) {
  const name = symbol.replace(/\(\)$/, '');
  return sf?.getFunction(name) ?? sf?.getVariableDeclaration(name) ?? null;
}

// Enclosing exported function name + its source file for a reference node.
function enclosingFn(node) {
  const fn = node.getFirstAncestor((a) => Node.isFunctionDeclaration(a));
  return fn && Node.isFunctionDeclaration(fn) ? fn : null;
}

// Files (repo-relative) that reference `decl`, excluding its own file.
function referencingFiles(decl, repo, ownFile) {
  const files = new Set();
  if (!decl || typeof decl.findReferences !== 'function') return files;
  for (const r of decl.findReferences()) {
    for (const ref of r.getReferences()) {
      if (ref.isDefinition()) continue;
      const node = ref.getNode();
      if (node.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)) continue;
      const f = rel(repo, node.getSourceFile());
      if (f !== ownFile) files.add(f);
    }
  }
  return files;
}

// Which entry-point labels transitively reach `decl` (≤ maxHops), via caller walk.
function reachingEntryPoints(decl, project, repo, entryPoints, maxHops = 6) {
  const epByFn = new Map(); // "file#fn" -> [labels]
  for (const ep of entryPoints) {
    if (ep.fnName) {
      const key = `${epFileRel(project, repo, ep)}#${ep.fnName}`;
      epByFn.set(key, [...(epByFn.get(key) ?? []), ep.label]);
    }
  }
  const routeHandlers = entryPoints.filter((e) => e.fnName === null); // route .post(path, handler)

  const found = new Set();
  const seen = new Set();
  let frontier = [decl];
  for (let hop = 0; hop < maxHops && frontier.length; hop++) {
    const next = [];
    for (const d of frontier) {
      if (!d || typeof d.findReferences !== 'function') continue;
      for (const r of d.findReferences()) {
        for (const ref of r.getReferences()) {
          if (ref.isDefinition()) continue;
          const node = ref.getNode();
          if (node.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)) continue;
          const fn = enclosingFn(node);
          if (!fn) continue;
          const fnName = fn.getName();
          const fileRel = rel(repo, fn.getSourceFile());
          const key = `${fileRel}#${fnName}`;
          // is this function itself an entry point (job/cli export)?
          for (const label of epByFn.get(key) ?? []) found.add(label);
          // is it a route handler passed to .post('/x', handler)?
          for (const rh of routeHandlers) {
            if (routeHandlerName(project, repo, rh) === fnName && epFileRel(project, repo, rh) === fileRel) {
              found.add(rh.label);
            }
          }
          if (!seen.has(key)) { seen.add(key); next.push(fn); }
        }
      }
    }
    frontier = next;
  }
  return [...found];
}

function epFileRel(_project, _repo, ep) { return ep._fileRel; }       // set in computeReachability
function routeHandlerName(_project, _repo, rh) { return rh._handlerName; }

export function computeReachability(changes, project, repo, graph, entryPoints) {
  // resolve fileRel + route handler name onto entry points once
  const idToPath = Object.fromEntries(Object.entries(graph.idMap).map(([p, id]) => [id, p]));
  for (const ep of entryPoints) {
    ep._fileRel = idToPath[ep.fileId];
    if (ep.fnName === null) ep._handlerName = resolveRouteHandler(project, repo, ep);
  }

  const perChange = {};
  for (const c of changes) {
    const sf = project.getSourceFile((f) => rel(repo, f) === c.file);
    const decl = declFor(sf, c.symbol);
    const impacted = [...referencingFiles(decl, repo, c.file)].sort();
    const eps = decl ? reachingEntryPoints(decl, project, repo, entryPoints).sort() : [];
    perChange[c.id] = { impacted, entryPoints: eps };
  }

  // per-file reach chains for entry-point files (simple: [entryFileId, ...calls chain to leaf])
  const perFileReach = {};
  for (const ep of entryPoints) {
    const chain = [ep.fileId, ...(graph.calls[ep.fileId] ?? [])];
    perFileReach[ep.fileId] = [...new Set(chain)];
  }
  return { perChange, perFileReach };
}

// The function name passed as the 2nd arg of a route .post('/x', handler) call.
function resolveRouteHandler(project, repo, ep) {
  const sf = project.getSourceFile((f) => rel(repo, f) === ep._fileRel);
  let name = null;
  sf?.forEachDescendant((node) => {
    if (name || !Node.isCallExpression(node)) return;
    const expr = node.getExpression();
    if (!Node.isPropertyAccessExpression(expr)) return;
    const arg0 = node.getArguments()[0];
    const arg1 = node.getArguments()[1];
    if (arg0 && Node.isStringLiteral(arg0)) {
      const label = `${expr.getName().toUpperCase()} ${arg0.getLiteralText()}`;
      if (label === ep.label && arg1 && Node.isIdentifier(arg1)) name = arg1.getText();
    }
  });
  return name;
}
```

Implementation note for the engineer: the two tiny helpers `epFileRel`/`routeHandlerName` exist only to read the `_fileRel`/`_handlerName` fields that `computeReachability` attaches to each entry point before the walk runs — keep them trivial. The reachability walk is the one place to validate first with the fixture test; if `POST /checkout` isn't found, confirm `resolveRouteHandler` returns `checkoutHandler` and that `checkoutHandler` appears as an enclosing function of a `processPayment` reference.

- [ ] **Step 5: Run to verify it passes**

Run: `npm test -- scripts/analyzer/__tests__/reachability.test.mjs`
Expected: PASS. Both entry points detected; `processPayment` reachable from both; impacted includes the two call-site files.

- [ ] **Step 6: Commit**

```bash
git add scripts/analyzer/entryPoints.mjs scripts/analyzer/reachability.mjs scripts/analyzer/__tests__/reachability.test.mjs
git commit -m "feat: entry-point detection and transitive reachability"
```

---

### Task 9: commit provenance

**Files:**
- Create: `scripts/analyzer/provenance.mjs`
- Create: `scripts/analyzer/__tests__/provenance.test.mjs`

**Interfaces:**
- Consumes: `git.mjs`, `repo`, `head`.
- Produces: `headProvenance(repo, head): { subject, body }` — the head commit's subject and body via `gitShow`. `applyCommitProvenance(changes, provenance)`: for each `primary` change with `whySource === null`, set `whySource: 'commit'` and `why` = the commit subject (quoted, trimmed). Leaves `derived` (causal) and `inferred` untouched. This is the deterministic provenance step; the LLM `why` for `pr` sources is Phase 2.

- [ ] **Step 1: Write the failing test `scripts/analyzer/__tests__/provenance.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { headProvenance, applyCommitProvenance } from '../provenance.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('provenance', () => {
  it('reads the head commit subject/body', () => {
    repo = buildFixtureRepo();
    const p = headProvenance(repo.dir, repo.head);
    expect(p.subject).toMatch(/idempotent/i);
  });

  it('applies commit provenance only to primary changes lacking a whySource', () => {
    repo = buildFixtureRepo();
    const p = headProvenance(repo.dir, repo.head);
    const changes = [
      { id: 'C1', type: 'primary', whySource: null, why: null },
      { id: 'C2', type: 'derived', whySource: 'causal', why: 'x' },
      { id: 'C3', type: 'inferred', whySource: 'inferred', why: null },
    ];
    applyCommitProvenance(changes, p);
    expect(changes[0].whySource).toBe('commit');
    expect(typeof changes[0].why).toBe('string');
    expect(changes[1].whySource).toBe('causal'); // untouched
    expect(changes[2].why).toBeNull(); // untouched
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/analyzer/__tests__/provenance.test.mjs`
Expected: FAIL — cannot find module `../provenance.mjs`.

- [ ] **Step 3: Create `scripts/analyzer/provenance.mjs`**

```js
import { gitShow } from './git.mjs';

export function headProvenance(repo, head) {
  const subject = gitShow(repo, head, '%s');
  const body = gitShow(repo, head, '%b');
  return { subject, body };
}

export function applyCommitProvenance(changes, provenance) {
  const subject = (provenance.subject ?? '').trim();
  if (!subject) return changes;
  for (const c of changes) {
    if (c.type === 'primary' && c.whySource === null) {
      c.whySource = 'commit';
      c.why = subject;
    }
  }
  return changes;
}
```

- [ ] **Step 4: Run to verify it passes**

Run: `npm test -- scripts/analyzer/__tests__/provenance.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add scripts/analyzer/provenance.mjs scripts/analyzer/__tests__/provenance.test.mjs
git commit -m "feat: deterministic commit provenance for primary changes"
```

---

### Task 10: assemble, validate, CLI + golden integration test

**Files:**
- Create: `scripts/analyzer/assemble.mjs`
- Create: `scripts/analyze.mjs`
- Create: `scripts/analyzer/__tests__/assemble.test.mjs`
- Create: `fixtures/sample-app.golden.json` (generated in Step 6)
- Modify: `package.json` (add `"analyze": "node scripts/analyze.mjs"` script)

**Interfaces:**
- Consumes: every prior module + `schema/changeset.schema.json`.
- Produces:
  - `assemble.mjs`: `assembleChangeset({ repo, base, head, fileDiffs, project, graph, changes, reach, entryPoints, prMeta }): Changeset` — builds `pr`, `graph` (nodes = changed files + one-hop neighbors; edges among them), `files` (per relevant file: name, path, kind, role=null, lines from change units, calls/calledBy from graph, changes touching it, reach), and finalized `changes[]` (adds `callSites`, `impacted`, `entryPoints`, `relates`, `focus`, `nodes`, `edges`; strips internal fields; `why`/`role` per rules). `validateChangeset(obj): void` throws on schema violation.
  - `analyze.mjs`: CLI `node scripts/analyze.mjs --repo <path> [--base <ref>] [--head <ref>] [--out <file>] [--pr <n>]`. Defaults: base = merge-base of head against the default branch; head = `HEAD`; out = `<repo>/changeset.json`. Prints the out path.

- [ ] **Step 1: Write the failing test `scripts/analyzer/__tests__/assemble.test.mjs`**

```js
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFixtureRepo } from './fixtureRepo.mjs';
import { runAnalyzer } from '../../analyze.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const GOLDEN = join(HERE, '..', '..', '..', 'fixtures', 'sample-app.golden.json');

let repo;
afterEach(() => repo?.cleanup());

function normalize(cs) {
  // ids/labels are deterministic; nothing to strip beyond ensuring stable ordering already applied.
  return cs;
}

describe('analyzer integration', () => {
  it('produces a schema-valid changeset with the expected causal structure', () => {
    repo = buildFixtureRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });

    // schema validity is enforced inside runAnalyzer; assert key invariants here
    const sig = cs.changes.find((c) => c.kind === 'signature' && c.symbol === 'processPayment()');
    expect(sig.type).toBe('primary');
    const derived = cs.changes.filter((c) => c.type === 'derived');
    expect(derived.length).toBeGreaterThanOrEqual(2);
    derived.forEach((d) => expect(d.parent).toBe(sig.id));

    expect(sig.entryPoints.sort()).toEqual(['POST /checkout', 'job:retryCharge']);
    // why/role rules
    expect(cs.changes.every((c) => (c.type === 'derived' ? c.whySource === 'causal' : true))).toBe(true);
    expect(Object.values(cs.files).every((f) => f.role === null)).toBe(true);
    const inferred = cs.changes.find((c) => c.type === 'inferred');
    expect(inferred.why).toBeNull();

    // graph contains the core files
    const nodeIds = cs.graph.nodes.map((n) => n.id);
    expect(nodeIds).toEqual(expect.arrayContaining(['payment', 'checkout', 'retryJob']));
  });

  it('matches the committed golden snapshot', () => {
    repo = buildFixtureRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
    const golden = JSON.parse(readFileSync(GOLDEN, 'utf8'));
    expect(normalize(cs)).toEqual(normalize(golden));
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npm test -- scripts/analyzer/__tests__/assemble.test.mjs`
Expected: FAIL — cannot find module `../../analyze.mjs`.

- [ ] **Step 3: Create `scripts/analyzer/assemble.mjs`**

```js
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { fileIdFor } from './ids.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMA = JSON.parse(readFileSync(join(HERE, '..', '..', 'schema', 'changeset.schema.json'), 'utf8'));

export function validateChangeset(obj) {
  const ajv = new Ajv2020({ allErrors: true });
  const validate = ajv.compile(SCHEMA);
  if (!validate(obj)) {
    throw new Error('changeset failed schema validation:\n' + JSON.stringify(validate.errors, null, 2));
  }
}

export function assembleChangeset(ctx) {
  const { repo, fileDiffs, graph, changes, reach, prMeta } = ctx;
  const { idMap, kinds, calls, calledBy } = graph;

  const changedFileIds = new Set(
    changes.map((c) => fileIdFor(idMap, c.file)).filter(Boolean),
  );
  // relevant files = changed + one-hop neighbours
  const relevant = new Set(changedFileIds);
  for (const id of changedFileIds) {
    for (const n of calls[id] ?? []) relevant.add(n);
    for (const n of calledBy[id] ?? []) relevant.add(n);
  }

  const idToPath = Object.fromEntries(Object.entries(idMap).map(([p, id]) => [id, p]));
  const nameOf = (id) => (idToPath[id] ?? '').split('/').pop() ?? id;

  // graph nodes/edges limited to relevant files
  const nodes = [...relevant].sort().map((id) => ({ id, label: nameOf(id), kind: kinds[id] ?? 'service' }));
  const edges = graph.edges.filter(([a, b]) => relevant.has(a) && relevant.has(b));

  // touched lines per file id from change units
  const linesByFile = {};
  for (const c of changes) {
    const fid = fileIdFor(idMap, c.file);
    if (!fid) continue;
    (linesByFile[fid] ??= []).push({
      range: rangeOf(c._changedNewLines),
      changeId: c.id,
      note: c.symbol,
    });
  }
  const changesByFile = {};
  for (const c of changes) {
    const fid = fileIdFor(idMap, c.file);
    if (fid) (changesByFile[fid] ??= []).push(c.id);
  }

  const files = {};
  for (const id of relevant) {
    const path = idToPath[id];
    const isEntry = ['route', 'job', 'entry'].includes(kinds[id]);
    files[id] = {
      name: nameOf(id),
      path,
      kind: kinds[id] ?? 'service',
      role: null,
      lines: linesByFile[id] ?? [],
      calls: (calls[id] ?? []).filter((x) => relevant.has(x)),
      calledBy: (calledBy[id] ?? []).filter((x) => relevant.has(x)),
      changes: changesByFile[id] ?? [],
      reach: isEntry ? (reach.perFileReach[id] ?? []).filter((x) => relevant.has(x)) : [],
    };
  }

  // finalize changes
  const changeById = new Map(changes.map((c) => [c.id, c]));
  const finalChanges = changes.map((c) => {
    const fid = fileIdFor(idMap, c.file);
    const r = reach.perChange[c.id] ?? { impacted: [], entryPoints: [] };
    // relates = parent + same-parent siblings + children + same-file changes
    const relates = new Set();
    if (c.parent) relates.add(c.parent);
    for (const o of changes) {
      if (o.id === c.id) continue;
      if (o.parent === c.id) relates.add(o.id);                 // children
      if (c.parent && o.parent === c.parent) relates.add(o.id); // siblings
      if (o.file === c.file) relates.add(o.id);                 // same-file
    }
    const involved = new Set([fid]);
    for (const f of r.impacted) { const i = fileIdFor(idMap, f); if (i && relevant.has(i)) involved.add(i); }
    if (c.parent) { const p = changeById.get(c.parent); const pi = p && fileIdFor(idMap, p.file); if (pi) involved.add(pi); }
    const nodeIds = [...involved].filter((x) => relevant.has(x));
    const changeEdges = edges.filter(([a, b]) => involved.has(a) && involved.has(b));

    return {
      id: c.id,
      symbol: c.symbol,
      file: c.file,
      kind: c.kind,
      type: c.type,
      parent: c.parent,
      whySource: c.whySource,
      why: c.why,
      diff: c.diff,
      callSites: [], // Phase 1: call-site info is represented as derived changes (see note)
      impacted: r.impacted,
      entryPoints: r.entryPoints,
      relates: [...relates].sort(),
      focus: fid,
      nodes: nodeIds,
      edges: changeEdges,
    };
  });

  const changeset = {
    pr: prMeta,
    graph: { nodes, edges },
    files,
    changes: finalChanges,
  };
  validateChangeset(changeset);
  return changeset;
}

function rangeOf(lines) {
  if (!lines || lines.length === 0) return '0-0';
  return `${lines[0]}-${lines[lines.length - 1]}`;
}
```

Note: per the contract, `callSites` is an array; Phase 1 emits `[]` for every change (the call-site information is represented as derived changes linked by `parent`/`relates`, which the UI already renders). This keeps Phase 1 fully deterministic; richer inline `callSites` can be added later without a contract change.

- [ ] **Step 4: Create `scripts/analyze.mjs`**

```js
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gitDiff, currentBranch, runGit } from './analyzer/git.mjs';
import { parseDiff } from './analyzer/diff.mjs';
import { loadProject } from './analyzer/project.mjs';
import { buildFileGraph } from './analyzer/fileGraph.mjs';
import { extractChangeUnits } from './analyzer/changeUnits.mjs';
import { assignCausality } from './analyzer/causal.mjs';
import { findEntryPoints } from './analyzer/entryPoints.mjs';
import { computeReachability } from './analyzer/reachability.mjs';
import { headProvenance, applyCommitProvenance } from './analyzer/provenance.mjs';
import { assembleChangeset } from './analyzer/assemble.mjs';

function defaultBase(repo, head) {
  for (const b of ['origin/main', 'main', 'origin/master', 'master']) {
    try { return runGit(repo, ['merge-base', b, head]).trim(); } catch { /* try next */ }
  }
  return runGit(repo, ['rev-parse', `${head}~1`]).trim();
}

export function runAnalyzer({ repo, base, head = 'HEAD', out, write = true, prNumber = 0 }) {
  const resolvedHead = runGit(repo, ['rev-parse', '--short', head]).trim();
  const resolvedBase = (base ? runGit(repo, ['rev-parse', '--short', base]) : defaultBase(repo, resolvedHead)).trim();

  const fileDiffs = parseDiff(gitDiff(repo, resolvedBase, resolvedHead));
  const project = loadProject(repo);
  const graph = buildFileGraph(project, repo);
  const units = extractChangeUnits(fileDiffs, project, repo);
  const changes = assignCausality(units, project, repo);
  const entryPoints = findEntryPoints(project, repo, graph.kinds, graph.idMap);
  const reach = computeReachability(changes, project, repo, graph, entryPoints);

  const prov = headProvenance(repo, resolvedHead);
  applyCommitProvenance(changes.filter((c) => c.type === 'primary'), prov);

  const prMeta = {
    number: prNumber,
    title: prov.subject || 'Untitled change',
    branch: currentBranch(repo),
    description: prov.body || '',
  };

  const changeset = assembleChangeset({ repo, base: resolvedBase, head: resolvedHead, fileDiffs, project, graph, changes, reach, entryPoints, prMeta });

  if (write) {
    const target = out ?? join(repo, 'changeset.json');
    writeFileSync(target, JSON.stringify(changeset, null, 2) + '\n');
    return { changeset, out: target };
  }
  return changeset;
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, '')] = argv[i + 1];
  return args;
}

// CLI entry (only when run directly, not when imported by tests)
if (import.meta.url === `file://${process.argv[1]}`) {
  const a = parseArgs(process.argv.slice(2));
  if (!a.repo) { console.error('usage: node scripts/analyze.mjs --repo <path> [--base ref] [--head ref] [--out file] [--pr n]'); process.exit(1); }
  const { out } = runAnalyzer({ repo: a.repo, base: a.base, head: a.head ?? 'HEAD', out: a.out, prNumber: Number(a.pr ?? 0), write: true });
  console.log(`wrote ${out}`);
}
```

Note: `applyCommitProvenance` mutates the primary changes in place (they are the same objects referenced by `changes`), so the mutation is reflected before assembly.

- [ ] **Step 5: Run the invariant test (golden test will still fail — no golden yet)**

Run: `npm test -- scripts/analyzer/__tests__/assemble.test.mjs -t "expected causal structure"`
Expected: the first test PASSES (schema-valid + causal invariants). If schema validation throws, fix the assembly to satisfy the contract before generating the golden.

- [ ] **Step 6: Generate and commit the golden snapshot**

Generate the golden from the analyzer itself (deterministic), stripping the temp-path so it's stable:
```bash
node -e "
import('./scripts/analyze.mjs').then(async (m) => {
  const { buildFixtureRepo } = await import('./scripts/analyzer/__tests__/fixtureRepo.mjs');
  const r = buildFixtureRepo();
  const cs = m.runAnalyzer({ repo: r.dir, base: r.base, head: r.head, write: false });
  const fs = await import('node:fs');
  fs.writeFileSync('fixtures/sample-app.golden.json', JSON.stringify(cs, null, 2) + '\n');
  r.cleanup();
  console.log('golden written');
});
"
```
Then open `fixtures/sample-app.golden.json` and sanity-check it by eye against the contract (5-ish changes, C-ids, primary/derived/inferred present, entryPoints on the signature change, `why`/`role` null where required). This manual read is the guard against baking a bug into the golden.

- [ ] **Step 7: Run the full integration test (both cases) and the whole suite**

Run: `npm test -- scripts/analyzer/__tests__/assemble.test.mjs`
Expected: BOTH tests pass (invariants + golden match).

Run: `npm test`
Expected: entire suite green (Phase 0 + all analyzer tests).

- [ ] **Step 8: Add the npm script and commit**

Add to `package.json` `scripts`:
```json
    "analyze": "node scripts/analyze.mjs",
```

```bash
git add scripts/analyzer/assemble.mjs scripts/analyze.mjs scripts/analyzer/__tests__/assemble.test.mjs fixtures/sample-app.golden.json package.json
git commit -m "feat: assemble, validate, and CLI-drive the analyzer; add golden fixture"
```

---

## Self-Review

**1. Spec coverage (design doc §4):**
- Diff acquisition + parse → Task 2. ✓
- ts-morph project load → Task 3. ✓
- Change-unit extraction + kind classification → Task 6. ✓
- Structural file graph (calls/calledBy, one pass, barrel collapse, stable ids, node kinds) → Tasks 4 + 5. ✓
- Causal graph (signature → call-site derived, parent, whySource causal, ordering) → Task 7. ✓
- Blast radius / reachability (impacted, affected tests via file kind, entry points, reach chain) → Task 8. ✓
- Commit provenance → Task 9. ✓
- Assemble + validate against schema + per-change focus/nodes/edges/relates + `why`/`role` null → Task 10. ✓
- Validate on a fixture → Tasks 1 (fixture) + 10 (golden + invariants). ✓
- Deterministic; `why`/`role` null (derived=causal, primary may be commit) → enforced across Tasks 7/9/10. ✓

Deferred (documented, consistent with design §4 "extensible"): App Model cache (`.pr-walkthrough/appmodel.json`) is NOT built in this plan — it's a performance optimization; the design lists it as an addition and it isn't needed to produce a correct changeset on the fixture. The plan should note this. Inline `callSites` population is deliberately `[]` (derived changes carry the call-site relationship); noted in Task 10. Framework coverage for entry points is express-style routes + job/cli exports (design says "scope to common patterns + generic fallback").

**2. Placeholder scan:** No TODO/TBD. `callSitesFor` returns `[]` deliberately (documented, not a stub). The `epFileRel`/`routeHandlerName` helpers are real (read attached fields) and flagged for the engineer.

**3. Type/interface consistency:** `repo` (path string), `base`/`head` (short SHAs) threaded consistently. `buildFileGraph` returns `{ idMap, kinds, calls, calledBy, edges }` — consumed with those exact names in Tasks 8 and 10. `fileIdFor(idMap, path)` signature consistent. `assignCausality` output objects carry `_changedNewLines` used by Task 10 `rangeOf`. `runAnalyzer({ repo, base, head, write, prNumber })` matches the test calls in Task 10. Entry-point objects gain `_fileRel`/`_handlerName` in `computeReachability` before use.

**4. Risk note for the implementer:** Tasks 6, 7, 8 are the ts-morph-heavy tasks. The API patterns used (findReferences + import filtering via `getFirstAncestorByKind(SyntaxKind.ImportDeclaration)`, `getDescendantAtPos`, `getExportedDeclarations`, route-call detection) were verified against ts-morph 24 during planning. If a reachability assertion fails, validate `resolveRouteHandler` first (it must return `checkoutHandler`). Each task's fixture test is the gate; the Task 10 golden is the whole-pipeline gate.
