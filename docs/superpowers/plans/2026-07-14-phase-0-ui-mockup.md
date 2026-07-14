# Phase 0 — UI Mockup & Contract Lock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the three-column PR walkthrough UI from `SPEC.md` §5 with hardcoded sample data, and lock the `changeset.json` contract as a JSON Schema + shared TS types, so every later phase builds against proven ground truth.

**Architecture:** A Vite + React app in `ui-src/` renders a walkthrough from a `Changeset` object. The object shape is defined once in `schema/types.ts` and mirrored in `schema/changeset.schema.json`; the sample data and (later) the analyzer both validate against the schema. The app is pure client-side, styled with a single injected `<style>` tag, and the mini-graph is hand-rolled SVG so the built demo is self-contained and CSP-safe.

**Tech Stack:** Node 20+ (dev machine has v25), Vite 5, React 18, TypeScript, vitest + @testing-library/react + jsdom, ajv (JSON Schema validation), lucide-react (icons).

## Global Constraints

- Node 20+, ESM only (`"type": "module"`). Exact dev version: v25.0.0.
- Named exports only — no default exports (except where a tool requires one, e.g. Vite config).
- Styling: plain CSS injected via a single `<style>` tag. **No Tailwind, no CSS framework.**
- Mini-graph and all visuals: **no external graph/chart library** — hand-rolled SVG (keeps the GitHub Pages demo self-contained and CSP-safe).
- Contract source of truth: `schema/types.ts` + `schema/changeset.schema.json`. Field shapes are authoritative per `SPEC.md` §3; they must not drift from each other.
- Color encoding by change `type`: `primary` = amber, `derived` = cyan, `inferred` = violet.
- Theme: cool blue-slate dark. Mono font for code/structure, sans for prose.
- Keyboard nav: `←`/`→` and `j`/`k` move between changes; `Esc` closes the drawer.
- Conventional commits (`feat:`/`fix:`/`refactor:`/`chore:`/`test:`).
- All paths relative to repo root `/home/haz/Projects/pr-story`.

---

### Task 1: Project scaffold & test harness

**Files:**
- Create: `package.json`
- Create: `vite.config.ts`
- Create: `vitest.config.ts`
- Create: `tsconfig.json`
- Create: `.gitignore`
- Create: `ui-src/index.html`
- Create: `ui-src/main.tsx`
- Create: `ui-src/smoke.test.tsx`

**Interfaces:**
- Consumes: nothing (first task).
- Produces: a working `npm test` (vitest, jsdom) and `npm run dev`/`npm run build` (Vite). Later tasks add `.test.tsx` files that vitest auto-discovers under `ui-src/`.

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "pr-walkthrough",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "lucide-react": "^0.454.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@testing-library/jest-dom": "^6.5.0",
    "@testing-library/react": "^16.0.1",
    "@testing-library/user-event": "^14.5.2",
    "@types/react": "^18.3.11",
    "@types/react-dom": "^18.3.1",
    "@vitejs/plugin-react": "^4.3.2",
    "ajv": "^8.17.1",
    "jsdom": "^25.0.1",
    "typescript": "^5.6.3",
    "vite": "^5.4.9",
    "vitest": "^2.1.3"
  }
}
```

- [ ] **Step 2: Create `.gitignore`**

```gitignore
node_modules/
dist/
docs/assets/
docs/index.html
.pr-walkthrough/
*.log
```

- [ ] **Step 3: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "esModuleInterop": true,
    "resolveJsonModule": true,
    "skipLibCheck": true,
    "types": ["vitest/globals", "@testing-library/jest-dom"]
  },
  "include": ["ui-src", "schema", "vite.config.ts", "vitest.config.ts"]
}
```

- [ ] **Step 4: Create `vite.config.ts`**

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Builds the demo into docs/ for GitHub Pages. base './' keeps asset paths relative
// so the same build works under a project subpath (owner.github.io/pr-walkthrough/).
export default defineConfig({
  root: 'ui-src',
  base: './',
  plugins: [react()],
  build: {
    outDir: '../docs',
    emptyOutDir: false,
  },
});
```

- [ ] **Step 5: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./ui-src/test-setup.ts'],
    include: ['ui-src/**/*.test.{ts,tsx}', 'schema/**/*.test.ts'],
  },
});
```

- [ ] **Step 6: Create `ui-src/test-setup.ts`**

```ts
import '@testing-library/jest-dom/vitest';
```

- [ ] **Step 7: Create `ui-src/index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>PR Walkthrough</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="./main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 8: Create `ui-src/main.tsx` (placeholder root — replaced in Task 4)**

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const el = document.getElementById('root');
if (el) {
  createRoot(el).render(
    <StrictMode>
      <div>PR Walkthrough</div>
    </StrictMode>,
  );
}
```

- [ ] **Step 9: Write the smoke test `ui-src/smoke.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';

function Hello() {
  return <div>hello walkthrough</div>;
}

describe('test harness', () => {
  it('renders a React component into jsdom', () => {
    render(<Hello />);
    expect(screen.getByText('hello walkthrough')).toBeInTheDocument();
  });
});
```

- [ ] **Step 10: Install and run the smoke test to verify it passes**

Run: `npm install && npm test`
Expected: vitest reports 1 passed test file, 1 passed test.

- [ ] **Step 11: Commit**

```bash
git add package.json package-lock.json .gitignore tsconfig.json vite.config.ts vitest.config.ts ui-src/
git commit -m "chore: scaffold Vite + React + vitest harness"
```

---

### Task 2: Contract lock — TS types + JSON Schema

**Files:**
- Create: `schema/types.ts`
- Create: `schema/changeset.schema.json`
- Create: `schema/schema.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: the exported types `Changeset`, `Pr`, `Graph`, `GraphNode`, `FileModel`, `TouchedLine`, `Change`, `DiffLine`, `CallSite`, `ChangeType` (`'primary'|'derived'|'inferred'`), `WhySource` (`'pr'|'commit'|'causal'|'inferred'`), `FileKind` (`'entry'|'route'|'job'|'service'|'db'|'test'|'migration'`), `ChangeKind` (`'signature'|'new'|'callsite'|'test'|'migration'|'refactor'`), `DiffTag` (`'ctx'|'add'|'del'`). Plus `changeset.schema.json` (JSON Schema draft 2020-12). Both are consumed by every later task and phase.

- [ ] **Step 1: Write the failing test `schema/schema.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import schema from './changeset.schema.json';

// A minimal-but-complete object exercising the required top-level keys.
const minimal = {
  pr: { number: 1, title: 't', branch: 'b', description: 'd' },
  graph: { nodes: [{ id: 'a', label: 'a.ts', kind: 'service' }], edges: [['a', 'a']] },
  files: {
    a: {
      name: 'a.ts', path: 'src/a.ts', kind: 'service', role: null,
      lines: [{ range: '1-2', changeId: 'C1', note: 'n' }],
      calls: [], calledBy: [], changes: ['C1'], reach: [],
    },
  },
  changes: [
    {
      id: 'C1', symbol: 'f()', file: 'src/a.ts', kind: 'refactor', type: 'primary',
      parent: null, whySource: null, why: null,
      diff: [{ t: 'ctx', text: 'x', n: 1 }],
      callSites: [], impacted: [], entryPoints: [], relates: [],
      focus: 'a', nodes: ['a'], edges: [],
    },
  ],
};

describe('changeset.schema.json', () => {
  it('accepts a minimal valid changeset', () => {
    const ajv = new Ajv2020({ allErrors: true });
    const validate = ajv.compile(schema);
    const ok = validate(minimal);
    expect(validate.errors).toBeNull();
    expect(ok).toBe(true);
  });

  it('rejects a changeset missing a required top-level key', () => {
    const ajv = new Ajv2020({ allErrors: true });
    const validate = ajv.compile(schema);
    const { pr, ...noPr } = minimal;
    expect(validate(noPr)).toBe(false);
  });

  it('rejects an invalid change.type enum value', () => {
    const ajv = new Ajv2020({ allErrors: true });
    const validate = ajv.compile(schema);
    const bad = structuredClone(minimal);
    bad.changes[0].type = 'bogus';
    expect(validate(bad)).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- schema/schema.test.ts`
Expected: FAIL — cannot find module `./changeset.schema.json`.

- [ ] **Step 3: Create `schema/changeset.schema.json`**

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://pr-walkthrough/changeset.schema.json",
  "title": "Changeset",
  "type": "object",
  "required": ["pr", "graph", "files", "changes"],
  "additionalProperties": false,
  "$defs": {
    "diffTag": { "enum": ["ctx", "add", "del"] },
    "changeType": { "enum": ["primary", "derived", "inferred"] },
    "whySource": { "enum": ["pr", "commit", "causal", "inferred"] },
    "fileKind": { "enum": ["entry", "route", "job", "service", "db", "test", "migration"] },
    "changeKind": { "enum": ["signature", "new", "callsite", "test", "migration", "refactor"] },
    "edge": {
      "type": "array", "items": { "type": "string" }, "minItems": 2, "maxItems": 2
    },
    "diffLine": {
      "type": "object",
      "required": ["t", "text"],
      "additionalProperties": false,
      "properties": {
        "t": { "$ref": "#/$defs/diffTag" },
        "text": { "type": "string" },
        "n": { "type": ["integer", "null"] }
      }
    },
    "callSite": {
      "type": "object",
      "required": ["where", "file", "snippet"],
      "additionalProperties": false,
      "properties": {
        "where": { "type": "string" },
        "file": { "type": "string" },
        "snippet": { "type": "array", "items": { "$ref": "#/$defs/diffLine" } }
      }
    },
    "touchedLine": {
      "type": "object",
      "required": ["range", "changeId", "note"],
      "additionalProperties": false,
      "properties": {
        "range": { "type": "string" },
        "changeId": { "type": "string" },
        "note": { "type": "string" }
      }
    },
    "graphNode": {
      "type": "object",
      "required": ["id", "label", "kind"],
      "additionalProperties": false,
      "properties": {
        "id": { "type": "string" },
        "label": { "type": "string" },
        "kind": { "$ref": "#/$defs/fileKind" }
      }
    },
    "fileModel": {
      "type": "object",
      "required": ["name", "path", "kind", "role", "lines", "calls", "calledBy", "changes", "reach"],
      "additionalProperties": false,
      "properties": {
        "name": { "type": "string" },
        "path": { "type": "string" },
        "kind": { "$ref": "#/$defs/fileKind" },
        "role": { "type": ["string", "null"] },
        "lines": { "type": "array", "items": { "$ref": "#/$defs/touchedLine" } },
        "calls": { "type": "array", "items": { "type": "string" } },
        "calledBy": { "type": "array", "items": { "type": "string" } },
        "changes": { "type": "array", "items": { "type": "string" } },
        "reach": { "type": "array", "items": { "type": "string" } }
      }
    },
    "change": {
      "type": "object",
      "required": ["id", "symbol", "file", "kind", "type", "parent", "whySource", "why", "diff", "callSites", "impacted", "entryPoints", "relates", "focus", "nodes", "edges"],
      "additionalProperties": false,
      "properties": {
        "id": { "type": "string" },
        "symbol": { "type": "string" },
        "file": { "type": "string" },
        "kind": { "$ref": "#/$defs/changeKind" },
        "type": { "$ref": "#/$defs/changeType" },
        "parent": { "type": ["string", "null"] },
        "whySource": { "oneOf": [{ "$ref": "#/$defs/whySource" }, { "type": "null" }] },
        "why": { "type": ["string", "null"] },
        "diff": { "type": "array", "items": { "$ref": "#/$defs/diffLine" } },
        "callSites": { "type": "array", "items": { "$ref": "#/$defs/callSite" } },
        "impacted": { "type": "array", "items": { "type": "string" } },
        "entryPoints": { "type": "array", "items": { "type": "string" } },
        "relates": { "type": "array", "items": { "type": "string" } },
        "focus": { "type": "string" },
        "nodes": { "type": "array", "items": { "type": "string" } },
        "edges": { "type": "array", "items": { "$ref": "#/$defs/edge" } }
      }
    }
  },
  "properties": {
    "pr": {
      "type": "object",
      "required": ["number", "title", "branch", "description"],
      "additionalProperties": false,
      "properties": {
        "number": { "type": "integer" },
        "title": { "type": "string" },
        "branch": { "type": "string" },
        "description": { "type": "string" }
      }
    },
    "graph": {
      "type": "object",
      "required": ["nodes", "edges"],
      "additionalProperties": false,
      "properties": {
        "nodes": { "type": "array", "items": { "$ref": "#/$defs/graphNode" } },
        "edges": { "type": "array", "items": { "$ref": "#/$defs/edge" } }
      }
    },
    "files": {
      "type": "object",
      "additionalProperties": { "$ref": "#/$defs/fileModel" }
    },
    "changes": { "type": "array", "items": { "$ref": "#/$defs/change" } }
  }
}
```

- [ ] **Step 4: Create `schema/types.ts` (mirror of the schema)**

```ts
export type DiffTag = 'ctx' | 'add' | 'del';
export type ChangeType = 'primary' | 'derived' | 'inferred';
export type WhySource = 'pr' | 'commit' | 'causal' | 'inferred';
export type FileKind = 'entry' | 'route' | 'job' | 'service' | 'db' | 'test' | 'migration';
export type ChangeKind = 'signature' | 'new' | 'callsite' | 'test' | 'migration' | 'refactor';
export type Edge = [string, string];

export interface DiffLine {
  t: DiffTag;
  text: string;
  n?: number | null;
}

export interface CallSite {
  where: string;
  file: string;
  snippet: DiffLine[];
}

export interface TouchedLine {
  range: string;
  changeId: string;
  note: string;
}

export interface GraphNode {
  id: string;
  label: string;
  kind: FileKind;
}

export interface Graph {
  nodes: GraphNode[];
  edges: Edge[];
}

export interface FileModel {
  name: string;
  path: string;
  kind: FileKind;
  role: string | null;
  lines: TouchedLine[];
  calls: string[];
  calledBy: string[];
  changes: string[];
  reach: string[];
}

export interface Change {
  id: string;
  symbol: string;
  file: string;
  kind: ChangeKind;
  type: ChangeType;
  parent: string | null;
  whySource: WhySource | null;
  why: string | null;
  diff: DiffLine[];
  callSites: CallSite[];
  impacted: string[];
  entryPoints: string[];
  relates: string[];
  focus: string;
  nodes: string[];
  edges: Edge[];
}

export interface Pr {
  number: number;
  title: string;
  branch: string;
  description: string;
}

export interface Changeset {
  pr: Pr;
  graph: Graph;
  files: Record<string, FileModel>;
  changes: Change[];
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm test -- schema/schema.test.ts`
Expected: PASS — 3 tests pass.

- [ ] **Step 6: Commit**

```bash
git add schema/
git commit -m "feat: lock changeset contract as JSON Schema + TS types"
```

---

### Task 3: Sample changeset data (fixture ground truth)

**Files:**
- Create: `ui-src/sample/changeset.sample.ts`
- Create: `ui-src/sample/changeset.sample.test.ts`

**Interfaces:**
- Consumes: `Changeset` type from `schema/types.ts`; `changeset.schema.json`.
- Produces: `export const sampleChangeset: Changeset` — the payment/checkout example, containing at least one change of each `type` (primary/derived/inferred), each `whySource`, entry-point reachability, and a populated file drawer. Consumed by the UI (Tasks 4–10) and reused as the Phase 1 golden seed.

- [ ] **Step 1: Write the failing test `ui-src/sample/changeset.sample.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import schema from '../../schema/changeset.schema.json';
import { sampleChangeset } from './changeset.sample';

describe('sampleChangeset', () => {
  it('validates against the changeset schema', () => {
    const ajv = new Ajv2020({ allErrors: true });
    const validate = ajv.compile(schema);
    const ok = validate(sampleChangeset);
    expect(validate.errors).toBeNull();
    expect(ok).toBe(true);
  });

  it('exercises every change type', () => {
    const types = new Set(sampleChangeset.changes.map((c) => c.type));
    expect(types).toEqual(new Set(['primary', 'derived', 'inferred']));
  });

  it('has at least one change reachable from an entry point', () => {
    expect(sampleChangeset.changes.some((c) => c.entryPoints.length > 0)).toBe(true);
  });

  it('every derived change references an existing parent change', () => {
    const ids = new Set(sampleChangeset.changes.map((c) => c.id));
    for (const c of sampleChangeset.changes) {
      if (c.type === 'derived') {
        expect(c.parent).not.toBeNull();
        expect(ids.has(c.parent as string)).toBe(true);
      }
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- ui-src/sample/changeset.sample.test.ts`
Expected: FAIL — cannot find module `./changeset.sample`.

- [ ] **Step 3: Create `ui-src/sample/changeset.sample.ts`**

```ts
import type { Changeset } from '../../schema/types';

// Payment/checkout example from SPEC §3, expanded to exercise the full contract:
// C1 primary signature change → C3/C4 derived call sites (causal); C2 primary new guard;
// C5 inferred test change with no stated reason.
export const sampleChangeset: Changeset = {
  pr: {
    number: 482,
    title: 'Make checkout charges idempotent on retry',
    branch: 'fix/idempotent-charge',
    description:
      'Retried checkout requests re-ran the charge, double-billing customers. ' +
      'processPayment now takes an idempotencyKey and dedups on it.',
  },
  graph: {
    nodes: [
      { id: 'checkout', label: 'checkout.ts', kind: 'route' },
      { id: 'payment', label: 'payment.ts', kind: 'service' },
      { id: 'db', label: 'payments.repo.ts', kind: 'db' },
      { id: 'retryJob', label: 'retry.job.ts', kind: 'job' },
      { id: 'tests', label: 'payment.test.ts', kind: 'test' },
    ],
    edges: [
      ['checkout', 'payment'],
      ['retryJob', 'payment'],
      ['payment', 'db'],
      ['tests', 'payment'],
    ],
  },
  files: {
    payment: {
      name: 'payment.ts',
      path: 'src/services/payment.ts',
      kind: 'service',
      role: null,
      lines: [
        { range: '9-15', changeId: 'C1', note: 'key param + dedup guard' },
        { range: '22-24', changeId: 'C2', note: 'early return on duplicate' },
      ],
      calls: ['db'],
      calledBy: ['checkout', 'retryJob', 'tests'],
      changes: ['C1', 'C2'],
      reach: [],
    },
    checkout: {
      name: 'checkout.ts',
      path: 'src/routes/checkout.ts',
      kind: 'route',
      role: null,
      lines: [{ range: '31-31', changeId: 'C3', note: 'pass idempotencyKey' }],
      calls: ['payment'],
      calledBy: [],
      changes: ['C3'],
      reach: ['checkout', 'payment', 'db'],
    },
    retryJob: {
      name: 'retry.job.ts',
      path: 'src/jobs/retry.job.ts',
      kind: 'job',
      role: null,
      lines: [{ range: '18-18', changeId: 'C4', note: 'pass idempotencyKey' }],
      calls: ['payment'],
      calledBy: [],
      changes: ['C4'],
      reach: ['retryJob', 'payment', 'db'],
    },
    db: {
      name: 'payments.repo.ts',
      path: 'src/db/payments.repo.ts',
      kind: 'db',
      role: null,
      lines: [],
      calls: [],
      calledBy: ['payment'],
      changes: [],
      reach: [],
    },
    tests: {
      name: 'payment.test.ts',
      path: 'test/payment.test.ts',
      kind: 'test',
      role: null,
      lines: [{ range: '40-52', changeId: 'C5', note: 'dedup test case' }],
      calls: ['payment'],
      calledBy: [],
      changes: ['C5'],
      reach: [],
    },
  },
  changes: [
    {
      id: 'C1',
      symbol: 'processPayment()',
      file: 'src/services/payment.ts',
      kind: 'signature',
      type: 'primary',
      parent: null,
      whySource: 'pr',
      why: 'Retried checkout requests re-ran the charge, double-billing customers. Added an idempotencyKey parameter so repeated calls dedup to one charge.',
      diff: [
        { t: 'ctx', text: 'export async function processPayment(', n: 9 },
        { t: 'del', text: '  order: Order,', n: 10 },
        { t: 'add', text: '  order: Order,', n: 10 },
        { t: 'add', text: '  idempotencyKey: string,', n: 11 },
        { t: 'ctx', text: '): Promise<Charge> {', n: 12 },
      ],
      callSites: [
        {
          where: 'checkoutHandler',
          file: 'src/routes/checkout.ts:31',
          snippet: [
            { t: 'del', text: '  await processPayment(order);' },
            { t: 'add', text: '  await processPayment(order, req.headers["idempotency-key"]);' },
          ],
        },
        {
          where: 'retryCharge',
          file: 'src/jobs/retry.job.ts:18',
          snippet: [
            { t: 'del', text: '  await processPayment(order);' },
            { t: 'add', text: '  await processPayment(order, job.idempotencyKey);' },
          ],
        },
      ],
      impacted: ['src/routes/checkout.ts', 'src/jobs/retry.job.ts'],
      entryPoints: ['POST /checkout'],
      relates: ['C2', 'C3', 'C4'],
      focus: 'payment',
      nodes: ['payment', 'checkout', 'retryJob', 'db'],
      edges: [
        ['checkout', 'payment'],
        ['retryJob', 'payment'],
        ['payment', 'db'],
      ],
    },
    {
      id: 'C2',
      symbol: 'processPayment() dedup guard',
      file: 'src/services/payment.ts',
      kind: 'new',
      type: 'primary',
      parent: null,
      whySource: 'commit',
      why: 'Return the existing charge when the idempotencyKey was already seen.',
      diff: [
        { t: 'add', text: '  const existing = await repo.findByKey(idempotencyKey);', n: 22 },
        { t: 'add', text: '  if (existing) return existing;', n: 23 },
      ],
      callSites: [],
      impacted: ['src/db/payments.repo.ts'],
      entryPoints: ['POST /checkout'],
      relates: ['C1'],
      focus: 'payment',
      nodes: ['payment', 'db'],
      edges: [['payment', 'db']],
    },
    {
      id: 'C3',
      symbol: 'checkoutHandler',
      file: 'src/routes/checkout.ts',
      kind: 'callsite',
      type: 'derived',
      parent: 'C1',
      whySource: 'causal',
      why: 'Updated to pass idempotencyKey because processPayment (C1) changed its signature.',
      diff: [
        { t: 'del', text: '  await processPayment(order);', n: 31 },
        { t: 'add', text: '  await processPayment(order, req.headers["idempotency-key"]);', n: 31 },
      ],
      callSites: [],
      impacted: [],
      entryPoints: ['POST /checkout'],
      relates: ['C1', 'C4'],
      focus: 'checkout',
      nodes: ['checkout', 'payment'],
      edges: [['checkout', 'payment']],
    },
    {
      id: 'C4',
      symbol: 'retryCharge',
      file: 'src/jobs/retry.job.ts',
      kind: 'callsite',
      type: 'derived',
      parent: 'C1',
      whySource: 'causal',
      why: 'Updated to pass idempotencyKey because processPayment (C1) changed its signature.',
      diff: [
        { t: 'del', text: '  await processPayment(order);', n: 18 },
        { t: 'add', text: '  await processPayment(order, job.idempotencyKey);', n: 18 },
      ],
      callSites: [],
      impacted: [],
      entryPoints: ['job:retryCharge'],
      relates: ['C1', 'C3'],
      focus: 'retryJob',
      nodes: ['retryJob', 'payment'],
      edges: [['retryJob', 'payment']],
    },
    {
      id: 'C5',
      symbol: 'dedups repeated charges',
      file: 'test/payment.test.ts',
      kind: 'test',
      type: 'inferred',
      parent: null,
      whySource: 'inferred',
      why: 'Likely added to cover the new dedup behaviour. No stated reason — verify.',
      diff: [
        { t: 'add', text: "it('dedups repeated charges', async () => {", n: 40 },
        { t: 'add', text: '  const k = "abc";', n: 41 },
        { t: 'add', text: '  await processPayment(order, k);', n: 42 },
        { t: 'add', text: '  await processPayment(order, k);', n: 43 },
        { t: 'add', text: '  expect(repo.charges).toHaveLength(1);', n: 44 },
        { t: 'add', text: '});', n: 45 },
      ],
      callSites: [],
      impacted: [],
      entryPoints: [],
      relates: ['C1', 'C2'],
      focus: 'tests',
      nodes: ['tests', 'payment'],
      edges: [['tests', 'payment']],
    },
  ],
};
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm test -- ui-src/sample/changeset.sample.test.ts`
Expected: PASS — 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add ui-src/sample/
git commit -m "feat: add sample changeset exercising the full contract"
```

---

### Task 4: App shell — layout, selection state, keyboard nav

**Files:**
- Create: `ui-src/theme.ts`
- Create: `ui-src/App.tsx`
- Create: `ui-src/App.test.tsx`
- Modify: `ui-src/main.tsx`

**Interfaces:**
- Consumes: `sampleChangeset`; `Changeset`, `Change` types.
- Produces: `export function App({ changeset }: { changeset: Changeset })`. Owns state `currentChangeId`, `drawerFileId`, `viewMode`. Renders four regions with test ids `spine`, `code`, `explanation`, and (conditionally) `drawer`. Later tasks (5–9) render the real content inside these regions; this task renders placeholders keyed by the current change so the wiring is testable. Exposes selection via `data-current-change` on the root. Also exports `orderedChanges(changeset): Change[]` (primary-first, each derived immediately after its parent).

- [ ] **Step 1: Write the failing test `ui-src/App.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import { App, orderedChanges } from './App';
import { sampleChangeset } from './sample/changeset.sample';

describe('orderedChanges', () => {
  it('places each derived change immediately after its parent', () => {
    const ids = orderedChanges(sampleChangeset).map((c) => c.id);
    expect(ids.indexOf('C3')).toBeGreaterThan(ids.indexOf('C1'));
    expect(ids.indexOf('C4')).toBeGreaterThan(ids.indexOf('C1'));
  });
  it('lists primary changes before unrelated inferred changes', () => {
    const ids = orderedChanges(sampleChangeset).map((c) => c.id);
    expect(ids.indexOf('C1')).toBeLessThan(ids.indexOf('C5'));
  });
});

describe('App shell', () => {
  it('renders the four regions and starts on the first change', () => {
    render(<App changeset={sampleChangeset} />);
    expect(screen.getByTestId('spine')).toBeInTheDocument();
    expect(screen.getByTestId('code')).toBeInTheDocument();
    expect(screen.getByTestId('explanation')).toBeInTheDocument();
    expect(screen.getByTestId('app-root')).toHaveAttribute('data-current-change', 'C1');
  });

  it('advances to the next change on ArrowRight and j', async () => {
    render(<App changeset={sampleChangeset} />);
    const user = userEvent.setup();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByTestId('app-root')).toHaveAttribute('data-current-change', 'C3');
    await user.keyboard('j');
    const id = screen.getByTestId('app-root').getAttribute('data-current-change');
    expect(id).not.toBe('C3');
  });

  it('goes to the previous change on ArrowLeft and does not run off the start', async () => {
    render(<App changeset={sampleChangeset} />);
    const user = userEvent.setup();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByTestId('app-root')).toHaveAttribute('data-current-change', 'C1');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- ui-src/App.test.tsx`
Expected: FAIL — cannot find module `./App`.

- [ ] **Step 3: Create `ui-src/theme.ts`**

```ts
// Cool blue-slate dark theme + change-type color encoding. Injected once via <style>.
export const typeColor = {
  primary: '#f5b642', // amber
  derived: '#3ec8d8', // cyan
  inferred: '#a879f0', // violet
} as const;

export const css = `
:root {
  --bg: #0d1420; --bg-2: #141d2e; --bg-3: #1b2740;
  --fg: #e6edf7; --fg-dim: #94a3bc; --line: #24324a;
  --amber: ${typeColor.primary}; --cyan: ${typeColor.derived}; --violet: ${typeColor.inferred};
  --mono: ui-monospace, "SF Mono", Menlo, monospace;
  --sans: ui-sans-serif, system-ui, sans-serif;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font-family: var(--sans); }
.app { display: grid; grid-template-columns: 300px 1fr 360px; height: 100vh; }
.col { overflow-y: auto; border-right: 1px solid var(--line); }
.col:last-child { border-right: 0; }
.mono { font-family: var(--mono); font-size: 12.5px; }
.badge { display: inline-block; padding: 1px 7px; border-radius: 999px; font-size: 11px; }
.pill { border: 1px solid var(--line); border-radius: 6px; padding: 2px 8px; cursor: pointer;
  background: var(--bg-3); color: var(--fg); font-size: 12px; }
`;
```

- [ ] **Step 4: Create `ui-src/App.tsx`**

```tsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Change, Changeset } from '../schema/types';
import { css } from './theme';

export function orderedChanges(changeset: Changeset): Change[] {
  const byId = new Map(changeset.changes.map((c) => [c.id, c]));
  const childrenOf = new Map<string, Change[]>();
  const roots: Change[] = [];
  for (const c of changeset.changes) {
    if (c.parent && byId.has(c.parent)) {
      const arr = childrenOf.get(c.parent) ?? [];
      arr.push(c);
      childrenOf.set(c.parent, arr);
    } else {
      roots.push(c);
    }
  }
  const out: Change[] = [];
  for (const root of roots) {
    out.push(root);
    for (const child of childrenOf.get(root.id) ?? []) out.push(child);
  }
  return out;
}

export function App({ changeset }: { changeset: Changeset }) {
  const ordered = useMemo(() => orderedChanges(changeset), [changeset]);
  const [currentChangeId, setCurrentChangeId] = useState(ordered[0]?.id ?? '');
  const [drawerFileId, setDrawerFileId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'unified' | 'split'>('unified');

  const move = useCallback(
    (delta: number) => {
      setCurrentChangeId((id) => {
        const i = ordered.findIndex((c) => c.id === id);
        const next = Math.min(ordered.length - 1, Math.max(0, i + delta));
        return ordered[next]?.id ?? id;
      });
    },
    [ordered],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'ArrowRight' || e.key === 'j') move(1);
      else if (e.key === 'ArrowLeft' || e.key === 'k') move(-1);
      else if (e.key === 'Escape') setDrawerFileId(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  const current = ordered.find((c) => c.id === currentChangeId) ?? ordered[0];

  return (
    <div className="app" data-testid="app-root" data-current-change={currentChangeId}>
      <style>{css}</style>
      <div className="col" data-testid="spine">
        {/* CausalSpine mounts here in Task 5 */}
        <div className="mono">{current?.id} {current?.symbol}</div>
      </div>
      <div className="col" data-testid="code">
        {/* CodeView mounts here in Task 6; viewMode={viewMode} */}
        <button className="pill" onClick={() => setViewMode((m) => (m === 'unified' ? 'split' : 'unified'))}>
          {viewMode}
        </button>
      </div>
      <div className="col" data-testid="explanation">
        {/* Explanation mounts here in Task 7 */}
      </div>
      {drawerFileId && (
        <div data-testid="drawer">{/* FileDrawer mounts here in Task 9 */}</div>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Modify `ui-src/main.tsx` to mount the App**

```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { sampleChangeset } from './sample/changeset.sample';

const el = document.getElementById('root');
if (el) {
  createRoot(el).render(
    <StrictMode>
      <App changeset={sampleChangeset} />
    </StrictMode>,
  );
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `npm test -- ui-src/App.test.tsx`
Expected: PASS — all App shell + orderedChanges tests pass.

- [ ] **Step 7: Commit**

```bash
git add ui-src/theme.ts ui-src/App.tsx ui-src/App.test.tsx ui-src/main.tsx
git commit -m "feat: app shell with ordered changes and keyboard navigation"
```

---

### Task 5: CausalSpine (left column)

**Files:**
- Create: `ui-src/components/CausalSpine.tsx`
- Create: `ui-src/components/CausalSpine.test.tsx`
- Modify: `ui-src/App.tsx` (mount CausalSpine in the `spine` region)

**Interfaces:**
- Consumes: `orderedChanges` output; `currentChangeId`; a `onSelect(id: string)` callback; `typeColor`.
- Produces: `export function CausalSpine({ changes, currentId, onSelect })` where `changes: Change[]` is already ordered. Renders one row per change (test id `spine-row-<id>`), derived rows indented (`data-derived="true"`), a left color bar per `type`, and marks the current row `aria-current="true"`. Clicking a row calls `onSelect(id)`.

- [ ] **Step 1: Write the failing test `ui-src/components/CausalSpine.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { CausalSpine } from './CausalSpine';
import { orderedChanges } from '../App';
import { sampleChangeset } from '../sample/changeset.sample';

const changes = orderedChanges(sampleChangeset);

describe('CausalSpine', () => {
  it('renders a row per change and marks the current one', () => {
    render(<CausalSpine changes={changes} currentId="C1" onSelect={() => {}} />);
    expect(screen.getByTestId('spine-row-C1')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('spine-row-C5')).toHaveAttribute('aria-current', 'false');
  });

  it('indents derived changes', () => {
    render(<CausalSpine changes={changes} currentId="C1" onSelect={() => {}} />);
    expect(screen.getByTestId('spine-row-C3')).toHaveAttribute('data-derived', 'true');
    expect(screen.getByTestId('spine-row-C1')).toHaveAttribute('data-derived', 'false');
  });

  it('calls onSelect with the change id when a row is clicked', async () => {
    const onSelect = vi.fn();
    render(<CausalSpine changes={changes} currentId="C1" onSelect={onSelect} />);
    await userEvent.click(screen.getByTestId('spine-row-C4'));
    expect(onSelect).toHaveBeenCalledWith('C4');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- ui-src/components/CausalSpine.test.tsx`
Expected: FAIL — cannot find module `./CausalSpine`.

- [ ] **Step 3: Create `ui-src/components/CausalSpine.tsx`**

```tsx
import type { Change } from '../../schema/types';
import { typeColor } from '../theme';

export function CausalSpine({
  changes,
  currentId,
  onSelect,
}: {
  changes: Change[];
  currentId: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div role="list">
      {changes.map((c) => {
        const derived = c.type === 'derived';
        const isCurrent = c.id === currentId;
        return (
          <div
            key={c.id}
            role="listitem"
            data-testid={`spine-row-${c.id}`}
            data-derived={derived ? 'true' : 'false'}
            aria-current={isCurrent ? 'true' : 'false'}
            onClick={() => onSelect(c.id)}
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'baseline',
              padding: '8px 12px',
              paddingLeft: derived ? 32 : 12,
              cursor: 'pointer',
              borderLeft: `3px solid ${typeColor[c.type]}`,
              background: isCurrent ? 'var(--bg-3)' : 'transparent',
            }}
          >
            <span className="mono" style={{ color: 'var(--fg-dim)' }}>{c.id}</span>
            <span style={{ fontSize: 13 }}>{c.symbol}</span>
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 4: Mount it in `ui-src/App.tsx` — replace the `spine` region placeholder**

Replace the `spine` `<div>` body:

```tsx
      <div className="col" data-testid="spine">
        <CausalSpine changes={ordered} currentId={currentChangeId} onSelect={setCurrentChangeId} />
      </div>
```

And add the import at the top of `App.tsx`:

```tsx
import { CausalSpine } from './components/CausalSpine';
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- ui-src/components/CausalSpine.test.tsx ui-src/App.test.tsx`
Expected: PASS — CausalSpine and App tests both pass.

- [ ] **Step 6: Commit**

```bash
git add ui-src/components/CausalSpine.tsx ui-src/components/CausalSpine.test.tsx ui-src/App.tsx
git commit -m "feat: causal spine with type color-coding and derived indentation"
```

---

### Task 6: CodeView (center column) — diff, unified/split, where-used

**Files:**
- Create: `ui-src/components/CodeView.tsx`
- Create: `ui-src/components/CodeView.test.tsx`
- Modify: `ui-src/App.tsx` (mount CodeView in the `code` region)

**Interfaces:**
- Consumes: the current `Change`; `viewMode` and a `onToggleView()` callback; a `onOpenFile(path: string)` callback (call-site paths open the drawer in Task 9 — for now it is passed through).
- Produces: `export function CodeView({ change, viewMode, onToggleView, onOpenFile })`. Renders diff lines with line numbers and `data-t` = `ctx|add|del`; a toggle button (`toggle-view`) showing the current mode; a "Where it's used" section listing `callSites` — each collapsed by default and expandable (test id `callsite-<i>`), rendering the snippet when open. In `split` mode renders two panes with test ids `pane-before` and `pane-after`.

- [ ] **Step 1: Write the failing test `ui-src/components/CodeView.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { CodeView } from './CodeView';
import { sampleChangeset } from '../sample/changeset.sample';

const c1 = sampleChangeset.changes.find((c) => c.id === 'C1')!;

describe('CodeView', () => {
  it('renders diff lines tagged by type', () => {
    render(<CodeView change={c1} viewMode="unified" onToggleView={() => {}} onOpenFile={() => {}} />);
    const added = screen.getAllByTestId('diff-line').filter((el) => el.getAttribute('data-t') === 'add');
    expect(added.length).toBeGreaterThan(0);
  });

  it('shows split panes in split mode', () => {
    render(<CodeView change={c1} viewMode="split" onToggleView={() => {}} onOpenFile={() => {}} />);
    expect(screen.getByTestId('pane-before')).toBeInTheDocument();
    expect(screen.getByTestId('pane-after')).toBeInTheDocument();
  });

  it('calls onToggleView when the toggle is clicked', async () => {
    const onToggleView = vi.fn();
    render(<CodeView change={c1} viewMode="unified" onToggleView={onToggleView} onOpenFile={() => {}} />);
    await userEvent.click(screen.getByTestId('toggle-view'));
    expect(onToggleView).toHaveBeenCalled();
  });

  it('expands a call site to reveal its snippet', async () => {
    render(<CodeView change={c1} viewMode="unified" onToggleView={() => {}} onOpenFile={() => {}} />);
    expect(screen.queryByText(/idempotency-key/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('callsite-0'));
    expect(screen.getByText(/idempotency-key/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- ui-src/components/CodeView.test.tsx`
Expected: FAIL — cannot find module `./CodeView`.

- [ ] **Step 3: Create `ui-src/components/CodeView.tsx`**

```tsx
import { useState } from 'react';
import type { Change, DiffLine } from '../../schema/types';

const bg = { ctx: 'transparent', add: 'rgba(62,200,120,0.12)', del: 'rgba(240,90,90,0.12)' };
const mark = { ctx: ' ', add: '+', del: '-' };

function Line({ line }: { line: DiffLine }) {
  return (
    <div className="mono" data-testid="diff-line" data-t={line.t}
      style={{ display: 'flex', gap: 12, background: bg[line.t], whiteSpace: 'pre' }}>
      <span style={{ width: 32, textAlign: 'right', color: 'var(--fg-dim)' }}>{line.n ?? ''}</span>
      <span>{mark[line.t]} {line.text}</span>
    </div>
  );
}

export function CodeView({
  change,
  viewMode,
  onToggleView,
  onOpenFile,
}: {
  change: Change;
  viewMode: 'unified' | 'split';
  onToggleView: () => void;
  onOpenFile: (path: string) => void;
}) {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  return (
    <div style={{ padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <span className="mono" style={{ color: 'var(--fg-dim)' }}>{change.file}</span>
        <button className="pill" data-testid="toggle-view" onClick={onToggleView}>
          {viewMode === 'unified' ? 'Unified' : 'Split'}
        </button>
      </div>

      {viewMode === 'unified' ? (
        <div>{change.diff.map((l, i) => <Line key={i} line={l} />)}</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          <div data-testid="pane-before">
            {change.diff.filter((l) => l.t !== 'add').map((l, i) => <Line key={i} line={l} />)}
          </div>
          <div data-testid="pane-after">
            {change.diff.filter((l) => l.t !== 'del').map((l, i) => <Line key={i} line={l} />)}
          </div>
        </div>
      )}

      {change.callSites.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ color: 'var(--fg-dim)', fontSize: 12, marginBottom: 6 }}>Where it's used</div>
          {change.callSites.map((cs, i) => (
            <div key={i} style={{ marginBottom: 6 }}>
              <div
                data-testid={`callsite-${i}`}
                className="mono"
                onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}
                style={{ cursor: 'pointer', color: 'var(--cyan)' }}
              >
                {open[i] ? '▾' : '▸'} {cs.where} — <span onClick={(e) => { e.stopPropagation(); onOpenFile(cs.file); }}>{cs.file}</span>
              </div>
              {open[i] && <div>{cs.snippet.map((l, j) => <Line key={j} line={l} />)}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Mount it in `ui-src/App.tsx` — replace the `code` region placeholder**

Replace the `code` `<div>` body:

```tsx
      <div className="col" data-testid="code">
        <CodeView
          change={current}
          viewMode={viewMode}
          onToggleView={() => setViewMode((m) => (m === 'unified' ? 'split' : 'unified'))}
          onOpenFile={(path) => setDrawerFileId(fileIdByPath(changeset, path))}
        />
      </div>
```

Add the import and a helper at the top of `App.tsx`:

```tsx
import { CodeView } from './components/CodeView';
```

And add this helper function above `App` (used again in later tasks):

```tsx
export function fileIdByPath(changeset: Changeset, path: string): string | null {
  const bare = path.split(':')[0];
  const entry = Object.entries(changeset.files).find(([, f]) => f.path === bare);
  return entry ? entry[0] : null;
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- ui-src/components/CodeView.test.tsx ui-src/App.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ui-src/components/CodeView.tsx ui-src/components/CodeView.test.tsx ui-src/App.tsx
git commit -m "feat: code view with unified/split toggle and where-it's-used"
```

---

### Task 7: Explanation (right column) — why, source badge, impact, relates

**Files:**
- Create: `ui-src/components/Explanation.tsx`
- Create: `ui-src/components/Explanation.test.tsx`
- Modify: `ui-src/App.tsx` (mount Explanation in the `explanation` region; MiniGraph slot filled in Task 8)

**Interfaces:**
- Consumes: the current `Change`; a `onSelectChange(id)` callback (for `relates` chips); a `graphSlot?: React.ReactNode` (MiniGraph injected here in Task 8).
- Produces: `export function Explanation({ change, onSelectChange, graphSlot })`. Renders the `why` text; a `whySource` badge (test id `why-source`) whose `data-source` is the source value and which uses the violet color when `whySource === 'inferred'`; an impact list of `impacted` files and `entryPoints`; and clickable `relates` chips (test id `relate-<id>`) that call `onSelectChange`.

- [ ] **Step 1: Write the failing test `ui-src/components/Explanation.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { Explanation } from './Explanation';
import { sampleChangeset } from '../sample/changeset.sample';

const c1 = sampleChangeset.changes.find((c) => c.id === 'C1')!;
const c5 = sampleChangeset.changes.find((c) => c.id === 'C5')!;

describe('Explanation', () => {
  it('shows the why text and its source badge', () => {
    render(<Explanation change={c1} onSelectChange={() => {}} />);
    expect(screen.getByTestId('why-source')).toHaveAttribute('data-source', 'pr');
    expect(screen.getByText(/double-billing/)).toBeInTheDocument();
  });

  it('flags inferred whys in violet', () => {
    render(<Explanation change={c5} onSelectChange={() => {}} />);
    const badge = screen.getByTestId('why-source');
    expect(badge).toHaveAttribute('data-source', 'inferred');
    expect(badge).toHaveStyle({ color: '#a879f0' });
  });

  it('lists entry points and impacted files', () => {
    render(<Explanation change={c1} onSelectChange={() => {}} />);
    expect(screen.getByText('POST /checkout')).toBeInTheDocument();
    expect(screen.getByText('src/routes/checkout.ts')).toBeInTheDocument();
  });

  it('calls onSelectChange when a relates chip is clicked', async () => {
    const onSelectChange = vi.fn();
    render(<Explanation change={c1} onSelectChange={onSelectChange} />);
    await userEvent.click(screen.getByTestId('relate-C3'));
    expect(onSelectChange).toHaveBeenCalledWith('C3');
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- ui-src/components/Explanation.test.tsx`
Expected: FAIL — cannot find module `./Explanation`.

- [ ] **Step 3: Create `ui-src/components/Explanation.tsx`**

```tsx
import type { ReactNode } from 'react';
import type { Change } from '../../schema/types';
import { typeColor } from '../theme';

const sourceLabel = { pr: 'from PR', commit: 'from commit', causal: 'traced', inferred: 'inferred — verify' };

export function Explanation({
  change,
  onSelectChange,
  graphSlot,
}: {
  change: Change;
  onSelectChange: (id: string) => void;
  graphSlot?: ReactNode;
}) {
  const source = change.whySource;
  const inferred = source === 'inferred';
  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ fontWeight: 600 }}>Why</span>
        {source && (
          <span
            className="badge"
            data-testid="why-source"
            data-source={source}
            style={{
              color: inferred ? typeColor.inferred : 'var(--fg-dim)',
              border: `1px solid ${inferred ? typeColor.inferred : 'var(--line)'}`,
            }}
          >
            {sourceLabel[source]}
          </span>
        )}
      </div>
      <p style={{ color: 'var(--fg)', fontSize: 13, lineHeight: 1.5 }}>{change.why ?? '—'}</p>

      {graphSlot && <div style={{ margin: '16px 0' }}>{graphSlot}</div>}

      <div style={{ marginTop: 12 }}>
        <div style={{ color: 'var(--fg-dim)', fontSize: 12 }}>Reachable from</div>
        {change.entryPoints.length ? change.entryPoints.map((e) => (
          <div key={e} className="mono">{e}</div>
        )) : <div style={{ color: 'var(--fg-dim)' }}>—</div>}
      </div>

      <div style={{ marginTop: 12 }}>
        <div style={{ color: 'var(--fg-dim)', fontSize: 12 }}>Impacts</div>
        {change.impacted.length ? change.impacted.map((f) => (
          <div key={f} className="mono">{f}</div>
        )) : <div style={{ color: 'var(--fg-dim)' }}>—</div>}
      </div>

      {change.relates.length > 0 && (
        <div style={{ marginTop: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {change.relates.map((id) => (
            <button key={id} className="pill" data-testid={`relate-${id}`} onClick={() => onSelectChange(id)}>
              {id}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Mount it in `ui-src/App.tsx` — replace the `explanation` region placeholder**

Replace the `explanation` `<div>` body:

```tsx
      <div className="col" data-testid="explanation">
        <Explanation change={current} onSelectChange={setCurrentChangeId} />
      </div>
```

Add the import at the top of `App.tsx`:

```tsx
import { Explanation } from './components/Explanation';
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- ui-src/components/Explanation.test.tsx ui-src/App.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ui-src/components/Explanation.tsx ui-src/components/Explanation.test.tsx ui-src/App.tsx
git commit -m "feat: explanation panel with why-source badge, impact, and relates chips"
```

---

### Task 8: MiniGraph (hand-rolled SVG)

**Files:**
- Create: `ui-src/components/miniGraphLayout.ts`
- Create: `ui-src/components/miniGraphLayout.test.ts`
- Create: `ui-src/components/MiniGraph.tsx`
- Create: `ui-src/components/MiniGraph.test.tsx`
- Modify: `ui-src/App.tsx` (pass `<MiniGraph>` as the Explanation `graphSlot`)

**Interfaces:**
- Consumes: `changeset.graph`; the current change's `focus`, `nodes`, `edges`; a `onSelectFile(id)` callback.
- Produces:
  - `export function layoutGraph(graph, focus, width, height): { positions: Record<string, {x,y}>; }` — BFS levels outward from `focus`, spread across columns by level and rows within a level. Pure, deterministic, unit-tested without a DOM.
  - `export function MiniGraph({ graph, focus, highlightNodes, highlightEdges, onSelectFile })` — renders an `<svg>` with a `<circle>` per node (test id `node-<id>`) and a `<line>` per edge; highlighted nodes/edges get full opacity, others dim; the focus node is marked `data-focus="true"`; clicking a node calls `onSelectFile(id)`.

- [ ] **Step 1: Write the failing layout test `ui-src/components/miniGraphLayout.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { layoutGraph } from './miniGraphLayout';
import { sampleChangeset } from '../sample/changeset.sample';

describe('layoutGraph', () => {
  it('positions every node within the viewport', () => {
    const { positions } = layoutGraph(sampleChangeset.graph, 'payment', 320, 200);
    for (const node of sampleChangeset.graph.nodes) {
      const p = positions[node.id];
      expect(p).toBeDefined();
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(320);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(200);
    }
  });

  it('is deterministic for the same input', () => {
    const a = layoutGraph(sampleChangeset.graph, 'payment', 320, 200);
    const b = layoutGraph(sampleChangeset.graph, 'payment', 320, 200);
    expect(a.positions).toEqual(b.positions);
  });

  it('places the focus node at level 0 (leftmost column)', () => {
    const { positions } = layoutGraph(sampleChangeset.graph, 'payment', 320, 200);
    const focusX = positions['payment'].x;
    for (const id of Object.keys(positions)) {
      expect(positions[id].x).toBeGreaterThanOrEqual(focusX);
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- ui-src/components/miniGraphLayout.test.ts`
Expected: FAIL — cannot find module `./miniGraphLayout`.

- [ ] **Step 3: Create `ui-src/components/miniGraphLayout.ts`**

```ts
import type { Graph } from '../../schema/types';

// BFS outward from focus (undirected) → level per node; x by level, y spread within level.
export function layoutGraph(graph: Graph, focus: string, width: number, height: number) {
  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const [a, b] of graph.edges) {
    adj.get(a)?.push(b);
    adj.get(b)?.push(a);
  }

  const level = new Map<string, number>();
  const queue: string[] = [];
  if (adj.has(focus)) {
    level.set(focus, 0);
    queue.push(focus);
  }
  while (queue.length) {
    const cur = queue.shift() as string;
    for (const nb of adj.get(cur) ?? []) {
      if (!level.has(nb)) {
        level.set(nb, (level.get(cur) as number) + 1);
        queue.push(nb);
      }
    }
  }
  // Disconnected nodes go one level past the deepest connected node.
  let maxLevel = 0;
  for (const v of level.values()) maxLevel = Math.max(maxLevel, v);
  for (const n of graph.nodes) {
    if (!level.has(n.id)) level.set(n.id, maxLevel + 1);
  }
  for (const v of level.values()) maxLevel = Math.max(maxLevel, v);

  const byLevel = new Map<number, string[]>();
  for (const n of graph.nodes) {
    const l = level.get(n.id) as number;
    const arr = byLevel.get(l) ?? [];
    arr.push(n.id);
    byLevel.set(l, arr);
  }

  const pad = 24;
  const positions: Record<string, { x: number; y: number }> = {};
  const cols = Math.max(1, maxLevel);
  for (const [l, ids] of byLevel) {
    const x = pad + (cols === 0 ? 0 : (l / cols) * (width - 2 * pad));
    ids.forEach((id, i) => {
      const rows = ids.length;
      const y = rows === 1 ? height / 2 : pad + (i / (rows - 1)) * (height - 2 * pad);
      positions[id] = { x, y };
    });
  }
  return { positions };
}
```

- [ ] **Step 4: Run the layout test to verify it passes**

Run: `npm test -- ui-src/components/miniGraphLayout.test.ts`
Expected: PASS — 3 tests pass.

- [ ] **Step 5: Write the failing component test `ui-src/components/MiniGraph.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { MiniGraph } from './MiniGraph';
import { sampleChangeset } from '../sample/changeset.sample';

const c1 = sampleChangeset.changes.find((c) => c.id === 'C1')!;

describe('MiniGraph', () => {
  it('renders a node for every graph node and marks the focus', () => {
    render(
      <MiniGraph graph={sampleChangeset.graph} focus={c1.focus}
        highlightNodes={c1.nodes} highlightEdges={c1.edges} onSelectFile={() => {}} />,
    );
    for (const n of sampleChangeset.graph.nodes) {
      expect(screen.getByTestId(`node-${n.id}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId('node-payment')).toHaveAttribute('data-focus', 'true');
  });

  it('dims nodes that are not highlighted for the current change', () => {
    render(
      <MiniGraph graph={sampleChangeset.graph} focus={c1.focus}
        highlightNodes={c1.nodes} highlightEdges={c1.edges} onSelectFile={() => {}} />,
    );
    // 'tests' is not in C1.nodes → dimmed.
    expect(screen.getByTestId('node-tests')).toHaveAttribute('data-dim', 'true');
    expect(screen.getByTestId('node-payment')).toHaveAttribute('data-dim', 'false');
  });

  it('calls onSelectFile when a node is clicked', async () => {
    const onSelectFile = vi.fn();
    render(
      <MiniGraph graph={sampleChangeset.graph} focus={c1.focus}
        highlightNodes={c1.nodes} highlightEdges={c1.edges} onSelectFile={onSelectFile} />,
    );
    await userEvent.click(screen.getByTestId('node-db'));
    expect(onSelectFile).toHaveBeenCalledWith('db');
  });
});
```

- [ ] **Step 6: Run the component test to verify it fails**

Run: `npm test -- ui-src/components/MiniGraph.test.tsx`
Expected: FAIL — cannot find module `./MiniGraph`.

- [ ] **Step 7: Create `ui-src/components/MiniGraph.tsx`**

```tsx
import type { Edge, Graph } from '../../schema/types';
import { layoutGraph } from './miniGraphLayout';

const W = 320;
const H = 200;

function edgeKey(e: Edge) {
  return `${e[0]}->${e[1]}`;
}

export function MiniGraph({
  graph,
  focus,
  highlightNodes,
  highlightEdges,
  onSelectFile,
}: {
  graph: Graph;
  focus: string;
  highlightNodes: string[];
  highlightEdges: Edge[];
  onSelectFile: (id: string) => void;
}) {
  const { positions } = layoutGraph(graph, focus, W, H);
  const hotNodes = new Set(highlightNodes);
  const hotEdges = new Set(highlightEdges.map(edgeKey));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="change blast radius">
      {graph.edges.map((e) => {
        const a = positions[e[0]];
        const b = positions[e[1]];
        if (!a || !b) return null;
        const hot = hotEdges.has(edgeKey(e));
        return (
          <line key={edgeKey(e)} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
            stroke={hot ? 'var(--cyan)' : 'var(--line)'} strokeWidth={hot ? 2 : 1}
            opacity={hot ? 1 : 0.4} />
        );
      })}
      {graph.nodes.map((n) => {
        const p = positions[n.id];
        if (!p) return null;
        const isFocus = n.id === focus;
        const dim = !hotNodes.has(n.id);
        return (
          <g key={n.id} data-testid={`node-${n.id}`} data-focus={isFocus ? 'true' : 'false'}
            data-dim={dim ? 'true' : 'false'} transform={`translate(${p.x},${p.y})`}
            style={{ cursor: 'pointer', opacity: dim ? 0.35 : 1 }}
            onClick={() => onSelectFile(n.id)}>
            <circle r={isFocus ? 8 : 6} fill={isFocus ? 'var(--amber)' : 'var(--bg-3)'}
              stroke="var(--fg-dim)" />
            <text x={10} y={4} fontSize={9} fill="var(--fg-dim)">{n.label}</text>
          </g>
        );
      })}
    </svg>
  );
}
```

- [ ] **Step 8: Run the component test to verify it passes**

Run: `npm test -- ui-src/components/MiniGraph.test.tsx`
Expected: PASS — 3 tests pass.

- [ ] **Step 9: Wire MiniGraph into Explanation via `graphSlot` in `ui-src/App.tsx`**

Replace the `explanation` region body to pass the graph slot:

```tsx
      <div className="col" data-testid="explanation">
        <Explanation
          change={current}
          onSelectChange={setCurrentChangeId}
          graphSlot={
            <MiniGraph
              graph={changeset.graph}
              focus={current.focus}
              highlightNodes={current.nodes}
              highlightEdges={current.edges}
              onSelectFile={setDrawerFileId}
            />
          }
        />
      </div>
```

Add the import at the top of `App.tsx`:

```tsx
import { MiniGraph } from './components/MiniGraph';
```

- [ ] **Step 10: Run the tests to verify they pass**

Run: `npm test -- ui-src/components/MiniGraph.test.tsx ui-src/components/miniGraphLayout.test.ts ui-src/App.test.tsx`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add ui-src/components/miniGraphLayout.ts ui-src/components/miniGraphLayout.test.ts ui-src/components/MiniGraph.tsx ui-src/components/MiniGraph.test.tsx ui-src/App.tsx
git commit -m "feat: hand-rolled SVG mini-graph with focus and blast-radius highlight"
```

---

### Task 9: FileDrawer

**Files:**
- Create: `ui-src/components/FileDrawer.tsx`
- Create: `ui-src/components/FileDrawer.test.tsx`
- Modify: `ui-src/App.tsx` (render FileDrawer when `drawerFileId` is set)

**Interfaces:**
- Consumes: the `Changeset`; the open `fileId`; a `onSelectFile(id)` callback (correlations navigate file→file); a `onClose()` callback; a `onSelectChange(id)` callback (changed-in items jump to a change).
- Produces: `export function FileDrawer({ changeset, fileId, onSelectFile, onSelectChange, onClose })`. Renders the file `role` (or "role: (not yet generated)" when `null`), the touched `lines` with notes, and three correlation groups — calls / calledBy / changes — each item a clickable button (test ids `calls-<id>`, `calledBy-<id>`, `change-<id>`). A close button (test id `drawer-close`) calls `onClose`.

- [ ] **Step 1: Write the failing test `ui-src/components/FileDrawer.test.tsx`**

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { FileDrawer } from './FileDrawer';
import { sampleChangeset } from '../sample/changeset.sample';

describe('FileDrawer', () => {
  it('shows a placeholder when role is null and lists touched lines', () => {
    render(<FileDrawer changeset={sampleChangeset} fileId="payment"
      onSelectFile={() => {}} onSelectChange={() => {}} onClose={() => {}} />);
    expect(screen.getByText(/not yet generated/i)).toBeInTheDocument();
    expect(screen.getByText(/dedup guard/)).toBeInTheDocument();
  });

  it('navigates to a correlated file when a calledBy item is clicked', async () => {
    const onSelectFile = vi.fn();
    render(<FileDrawer changeset={sampleChangeset} fileId="payment"
      onSelectFile={onSelectFile} onSelectChange={() => {}} onClose={() => {}} />);
    await userEvent.click(screen.getByTestId('calledBy-checkout'));
    expect(onSelectFile).toHaveBeenCalledWith('checkout');
  });

  it('jumps to a change when a changed-in item is clicked', async () => {
    const onSelectChange = vi.fn();
    render(<FileDrawer changeset={sampleChangeset} fileId="payment"
      onSelectFile={() => {}} onSelectChange={onSelectChange} onClose={() => {}} />);
    await userEvent.click(screen.getByTestId('change-C1'));
    expect(onSelectChange).toHaveBeenCalledWith('C1');
  });

  it('calls onClose when the close button is clicked', async () => {
    const onClose = vi.fn();
    render(<FileDrawer changeset={sampleChangeset} fileId="payment"
      onSelectFile={() => {}} onSelectChange={() => {}} onClose={onClose} />);
    await userEvent.click(screen.getByTestId('drawer-close'));
    expect(onClose).toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- ui-src/components/FileDrawer.test.tsx`
Expected: FAIL — cannot find module `./FileDrawer`.

- [ ] **Step 3: Create `ui-src/components/FileDrawer.tsx`**

```tsx
import type { Changeset } from '../../schema/types';

function Group({
  title, ids, prefix, labelFor, onClick,
}: {
  title: string; ids: string[]; prefix: string;
  labelFor: (id: string) => string; onClick: (id: string) => void;
}) {
  if (!ids.length) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ color: 'var(--fg-dim)', fontSize: 12 }}>{title}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
        {ids.map((id) => (
          <button key={id} className="pill" data-testid={`${prefix}-${id}`} onClick={() => onClick(id)}>
            {labelFor(id)}
          </button>
        ))}
      </div>
    </div>
  );
}

export function FileDrawer({
  changeset,
  fileId,
  onSelectFile,
  onSelectChange,
  onClose,
}: {
  changeset: Changeset;
  fileId: string;
  onSelectFile: (id: string) => void;
  onSelectChange: (id: string) => void;
  onClose: () => void;
}) {
  const file = changeset.files[fileId];
  if (!file) return null;
  const fileLabel = (id: string) => changeset.files[id]?.name ?? id;

  return (
    <div
      data-testid="drawer"
      style={{
        position: 'fixed', top: 0, right: 0, width: 380, height: '100vh',
        background: 'var(--bg-2)', borderLeft: '1px solid var(--line)', padding: 16, overflowY: 'auto',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="mono">{file.path}</span>
        <button className="pill" data-testid="drawer-close" onClick={onClose}>Esc ✕</button>
      </div>

      <p style={{ fontSize: 13, color: 'var(--fg-dim)', marginTop: 8 }}>
        {file.role ?? 'role: (not yet generated)'}
      </p>

      <div style={{ marginTop: 12 }}>
        <div style={{ color: 'var(--fg-dim)', fontSize: 12 }}>Lines this PR touches</div>
        {file.lines.map((l) => (
          <div key={l.changeId} className="mono">{l.range} — {l.note}</div>
        ))}
      </div>

      <Group title="Calls" ids={file.calls} prefix="calls" labelFor={fileLabel} onClick={onSelectFile} />
      <Group title="Called by" ids={file.calledBy} prefix="calledBy" labelFor={fileLabel} onClick={onSelectFile} />
      <Group title="Changed in" ids={file.changes} prefix="change" labelFor={(id) => id} onClick={onSelectChange} />
    </div>
  );
}
```

- [ ] **Step 4: Render it in `ui-src/App.tsx` — replace the `drawer` placeholder block**

Replace the conditional drawer block:

```tsx
      {drawerFileId && (
        <FileDrawer
          changeset={changeset}
          fileId={drawerFileId}
          onSelectFile={setDrawerFileId}
          onSelectChange={(id) => { setCurrentChangeId(id); setDrawerFileId(null); }}
          onClose={() => setDrawerFileId(null)}
        />
      )}
```

Add the import at the top of `App.tsx`:

```tsx
import { FileDrawer } from './components/FileDrawer';
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test -- ui-src/components/FileDrawer.test.tsx ui-src/App.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add ui-src/components/FileDrawer.tsx ui-src/components/FileDrawer.test.tsx ui-src/App.tsx
git commit -m "feat: file inspector drawer with clickable correlations"
```

---

### Task 10: Build to docs/ for the GitHub Pages demo

**Files:**
- Create: `docs/.nojekyll`
- Create: `scripts/verify-demo-build.mjs`
- Modify: `package.json` (add a `build:demo` script)

**Interfaces:**
- Consumes: the full Vite build (all prior tasks).
- Produces: a static demo in `docs/` (with sample data baked in, since the app imports `sampleChangeset` directly in Phase 0) and a verification script asserting the build produced the expected entrypoint. This is the GitHub Pages front door.

- [ ] **Step 1: Create `docs/.nojekyll` (empty file so Pages serves `_`-prefixed assets)**

```
```

- [ ] **Step 2: Add the `build:demo` script to `package.json` scripts block**

```json
    "build:demo": "vite build && node scripts/verify-demo-build.mjs",
```

- [ ] **Step 3: Write the verification script `scripts/verify-demo-build.mjs`**

```js
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

const indexPath = resolve('docs/index.html');
if (!existsSync(indexPath)) {
  console.error('FAIL: docs/index.html was not produced by the build');
  process.exit(1);
}
const html = readFileSync(indexPath, 'utf8');
if (!html.includes('<div id="root">')) {
  console.error('FAIL: docs/index.html is missing the React root element');
  process.exit(1);
}
if (!html.match(/src="\.\/assets\/.*\.js"/)) {
  console.error('FAIL: docs/index.html does not reference a bundled JS asset with a relative path');
  process.exit(1);
}
console.log('OK: demo build present at docs/index.html');
```

- [ ] **Step 4: Run the demo build and verify**

Run: `npm run build:demo`
Expected: Vite reports a successful build, then `OK: demo build present at docs/index.html`.

- [ ] **Step 5: Run the full test suite to confirm nothing regressed**

Run: `npm test`
Expected: all test files pass.

- [ ] **Step 6: Commit**

```bash
git add docs/.nojekyll scripts/verify-demo-build.mjs package.json
git commit -m "feat: build the walkthrough demo into docs/ for GitHub Pages"
```

---

## Self-Review

**1. Spec coverage (Phase 0 slice of the design doc §3 + §1):**
- Contract lock (schema + types) → Task 2. ✓
- Sample data exercising every field → Task 3. ✓
- App shell + keyboard nav (`←`/`→`, `j`/`k`, `Esc`) → Task 4 (Esc handler present; exercised via drawer in Task 9). ✓
- CausalSpine (order, indent, color) → Task 5. ✓
- CodeView (diff, line numbers, unified/split, where-used) → Task 6. ✓
- Explanation (why, source badge with violet inferred, impact, relates) → Task 7. ✓
- MiniGraph (hand-rolled SVG, re-center on focus, highlight) → Task 8. ✓
- FileDrawer (role, touched lines, correlations, Esc close) → Task 9. ✓
- Build to `docs/` (`.nojekyll`, relative base) → Task 10. ✓
- Theme (blue-slate dark, mono/sans, type colors) → Task 4 `theme.ts`. ✓

Not in this plan (correctly deferred to later phase plans): analyzer, serve.mjs live data fetch, MCP/skill, posting, fixture-repo golden comparison. The Phase 0 sample doubles as the golden seed but the analyzer comparison test belongs to Phase 1.

**2. Placeholder scan:** No `TODO`/`TBD`/"handle edge cases". Comments like "mounts here in Task N" are followed by real wiring in that later task; the placeholder regions in Task 4 render concrete content, not stubs.

**3. Type consistency:** `Changeset`, `Change`, `DiffLine`, `Edge`, `Graph` used consistently across tasks and match `schema/types.ts` (Task 2). `orderedChanges` and `fileIdByPath` are defined in `App.tsx` and imported by tests. `layoutGraph` signature `(graph, focus, width, height)` matches its consumer `MiniGraph`. Callback names (`onSelect`, `onSelectChange`, `onSelectFile`, `onOpenFile`, `onToggleView`, `onClose`) are consistent between each component and its mount site in `App.tsx`.

**Note on `main.tsx`:** created in Task 1 (placeholder), rewritten in Task 4 to mount `App`. Intentional and sequenced.
