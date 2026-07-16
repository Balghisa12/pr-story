# Analysis & Codebase Side-Effects Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a deterministic `findings[]` layer (contract deltas, un-updated callers, side-effects, coverage gaps) plus an evidence-grounded, blast-radius-directed LLM behavioural-regression tier to the analyzer/narration pipeline.

**Architecture:** A new pure module `scripts/analyzer/findings.mjs` runs inside `assembleChangeset` and emits `changeset.findings`. Each detector is an independently-testable pure function. A second ts-morph `Project` loaded on the base revision enables before/after contract diffing. The narration brief lists the deterministic findings + regression probes; `merge-narration.mjs` attaches LLM explanations (locked to one field) and admits LLM regression findings only when they cite code the model was actually shown. `apiImpact.breaking` becomes analyzer-derived.

**Tech Stack:** Node 20+ ESM (`.mjs`), ts-morph (TS compiler API), Ajv 2020 (JSON Schema), Vitest, TypeScript (UI-side `schema/types.ts`).

## Global Constraints

- Language: TypeScript-first; analyzer scripts are ESM `.mjs`. Named exports only.
- ts-morph is the only AST/type source — never tree-sitter or regex-as-parser (regex allowed only for cheap substring heuristics explicitly flagged as such).
- Every `Finding` MUST carry ≥1 `evidence` entry (`{file, line, snippet}`); a finding without evidence is never emitted. Enforced in the JSON Schema (`minItems: 1`).
- Repo-relative paths everywhere (matches `reach.perChange[id].impacted` and `change.file`). ts-morph paths are absolute → slice `repo.length + 1`.
- Findings are analyzer-owned. The LLM may write only a Tier-A finding's `explanation`; it may never add, drop, re-severity, or re-confidence a deterministic finding. Tier-B (`behavioural-regression`) findings are admitted only if grounded (see Task 10).
- `findings` is **optional** in the schema (not in `required`) so existing hand-written changeset literals in tests stay valid; the analyzer always emits it (possibly empty).
- Conventional commits (`feat:`, `test:`, `refactor:`, `docs:`). Commit after each task.
- Existing 92 tests must stay green; additions are new files + additive optional fields.

---

## File Structure

**Create:**
- `scripts/analyzer/baseProject.mjs` — loads a ts-morph `Project` from base-revision file contents.
- `scripts/analyzer/contract.mjs` — contract fingerprint + diff (pure).
- `scripts/analyzer/findings.mjs` — the four detectors + `detectFindings(ctx)` orchestrator.
- `scripts/analyzer/__tests__/baseProject.test.mjs`
- `scripts/analyzer/__tests__/contract.test.mjs`
- `scripts/analyzer/__tests__/findings.test.mjs`
- `scripts/analyzer/__tests__/findingsRepo.mjs` — builds the findings fixture git repo.
- `fixtures/findings-app/{base,head}/…` — fixture TS trees exercising each detector.

**Modify:**
- `schema/types.ts` — add `Finding`/`Evidence`/`FindingDetail`/`Confidence`/`FindingSource`/`FindingKind`; add `findings?` to `Changeset`.
- `schema/changeset.schema.json` — add `finding`/`evidence`/`findingDetail` `$defs` + optional top-level `findings`.
- `scripts/analyzer/assemble.mjs` — call `detectFindings`, set `changeset.findings`, derive `change.apiImpact.breaking`.
- `scripts/narration-brief.mjs` — add `findingExplanations` + `regressions` sections; export `regressionProbes(changeset)`.
- `scripts/merge-narration.mjs` — attach Tier-A explanations, preserve analyzer `apiImpact.breaking`, admit grounded Tier-B regressions, re-validate.
- `fixtures/sample-app.golden.json` — regenerated (gains `findings` + `apiImpact` on the signature change).
- `ui-src/sample/changeset.sample.ts` — add representative findings for the demo.

---

## Task 1: Findings contract (types + schema)

**Files:**
- Modify: `schema/types.ts`
- Modify: `schema/changeset.schema.json`
- Test: `scripts/analyzer/__tests__/contract.test.mjs` (schema-only test here; contract logic added in Task 3 — this file is created now for the schema assertion, Task 3 appends to it)

**Interfaces:**
- Produces: TS types `Finding`, `Evidence`, `FindingDetail`, `Confidence`, `FindingSource`, `FindingKind`; `Changeset.findings?: Finding[]`. Schema `$defs.finding`, `$defs.evidence`, `$defs.findingDetail`, and optional top-level `findings`.

- [ ] **Step 1: Add the TS types to `schema/types.ts`** (append before `Changeset`, then extend `Changeset`)

```ts
export type FindingKind =
  | 'contract-delta'
  | 'unupdated-caller'
  | 'side-effect'
  | 'coverage-gap'
  | 'behavioural-regression';
export type FindingSource = 'deterministic' | 'inferred';
export type Confidence = 'high' | 'medium' | 'low';

export interface Evidence {
  file: string;
  line: number;
  snippet: DiffLine[];
}

export type FindingDetail =
  | { kind: 'contract-delta'; was: string; now: string; breaking: boolean }
  | { kind: 'unupdated-caller'; expected: string; actual: string }
  | { kind: 'side-effect'; category: 'module-state' | 'env' | 'io' | 'throw'; direction: 'added' | 'removed' | 'modified' }
  | { kind: 'coverage-gap'; state: 'never-tested' | 'test-removed' }
  | { kind: 'behavioural-regression' };

export interface Finding {
  id: string;
  kind: FindingKind;
  source: FindingSource;
  changeId: string;
  node: string;
  severity: RiskSeverity;
  confidence: Confidence;
  title: string;
  evidence: Evidence[];
  detail: FindingDetail;
  explanation?: string | null;
}
```

Then add to the `Changeset` interface:

```ts
export interface Changeset {
  pr: Pr;
  graph: Graph;
  files: Record<string, FileModel>;
  changes: Change[];
  findings?: Finding[];
}
```

- [ ] **Step 2: Add schema `$defs` to `schema/changeset.schema.json`** (inside `$defs`, after `change`)

```json
"evidence": {
  "type": "object",
  "required": ["file", "line", "snippet"],
  "additionalProperties": false,
  "properties": {
    "file": { "type": "string" },
    "line": { "type": "integer" },
    "snippet": { "type": "array", "items": { "$ref": "#/$defs/diffLine" } }
  }
},
"findingDetail": {
  "oneOf": [
    { "type": "object", "required": ["kind", "was", "now", "breaking"], "additionalProperties": false,
      "properties": { "kind": { "const": "contract-delta" }, "was": { "type": "string" }, "now": { "type": "string" }, "breaking": { "type": "boolean" } } },
    { "type": "object", "required": ["kind", "expected", "actual"], "additionalProperties": false,
      "properties": { "kind": { "const": "unupdated-caller" }, "expected": { "type": "string" }, "actual": { "type": "string" } } },
    { "type": "object", "required": ["kind", "category", "direction"], "additionalProperties": false,
      "properties": { "kind": { "const": "side-effect" }, "category": { "enum": ["module-state", "env", "io", "throw"] }, "direction": { "enum": ["added", "removed", "modified"] } } },
    { "type": "object", "required": ["kind", "state"], "additionalProperties": false,
      "properties": { "kind": { "const": "coverage-gap" }, "state": { "enum": ["never-tested", "test-removed"] } } },
    { "type": "object", "required": ["kind"], "additionalProperties": false,
      "properties": { "kind": { "const": "behavioural-regression" } } }
  ]
},
"finding": {
  "type": "object",
  "required": ["id", "kind", "source", "changeId", "node", "severity", "confidence", "title", "evidence", "detail"],
  "additionalProperties": false,
  "properties": {
    "id": { "type": "string" },
    "kind": { "enum": ["contract-delta", "unupdated-caller", "side-effect", "coverage-gap", "behavioural-regression"] },
    "source": { "enum": ["deterministic", "inferred"] },
    "changeId": { "type": "string" },
    "node": { "type": "string" },
    "severity": { "enum": ["high", "medium", "low"] },
    "confidence": { "enum": ["high", "medium", "low"] },
    "title": { "type": "string" },
    "evidence": { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/evidence" } },
    "detail": { "$ref": "#/$defs/findingDetail" },
    "explanation": { "type": ["string", "null"] }
  }
}
```

- [ ] **Step 3: Add optional top-level `findings`** to `schema/changeset.schema.json` `properties` (after `changes`)

```json
"changes": { "type": "array", "items": { "$ref": "#/$defs/change" } },
"findings": { "type": "array", "items": { "$ref": "#/$defs/finding" } }
```

(Do NOT add `findings` to the top-level `required` array.)

- [ ] **Step 4: Write the schema test** in `scripts/analyzer/__tests__/contract.test.mjs`

```js
import { describe, it, expect } from 'vitest';
import { validateChangeset } from '../assemble.mjs';

const minimal = {
  pr: { number: 0, title: 't', branch: 'main', description: '' },
  graph: { nodes: [{ id: 'a', label: 'a.ts', kind: 'service' }], edges: [] },
  files: { a: { name: 'a.ts', path: 'src/a.ts', kind: 'service', role: null, lines: [], calls: [], calledBy: [], changes: [], reach: [] } },
  changes: [],
};

describe('findings schema', () => {
  it('accepts a changeset with a valid finding', () => {
    const cs = { ...minimal, findings: [{
      id: 'F1', kind: 'contract-delta', source: 'deterministic', changeId: 'C1', node: 'a',
      severity: 'high', confidence: 'high', title: 'Signature changed',
      evidence: [{ file: 'src/a.ts', line: 3, snippet: [] }],
      detail: { kind: 'contract-delta', was: 'f(a)', now: 'f(a,b)', breaking: true },
    }] };
    expect(() => validateChangeset(cs)).not.toThrow();
  });

  it('rejects a finding with no evidence', () => {
    const cs = { ...minimal, findings: [{
      id: 'F1', kind: 'side-effect', source: 'deterministic', changeId: 'C1', node: 'a',
      severity: 'low', confidence: 'medium', title: 'x', evidence: [],
      detail: { kind: 'side-effect', category: 'env', direction: 'added' },
    }] };
    expect(() => validateChangeset(cs)).toThrow();
  });

  it('rejects a bad finding source enum', () => {
    const cs = { ...minimal, findings: [{
      id: 'F1', kind: 'side-effect', source: 'BOGUS', changeId: 'C1', node: 'a',
      severity: 'low', confidence: 'medium', title: 'x',
      evidence: [{ file: 'src/a.ts', line: 1, snippet: [] }],
      detail: { kind: 'side-effect', category: 'env', direction: 'added' },
    }] };
    expect(() => validateChangeset(cs)).toThrow();
  });
});
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run scripts/analyzer/__tests__/contract.test.mjs`
Expected: 3 passed.

- [ ] **Step 6: Typecheck the UI types**

Run: `npx tsc --noEmit -p tsconfig.json` (or the UI tsconfig if separate: `npx tsc --noEmit`)
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add schema/types.ts schema/changeset.schema.json scripts/analyzer/__tests__/contract.test.mjs
git commit -m "feat(schema): findings[] contract (deterministic + inferred, evidence-required)"
```

---

## Task 2: Base-revision ts-morph project loader

**Files:**
- Modify: `scripts/analyzer/git.mjs`
- Create: `scripts/analyzer/baseProject.mjs`
- Test: `scripts/analyzer/__tests__/baseProject.test.mjs`

**Interfaces:**
- Consumes: `runGit(repo, args)` from `git.mjs`.
- Produces:
  - `gitShowFile(repo, ref, relPath): string` (file contents at a revision; `''` if absent).
  - `loadBaseProject(repo, base, relPaths): Project` — an in-memory ts-morph `Project` containing each existing `relPath` at `base`. Non-existent paths are skipped.

- [ ] **Step 1: Write the failing test** in `scripts/analyzer/__tests__/baseProject.test.mjs`

```js
import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gitShowFile, loadBaseProject } from '../baseProject.mjs';

let dir;
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

function git(args) { return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim(); }

function initRepo() {
  dir = mkdtempSync(join(tmpdir(), 'prw-base-'));
  git(['init', '-q', '-b', 'main']);
  git(['config', 'user.email', 't@e.com']); git(['config', 'user.name', 'T']);
  git(['config', 'commit.gpgsign', 'false']);
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src', 'a.ts'), 'export function f(a: number): number { return a; }\n');
  git(['add', '-A']); git(['commit', '-q', '-m', 'base']);
  const base = git(['rev-parse', '--short', 'HEAD']);
  writeFileSync(join(dir, 'src', 'a.ts'), 'export function f(a: number, b: number): number { return a + b; }\n');
  git(['add', '-A']); git(['commit', '-q', '-m', 'head']);
  return base;
}

describe('gitShowFile', () => {
  it('returns file contents at a revision', () => {
    const base = initRepo();
    expect(gitShowFile(dir, base, 'src/a.ts')).toContain('f(a: number): number');
  });
  it('returns empty string for a path absent at the revision', () => {
    const base = initRepo();
    expect(gitShowFile(dir, base, 'src/missing.ts')).toBe('');
  });
});

describe('loadBaseProject', () => {
  it('builds a project resolving the base declaration', () => {
    const base = initRepo();
    const project = loadBaseProject(dir, base, ['src/a.ts']);
    const sf = project.getSourceFile((f) => f.getFilePath().endsWith('src/a.ts'));
    expect(sf).toBeTruthy();
    expect(sf.getFunction('f').getParameters()).toHaveLength(1); // base had 1 param
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run scripts/analyzer/__tests__/baseProject.test.mjs`
Expected: FAIL — cannot find module `../baseProject.mjs`.

- [ ] **Step 3: Add `gitShowFile` to `scripts/analyzer/git.mjs`**

```js
// File contents at a revision, or '' if the path does not exist there.
export function gitShowFile(repo, ref, relPath) {
  try {
    return runGit(repo, ['show', `${ref}:${relPath}`]);
  } catch {
    return '';
  }
}
```

- [ ] **Step 4: Create `scripts/analyzer/baseProject.mjs`**

```js
import { Project } from 'ts-morph';
import { join } from 'node:path';
import { gitShowFile } from './git.mjs';

export { gitShowFile };

// An in-memory ts-morph project holding the given files as they were at `base`.
// Cross-file type resolution is best-effort (only the passed files are present); callers
// treat unresolved types as lower-confidence rather than errors.
export function loadBaseProject(repo, base, relPaths) {
  const project = new Project({
    useInMemoryFileSystem: true,
    compilerOptions: { allowJs: true, skipLibCheck: true, noEmit: true },
  });
  for (const rel of [...new Set(relPaths)]) {
    const text = gitShowFile(repo, base, rel);
    if (text) project.createSourceFile(join('/', rel), text, { overwrite: true });
  }
  return project;
}
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run scripts/analyzer/__tests__/baseProject.test.mjs`
Expected: 4 passed.

- [ ] **Step 6: Commit**

```bash
git add scripts/analyzer/git.mjs scripts/analyzer/baseProject.mjs scripts/analyzer/__tests__/baseProject.test.mjs
git commit -m "feat(analyzer): base-revision ts-morph project loader"
```

---

## Task 3: Contract fingerprint + diff (pure)

**Files:**
- Create: `scripts/analyzer/contract.mjs`
- Test: append to `scripts/analyzer/__tests__/contract.test.mjs`

**Interfaces:**
- Produces:
  - `fingerprint(decl): { params: {name,type,optional}[], returnType: string, thrownTypes: string[], enumMembers: string[], resolved: boolean }` — accepts a ts-morph `FunctionDeclaration`/`MethodDeclaration`/`EnumDeclaration`; `resolved` is `false` when any type fell back to `'unknown'`.
  - `diffContract(was, now): { changed: boolean, breaking: boolean, wasText: string, nowText: string }` — compares two fingerprints.

- [ ] **Step 1: Write the failing tests** (append to `scripts/analyzer/__tests__/contract.test.mjs`)

```js
import { Project, SyntaxKind } from 'ts-morph';
import { fingerprint, diffContract } from '../contract.mjs';

function fnDecl(code) {
  const p = new Project({ useInMemoryFileSystem: true });
  const sf = p.createSourceFile('/x.ts', code);
  return sf.getFunctions()[0];
}

describe('contract fingerprint + diff', () => {
  it('detects an added required param as breaking', () => {
    const was = fingerprint(fnDecl('export function f(a: number): number { return a; }'));
    const now = fingerprint(fnDecl('export function f(a: number, b: number): number { return a; }'));
    const d = diffContract(was, now);
    expect(d.changed).toBe(true);
    expect(d.breaking).toBe(true);
  });

  it('treats an added optional param as changed but non-breaking', () => {
    const was = fingerprint(fnDecl('export function f(a: number): number { return a; }'));
    const now = fingerprint(fnDecl('export function f(a: number, b?: number): number { return a; }'));
    const d = diffContract(was, now);
    expect(d.changed).toBe(true);
    expect(d.breaking).toBe(false);
  });

  it('reports no change for identical signatures', () => {
    const was = fingerprint(fnDecl('export function f(a: number): number { return a; }'));
    const now = fingerprint(fnDecl('export function f(a: number): number { return a + 0; }'));
    expect(diffContract(was, now).changed).toBe(false);
  });

  it('flags an added throw as breaking', () => {
    const was = fingerprint(fnDecl('export function f(a: number): number { return a; }'));
    const now = fingerprint(fnDecl('export function f(a: number): number { if (a < 0) throw new RangeError("neg"); return a; }'));
    const d = diffContract(was, now);
    expect(d.changed).toBe(true);
    expect(d.breaking).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run scripts/analyzer/__tests__/contract.test.mjs`
Expected: FAIL — cannot find module `../contract.mjs`.

- [ ] **Step 3: Create `scripts/analyzer/contract.mjs`**

```js
import { Node } from 'ts-morph';

function safeTypeText(getter) {
  try { const t = getter(); return t && t.length ? t : 'unknown'; } catch { return 'unknown'; }
}

// Collect thrown expression texts inside a declaration body (best-effort).
function thrownTypes(decl) {
  const out = [];
  const body = typeof decl.getBody === 'function' ? decl.getBody() : undefined;
  if (!body) return out;
  body.forEachDescendant((n) => {
    if (Node.isThrowStatement(n)) {
      const e = n.getExpression();
      out.push(e ? e.getText().split('(')[0].trim() : 'throw');
    }
  });
  return out;
}

export function fingerprint(decl) {
  if (!decl) return { params: [], returnType: 'unknown', thrownTypes: [], enumMembers: [], resolved: false };
  if (Node.isEnumDeclaration(decl)) {
    return { params: [], returnType: 'enum', thrownTypes: [], enumMembers: decl.getMembers().map((m) => m.getName()), resolved: true };
  }
  let resolved = true;
  const params = (decl.getParameters?.() ?? []).map((pm) => {
    const type = safeTypeText(() => pm.getType().getText(pm));
    if (type === 'unknown') resolved = false;
    return { name: pm.getName(), type, optional: pm.isOptional() || pm.hasInitializer() };
  });
  const returnType = safeTypeText(() => decl.getReturnType().getText(decl));
  if (returnType === 'unknown') resolved = false;
  return { params, returnType, thrownTypes: thrownTypes(decl), enumMembers: [], resolved };
}

function sig(fp) {
  const ps = fp.params.map((p) => `${p.name}${p.optional ? '?' : ''}: ${p.type}`).join(', ');
  const ret = fp.returnType && fp.returnType !== 'unknown' ? `: ${fp.returnType}` : '';
  const en = fp.enumMembers.length ? ` {${fp.enumMembers.join(', ')}}` : '';
  return `(${ps})${ret}${en}`;
}

export function diffContract(was, now) {
  const wasText = sig(was);
  const nowText = sig(now);
  if (wasText === nowText && JSON.stringify(was.thrownTypes) === JSON.stringify(now.thrownTypes)) {
    return { changed: false, breaking: false, wasText, nowText };
  }
  let breaking = false;

  // params: removed / renamed at an index → breaking; added required → breaking; type change → breaking (conservative)
  const maxLen = Math.max(was.params.length, now.params.length);
  for (let i = 0; i < maxLen; i++) {
    const a = was.params[i];
    const b = now.params[i];
    if (a && !b) breaking = true;                                   // removed a param
    else if (!a && b) { if (!b.optional) breaking = true; }         // added required param
    else if (a && b) {
      if (a.name !== b.name) breaking = true;                       // renamed (positional callers unaffected, but keyword/refactors break)
      if (a.type !== b.type) breaking = true;                       // input type change (conservative: any change is breaking)
      if (!a.optional && b.optional === false && a.optional !== b.optional) breaking = true;
    }
  }
  // enum member removed → breaking
  for (const m of was.enumMembers) if (!now.enumMembers.includes(m)) breaking = true;
  // added thrown type → breaking (new exception consumers must handle)
  for (const t of now.thrownTypes) if (!was.thrownTypes.includes(t)) breaking = true;
  // NOTE: return-type-only changes and widened inputs are marked (changed) but NOT breaking here.

  return { changed: true, breaking, wasText, nowText };
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run scripts/analyzer/__tests__/contract.test.mjs`
Expected: all passed (3 schema + 4 contract).

- [ ] **Step 5: Commit**

```bash
git add scripts/analyzer/contract.mjs scripts/analyzer/__tests__/contract.test.mjs
git commit -m "feat(analyzer): contract fingerprint + breaking-change diff"
```

---

## Task 4: The findings fixture repo

**Files:**
- Create: `fixtures/findings-app/base/tsconfig.json` + head copy
- Create: `fixtures/findings-app/base/src/*.ts` + head variants
- Create: `scripts/analyzer/__tests__/findingsRepo.mjs`
- Test: (fixture wiring verified in Task 5+; a smoke test here)

**Interfaces:**
- Produces: `buildFindingsRepo(): { dir, base, head, cleanup }` — same shape as `buildFixtureRepo`.

This fixture exercises every detector:
- `formatAmount` gains a required `currency` param (A1 breaking contract-delta) and `report.ts` (unchanged in the PR) still calls it with one arg → A2 un-updated caller. `invoice.ts` is updated in the PR to pass the new arg → NOT flagged.
- `getRate` starts reading `process.env` and mutating a module-level `cache` → A3 side-effects (env + module-state).
- `computeTax` is brand-new and exported with no test → A4 never-tested.

- [ ] **Step 1: Create `fixtures/findings-app/base/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ES2020",
    "moduleResolution": "node",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src", "test"]
}
```

- [ ] **Step 2: Create the base source tree**

`fixtures/findings-app/base/src/format.ts`:
```ts
export function formatAmount(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
```

`fixtures/findings-app/base/src/report.ts`:
```ts
import { formatAmount } from './format';

export function lineItem(cents: number): string {
  return `Total: ${formatAmount(cents)}`;
}
```

`fixtures/findings-app/base/src/invoice.ts`:
```ts
import { formatAmount } from './format';

export function invoiceTotal(cents: number): string {
  return formatAmount(cents);
}
```

`fixtures/findings-app/base/src/config.ts`:
```ts
export function getRate(): number {
  return 1.0;
}
```

`fixtures/findings-app/base/test/format.test.ts`:
```ts
import { formatAmount } from '../src/format';

export function testFormat(): boolean {
  return formatAmount(100) === '$1.00';
}
```

- [ ] **Step 3: Create the head source tree** (copy tsconfig.json verbatim; changed files below)

`fixtures/findings-app/head/src/format.ts`:
```ts
export function formatAmount(cents: number, currency: string): string {
  return `${currency}${(cents / 100).toFixed(2)}`;
}
```

`fixtures/findings-app/head/src/report.ts` — **identical to base** (the stale caller; still passes one arg):
```ts
import { formatAmount } from './format';

export function lineItem(cents: number): string {
  return `Total: ${formatAmount(cents)}`;
}
```

`fixtures/findings-app/head/src/invoice.ts` — updated in the PR:
```ts
import { formatAmount } from './format';

export function invoiceTotal(cents: number): string {
  return formatAmount(cents, '$');
}
```

`fixtures/findings-app/head/src/config.ts` — now reads env + mutates module state:
```ts
let cache: number | null = null;

export function getRate(): number {
  if (cache !== null) return cache;
  cache = Number(process.env.RATE ?? '1.0');
  return cache;
}

export function computeTax(cents: number): number {
  return Math.round(cents * getRate());
}
```

`fixtures/findings-app/head/test/format.test.ts` — updated to match new signature (so `formatAmount` stays tested; `computeTax` stays untested):
```ts
import { formatAmount } from '../src/format';

export function testFormat(): boolean {
  return formatAmount(100, '$') === '$1.00';
}
```

- [ ] **Step 4: Create `scripts/analyzer/__tests__/findingsRepo.mjs`**

```js
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, '..', '..', '..', 'fixtures', 'findings-app');

function git(dir, args) { return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim(); }

export function buildFindingsRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'prw-findings-'));
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  git(dir, ['config', 'commit.gpgsign', 'false']);

  cpSync(join(FIXTURE, 'base'), dir, { recursive: true });
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'base: formatting + config']);
  const base = git(dir, ['rev-parse', '--short', 'HEAD']);

  git(dir, ['rm', '-rq', '.']);
  cpSync(join(FIXTURE, 'head'), dir, { recursive: true });
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'feat: currency-aware formatting + env-driven rate cache\n\nformatAmount now needs a currency; getRate reads RATE and memoizes.']);
  const head = git(dir, ['rev-parse', '--short', 'HEAD']);

  return { dir, base, head, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
```

- [ ] **Step 5: Smoke test** — create `scripts/analyzer/__tests__/findings.test.mjs` with a first case

```js
import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { buildFindingsRepo } from './findingsRepo.mjs';

let repo;
afterEach(() => repo?.cleanup());

describe('findings fixture repo', () => {
  it('diffs base..head touching the expected files', () => {
    repo = buildFindingsRepo();
    const names = execFileSync('git', ['diff', '--name-only', `${repo.base}..${repo.head}`], { cwd: repo.dir, encoding: 'utf8' })
      .trim().split('\n').sort();
    expect(names).toEqual(['src/config.ts', 'src/format.ts', 'src/invoice.ts', 'test/format.test.ts']);
  });
});
```

- [ ] **Step 6: Run**

Run: `npx vitest run scripts/analyzer/__tests__/findings.test.mjs`
Expected: 1 passed.

- [ ] **Step 7: Commit**

```bash
git add fixtures/findings-app scripts/analyzer/__tests__/findingsRepo.mjs scripts/analyzer/__tests__/findings.test.mjs
git commit -m "test(analyzer): findings fixture repo exercising all four detectors"
```

---

## Task 5: `detectContractDeltas` + `detectSideEffects`

**Files:**
- Create: `scripts/analyzer/findings.mjs`
- Test: append to `scripts/analyzer/__tests__/findings.test.mjs`

**Interfaces:**
- Consumes: `loadBaseProject` (Task 2), `fingerprint`/`diffContract` (Task 3), the assemble `ctx` (`{repo, base, fileDiffs, project, graph, changes, reach}`), `change._changedNewLines`.
- Produces (all in `findings.mjs`, each returns `Omit<Finding,'id'>[]`):
  - `detectContractDeltas(ctx): finding[]`
  - `detectSideEffects(ctx): finding[]`
  - Helper `declFor(sf, symbol)`, `relOf(repo, sf)`, `nodeIdFor(graph, relPath)`, `lineSnippet(sf, line)`.

- [ ] **Step 1: Write the failing tests** (append to `findings.test.mjs`)

```js
import { runAnalyzer } from '../../analyze.mjs';

describe('detectContractDeltas + detectSideEffects (via runAnalyzer)', () => {
  it('emits a breaking contract-delta for formatAmount and marks apiImpact', () => {
    repo = buildFindingsRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
    const cd = cs.findings.find((f) => f.kind === 'contract-delta' && f.title.includes('formatAmount'));
    expect(cd).toBeTruthy();
    expect(cd.detail.breaking).toBe(true);
    expect(cd.evidence.length).toBeGreaterThanOrEqual(1);
    const change = cs.changes.find((c) => c.id === cd.changeId);
    expect(change.apiImpact.breaking).toBe(true);
  });

  it('emits env + module-state side-effects for getRate', () => {
    repo = buildFindingsRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
    const cats = cs.findings.filter((f) => f.kind === 'side-effect').map((f) => f.detail.category);
    expect(cats).toEqual(expect.arrayContaining(['env', 'module-state']));
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run scripts/analyzer/__tests__/findings.test.mjs`
Expected: FAIL — `cs.findings` is undefined (detectors not wired yet — wiring is Task 8, but these detectors must exist first; the test will pass once Task 8 wires them. To keep TDD honest, this task delivers the detector functions with unit-level tests below; the runAnalyzer-level assertions above go green after Task 8).

> Right-sizing note: Steps 1–2's runAnalyzer assertions depend on Task 8. Keep them in the file but expect them RED until Task 8. The **unit tests** in Step 3 are this task's gate.

- [ ] **Step 3: Add unit tests for the detectors** (append to `findings.test.mjs`)

```js
import { detectContractDeltas, detectSideEffects } from '../findings.mjs';
import { loadProject } from '../project.mjs';
import { parseDiff } from '../diff.mjs';
import { gitDiff } from '../git.mjs';
import { extractChangeUnits } from '../changeUnits.mjs';
import { assignCausality } from '../causal.mjs';
import { buildFileGraph } from '../fileGraph.mjs';

function analyzeCtx(repo) {
  const fileDiffs = parseDiff(gitDiff(repo.dir, repo.base, repo.head));
  const project = loadProject(repo.dir);
  const graph = buildFileGraph(project, repo.dir);
  const units = extractChangeUnits(fileDiffs, project, repo.dir);
  const changes = assignCausality(units, project, repo.dir);
  return { repo: repo.dir, base: repo.base, head: repo.head, fileDiffs, project, graph, changes };
}

describe('detectContractDeltas (unit)', () => {
  it('finds the breaking formatAmount delta', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const found = detectContractDeltas(ctx);
    const cd = found.find((f) => f.title.includes('formatAmount'));
    expect(cd.detail.breaking).toBe(true);
    expect(cd.source).toBe('deterministic');
  });
});

describe('detectSideEffects (unit)', () => {
  it('flags env + module-state in getRate', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const cats = detectSideEffects(ctx).map((f) => f.detail.category);
    expect(cats).toEqual(expect.arrayContaining(['env', 'module-state']));
  });
});
```

- [ ] **Step 4: Create `scripts/analyzer/findings.mjs`** with shared helpers + the two detectors

```js
import { Node, SyntaxKind } from 'ts-morph';
import { loadBaseProject } from './baseProject.mjs';
import { fingerprint, diffContract } from './contract.mjs';

export function relOf(repo, sf) { return sf.getFilePath().slice(repo.length + 1); }

export function declFor(sf, symbol) {
  const name = symbol.replace(/\(\)$/, '');
  return sf?.getFunction(name) ?? sf?.getVariableDeclaration(name) ?? sf?.getEnum?.(name) ?? null;
}

function sfForChange(ctx, change) {
  return ctx.project.getSourceFile((f) => relOf(ctx.repo, f) === change.file) ?? null;
}

// graph node id for a repo-relative path (falls back to the path itself).
export function nodeIdFor(graph, relPath) {
  return graph?.idMap?.[relPath] ?? relPath;
}

// One-line evidence snippet (as an add line) for a given 1-based line in a source file.
export function lineSnippet(sf, line) {
  const text = sf ? (sf.getFullText().split('\n')[line - 1] ?? '') : '';
  return [{ t: 'add', text, n: line }];
}

const CHANGED_TYPES = new Set(['signature', 'new', 'refactor', 'callsite']);

export function detectContractDeltas(ctx) {
  const { repo, base, changes, project, graph } = ctx;
  const relPaths = changes.map((c) => c.file);
  const baseProject = loadBaseProject(repo, base, relPaths);
  const out = [];

  for (const c of changes) {
    if (!CHANGED_TYPES.has(c.kind)) continue;
    const headSf = sfForChange(ctx, c);
    const headDecl = declFor(headSf, c.symbol);
    if (!headDecl || !headSf) continue;
    if (!headDecl.isExported?.()) continue; // only exported boundaries
    const baseSf = baseProject.getSourceFile((f) => f.getFilePath().slice(1) === c.file);
    const baseDecl = declFor(baseSf, c.symbol);
    if (!baseDecl) continue; // brand-new export → not a "delta" (Task 7 handles coverage)

    const was = fingerprint(baseDecl);
    const now = fingerprint(headDecl);
    const d = diffContract(was, now);
    if (!d.changed) continue;

    const line = headSf.getLineAndColumnAtPos(headDecl.getStart()).line;
    out.push({
      kind: 'contract-delta',
      source: 'deterministic',
      changeId: c.id,
      node: nodeIdFor(graph, c.file),
      severity: d.breaking ? 'high' : 'medium',
      confidence: was.resolved && now.resolved ? 'high' : 'medium',
      title: `${c.symbol.replace(/\(\)$/, '')} contract ${d.breaking ? 'broke' : 'changed'}`,
      evidence: [{ file: c.file, line, snippet: lineSnippet(headSf, line) }],
      detail: { kind: 'contract-delta', was: d.wasText, now: d.nowText, breaking: d.breaking },
    });
  }
  return out;
}

// Symbols that resolve to a known I/O module or global.
const IO_HINTS = [/(^|\/)fs$/, /(^|\/)http$/, /(^|\/)https$/, /(^|\/)net$/];
function isIoCall(callExpr) {
  const expr = callExpr.getExpression();
  const text = expr.getText();
  if (/^console\./.test(text) || /^fetch\b/.test(text)) return true;
  if (/\bfs\./.test(text) || /\breadFile|writeFile|createReadStream/.test(text)) return true;
  return IO_HINTS.some((re) => re.test(text));
}

export function detectSideEffects(ctx) {
  const { repo, changes, graph } = ctx;
  const out = [];
  for (const c of changes) {
    const sf = sfForChange(ctx, c);
    if (!sf) continue;
    const lines = new Set(c._changedNewLines ?? []);
    if (lines.size === 0) continue;
    const seen = new Set(); // dedupe category per change

    sf.forEachDescendant((n) => {
      const line = sf.getLineAndColumnAtPos(n.getStart()).line;
      if (!lines.has(line)) return;
      let category = null;
      let direction = 'added';

      // env: process.env access
      if (Node.isPropertyAccessExpression(n) && /^process\.env\b/.test(n.getText())) category = 'env';

      // io: known I/O call
      else if (Node.isCallExpression(n) && isIoCall(n)) category = 'io';

      // module-state: assignment whose target resolves to a module-level / imported binding
      else if (Node.isBinaryExpression(n) && n.getOperatorToken().getKind() === SyntaxKind.EqualsToken) {
        const left = n.getLeft();
        const idNode = Node.isPropertyAccessExpression(left) ? left.getExpression() : left;
        if (Node.isIdentifier(idNode)) {
          const decl = idNode.getSymbol()?.getDeclarations?.()[0];
          if (decl) {
            const isLocal = decl.getFirstAncestorByKind(SyntaxKind.FunctionDeclaration)
              || decl.getFirstAncestorByKind(SyntaxKind.MethodDeclaration)
              || decl.getFirstAncestorByKind(SyntaxKind.ArrowFunction);
            if (!isLocal) { category = 'module-state'; direction = 'modified'; }
          }
        }
      }

      if (!category || seen.has(category)) return;
      seen.add(category);
      out.push({
        kind: 'side-effect',
        source: 'deterministic',
        changeId: c.id,
        node: nodeIdFor(graph, c.file),
        severity: category === 'module-state' ? 'medium' : 'low',
        confidence: 'medium',
        title: `${c.symbol.replace(/\(\)$/, '')} introduces a ${category} side-effect`,
        evidence: [{ file: c.file, line, snippet: lineSnippet(sf, line) }],
        detail: { kind: 'side-effect', category, direction },
      });
    });
  }
  return out;
}
```

- [ ] **Step 5: Run the unit tests**

Run: `npx vitest run scripts/analyzer/__tests__/findings.test.mjs -t "unit"`
Expected: the two `(unit)` suites pass. (The `via runAnalyzer` cases stay red until Task 8.)

- [ ] **Step 6: Commit**

```bash
git add scripts/analyzer/findings.mjs scripts/analyzer/__tests__/findings.test.mjs
git commit -m "feat(analyzer): contract-delta + side-effect detectors"
```

---

## Task 6: `detectUnupdatedCallers`

**Files:**
- Modify: `scripts/analyzer/findings.mjs`
- Test: append to `scripts/analyzer/__tests__/findings.test.mjs`

**Interfaces:**
- Consumes: head `project`, `changes`, `fileDiffs`, `contract` fingerprints.
- Produces: `detectUnupdatedCallers(ctx): finding[]`.

- [ ] **Step 1: Write the failing unit test** (append to `findings.test.mjs`)

```js
import { detectUnupdatedCallers } from '../findings.mjs';

describe('detectUnupdatedCallers (unit)', () => {
  it('flags report.ts (unchanged) still calling formatAmount with the old arity', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const found = detectUnupdatedCallers(ctx);
    const stale = found.find((f) => f.evidence.some((e) => e.file === 'src/report.ts'));
    expect(stale).toBeTruthy();
    expect(stale.kind).toBe('unupdated-caller');
    expect(stale.confidence).toBe('high'); // a real type diagnostic fired
  });

  it('does NOT flag invoice.ts (updated in the PR)', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const found = detectUnupdatedCallers(ctx);
    expect(found.some((f) => f.evidence.some((e) => e.file === 'src/invoice.ts'))).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run scripts/analyzer/__tests__/findings.test.mjs -t "detectUnupdatedCallers"`
Expected: FAIL — `detectUnupdatedCallers` is not exported.

- [ ] **Step 3: Append `detectUnupdatedCallers` to `scripts/analyzer/findings.mjs`**

```js
// Paths (repo-relative) changed in this PR — a caller in one of these was "updated with the PR".
function changedPathSet(ctx) {
  return new Set(ctx.fileDiffs.map((fd) => fd.path));
}

export function detectUnupdatedCallers(ctx) {
  const { repo, changes, project, graph } = ctx;
  const changedPaths = changedPathSet(ctx);
  const out = [];

  // Head-project diagnostics indexed by "relPath:line" (a new type error at a call site is a bug).
  const diagAt = new Set();
  for (const d of project.getPreEmitDiagnostics()) {
    const sf = d.getSourceFile();
    if (!sf) continue;
    const rel = relOf(repo, sf);
    const start = d.getStart();
    if (typeof start !== 'number') continue;
    const line = sf.getLineAndColumnAtPos(start).line;
    diagAt.add(`${rel}:${line}`);
  }

  for (const c of changes) {
    if (c.kind !== 'signature') continue;
    const sf = sfForChange(ctx, c);
    const decl = declFor(sf, c.symbol);
    if (!decl || typeof decl.findReferences !== 'function') continue;
    const expected = fingerprint(decl);

    for (const r of decl.findReferences()) {
      for (const ref of r.getReferences()) {
        if (ref.isDefinition()) continue;
        const node = ref.getNode();
        if (node.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)) continue;
        const refSf = node.getSourceFile();
        const rel = relOf(repo, refSf);
        if (changedPaths.has(rel)) continue;            // caller was updated in this PR
        const line = refSf.getLineAndColumnAtPos(node.getStart()).line;
        const call = node.getFirstAncestorByKind(SyntaxKind.CallExpression);
        if (!call) continue;

        const hasDiag = diagAt.has(`${rel}:${line}`);
        const argCount = call.getArguments().length;
        const required = expected.params.filter((p) => !p.optional).length;
        const arityMismatch = argCount < required;
        if (!hasDiag && !arityMismatch) continue;       // resolves fine → not stale

        out.push({
          kind: 'unupdated-caller',
          source: 'deterministic',
          changeId: c.id,
          node: nodeIdFor(graph, rel),
          severity: 'high',
          confidence: hasDiag ? 'high' : 'medium',
          title: `Stale caller of ${c.symbol.replace(/\(\)$/, '')} in ${rel.split('/').pop()}`,
          evidence: [{ file: rel, line, snippet: lineSnippet(refSf, line) }],
          detail: {
            kind: 'unupdated-caller',
            expected: `${c.symbol.replace(/\(\)$/, '')}(${expected.params.map((p) => p.name).join(', ')})`,
            actual: call.getText().split('\n')[0].slice(0, 120),
          },
        });
      }
    }
  }
  return out;
}
```

- [ ] **Step 4: Run**

Run: `npx vitest run scripts/analyzer/__tests__/findings.test.mjs -t "detectUnupdatedCallers"`
Expected: 2 passed.

- [ ] **Step 5: Commit**

```bash
git add scripts/analyzer/findings.mjs scripts/analyzer/__tests__/findings.test.mjs
git commit -m "feat(analyzer): un-updated caller detector (typecheck-backed)"
```

---

## Task 7: `detectCoverageGaps` + escalation join

**Files:**
- Modify: `scripts/analyzer/findings.mjs`
- Test: append to `scripts/analyzer/__tests__/findings.test.mjs`

**Interfaces:**
- Consumes: head `project`, `changes`, `fileDiffs`, `classifyKind`.
- Produces: `detectCoverageGaps(ctx): finding[]`; `escalateCoverage(findings): void` (mutates coverage-gap severity/title when a same-change A1/A3 finding exists).

- [ ] **Step 1: Write the failing unit test** (append)

```js
import { detectCoverageGaps, escalateCoverage } from '../findings.mjs';

describe('detectCoverageGaps (unit)', () => {
  it('flags the brand-new exported computeTax as never-tested', () => {
    repo = buildFindingsRepo();
    const ctx = analyzeCtx(repo);
    const gaps = detectCoverageGaps(ctx);
    const g = gaps.find((f) => f.title.includes('computeTax'));
    expect(g).toBeTruthy();
    expect(g.detail.state).toBe('never-tested');
  });

  it('escalates a coverage gap that coincides with another finding on the same change', () => {
    const cov = { kind: 'coverage-gap', changeId: 'C9', severity: 'low', title: 'x untested', detail: { kind: 'coverage-gap', state: 'never-tested' } };
    const other = { kind: 'side-effect', changeId: 'C9' };
    escalateCoverage([cov, other]);
    expect(cov.severity).toBe('medium');
    expect(cov.title).toMatch(/untested/i);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run scripts/analyzer/__tests__/findings.test.mjs -t "detectCoverageGaps"`
Expected: FAIL — not exported.

- [ ] **Step 3: Append to `scripts/analyzer/findings.mjs`**

```js
import { classifyKind } from './classify.mjs';
import { gitShowFile } from './git.mjs';

// Is `decl` referenced from any test file in the head project?
function referencedByTest(decl, repo) {
  if (!decl || typeof decl.findReferences !== 'function') return false;
  for (const r of decl.findReferences()) {
    for (const ref of r.getReferences()) {
      if (ref.isDefinition()) continue;
      if (classifyKind(relOf(repo, ref.getNode().getSourceFile())) === 'test') return true;
    }
  }
  return false;
}

export function detectCoverageGaps(ctx) {
  const { repo, base, changes, graph, fileDiffs } = ctx;
  const out = [];

  // never-tested: a changed/new exported symbol with no referencing test.
  for (const c of changes) {
    if (classifyKind(c.file) === 'test') continue;
    const sf = sfForChange(ctx, c);
    const decl = declFor(sf, c.symbol);
    if (!decl || !decl.isExported?.()) continue;
    if (referencedByTest(decl, repo)) continue;
    const line = sf.getLineAndColumnAtPos(decl.getStart()).line;
    out.push({
      kind: 'coverage-gap',
      source: 'deterministic',
      changeId: c.id,
      node: nodeIdFor(graph, c.file),
      severity: 'low',
      confidence: 'high',
      title: `${c.symbol.replace(/\(\)$/, '')} has no referencing test`,
      evidence: [{ file: c.file, line, snippet: lineSnippet(sf, line) }],
      detail: { kind: 'coverage-gap', state: 'never-tested' },
    });
  }

  // test-removed: a deleted test file (base content) that referenced a symbol still in the changeset.
  const deletedTests = fileDiffs.filter((fd) => fd.status === 'D' && classifyKind(fd.path) === 'test');
  for (const fd of deletedTests) {
    const baseText = gitShowFile(repo, base, fd.path);
    if (!baseText) continue;
    for (const c of changes) {
      const bare = c.symbol.replace(/\(\)$/, '');
      if (!baseText.includes(bare)) continue; // cheap substring heuristic (flagged: not AST)
      out.push({
        kind: 'coverage-gap',
        source: 'deterministic',
        changeId: c.id,
        node: nodeIdFor(graph, c.file),
        severity: 'medium',
        confidence: 'medium',
        title: `Test for ${bare} was removed (${fd.path.split('/').pop()})`,
        evidence: [{ file: fd.path, line: 1, snippet: [{ t: 'del', text: `// removed test referencing ${bare}`, n: null }] }],
        detail: { kind: 'coverage-gap', state: 'test-removed' },
      });
    }
  }
  return out;
}

// Bump a coverage gap when the same change also has a contract-delta / side-effect / unupdated-caller.
export function escalateCoverage(findings) {
  const heavy = new Set(findings.filter((f) => f.kind === 'contract-delta' || f.kind === 'side-effect' || f.kind === 'unupdated-caller').map((f) => f.changeId));
  for (const f of findings) {
    if (f.kind === 'coverage-gap' && heavy.has(f.changeId) && f.severity === 'low') {
      f.severity = 'medium';
      f.title = `Behaviour changed but ${f.title}`;
    }
  }
}
```

- [ ] **Step 4: Run**

Run: `npx vitest run scripts/analyzer/__tests__/findings.test.mjs -t "detectCoverageGaps"`
Expected: 2 passed.

- [ ] **Step 5: Commit**

```bash
git add scripts/analyzer/findings.mjs scripts/analyzer/__tests__/findings.test.mjs
git commit -m "feat(analyzer): coverage-gap detector + behaviour-changed escalation"
```

---

## Task 8: Orchestrator + wire into `assembleChangeset` + `apiImpact.breaking`

**Files:**
- Modify: `scripts/analyzer/findings.mjs` (add `detectFindings`)
- Modify: `scripts/analyzer/assemble.mjs`
- Test: the `via runAnalyzer` cases in `findings.test.mjs` now go green; add an apiImpact assertion.

**Interfaces:**
- Consumes: all four detectors + `escalateCoverage`.
- Produces: `detectFindings(ctx): Finding[]` (WITH sequential `F#` ids). `assembleChangeset` sets `changeset.findings` and derives `change.apiImpact` from breaking contract-deltas.

- [ ] **Step 1: Append `detectFindings` to `scripts/analyzer/findings.mjs`**

```js
export function detectFindings(ctx) {
  const raw = [
    ...detectContractDeltas(ctx),
    ...detectUnupdatedCallers(ctx),
    ...detectSideEffects(ctx),
    ...detectCoverageGaps(ctx),
  ];
  escalateCoverage(raw);
  // stable ordering: severity (high→low), then changeId, then kind
  const rank = { high: 0, medium: 1, low: 2 };
  raw.sort((a, b) =>
    (rank[a.severity] - rank[b.severity]) ||
    (a.changeId < b.changeId ? -1 : a.changeId > b.changeId ? 1 : 0) ||
    (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
  return raw.map((f, i) => ({ id: `F${i + 1}`, ...f }));
}
```

- [ ] **Step 2: Wire into `scripts/analyzer/assemble.mjs`**

At the top of the file add the import:
```js
import { detectFindings } from './findings.mjs';
```

In `assembleChangeset`, immediately before `const changeset = {`:
```js
  const findings = detectFindings(ctx);

  // Derive apiImpact.breaking deterministically from breaking contract-deltas (LLM writes text later).
  const breakingByChange = new Map();
  for (const f of findings) {
    if (f.kind === 'contract-delta') {
      breakingByChange.set(f.changeId, (breakingByChange.get(f.changeId) || false) || f.detail.breaking);
    }
  }
  for (const c of finalChanges) {
    if (breakingByChange.has(c.id)) c.apiImpact = { breaking: breakingByChange.get(c.id), text: '' };
  }
```

Change the `changeset` object to include findings:
```js
  const changeset = {
    pr: prMeta,
    graph: { nodes, edges },
    files,
    changes: finalChanges,
    findings,
  };
```

(Leave `validateChangeset(changeset)` as-is — it now validates findings too.)

- [ ] **Step 3: Add the apiImpact assertion** (append to `findings.test.mjs`)

```js
describe('findings orchestration', () => {
  it('assigns sequential F# ids ordered by severity', () => {
    repo = buildFindingsRepo();
    const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
    expect(cs.findings[0].id).toBe('F1');
    expect(cs.findings.every((f, i, a) => i === 0 || (({ high: 0, medium: 1, low: 2 })[a[i - 1].severity] <= ({ high: 0, medium: 1, low: 2 })[f.severity]))).toBe(true);
  });
});
```

- [ ] **Step 4: Run the whole findings suite**

Run: `npx vitest run scripts/analyzer/__tests__/findings.test.mjs`
Expected: all pass (including the earlier `via runAnalyzer` cases).

- [ ] **Step 5: Commit**

```bash
git add scripts/analyzer/findings.mjs scripts/analyzer/assemble.mjs scripts/analyzer/__tests__/findings.test.mjs
git commit -m "feat(analyzer): findings orchestrator + deterministic apiImpact.breaking"
```

---

## Task 9: Narration brief — findings + regression probes

**Files:**
- Modify: `scripts/narration-brief.mjs`
- Test: `scripts/__tests__/narrationBrief.test.mjs` (append)

**Interfaces:**
- Consumes: `changeset.findings`, `change.impacted`.
- Produces: exported `regressionProbes(changeset, opts?): { changeId, symbol, contractDelta?, sideEffects, consumerFiles }[]`; the brief text gains `## findingExplanations` and `## regressions` sections.

- [ ] **Step 1: Write the failing test** (append to `narrationBrief.test.mjs`)

```js
import { regressionProbes } from '../narration-brief.mjs';

const csWithFindings = {
  pr: { number: 1, title: 'T' },
  files: { a: { path: 'src/a.ts', kind: 'service' } },
  changes: [{ id: 'C1', symbol: 'f()', kind: 'signature', type: 'primary', impacted: ['src/b.ts', 'src/c.ts'] }],
  findings: [
    { id: 'F1', kind: 'contract-delta', changeId: 'C1', title: 'f contract broke', detail: { kind: 'contract-delta', was: '(a)', now: '(a,b)', breaking: true } },
    { id: 'F2', kind: 'side-effect', changeId: 'C1', detail: { kind: 'side-effect', category: 'env', direction: 'added' } },
  ],
};

describe('regressionProbes', () => {
  it('builds a probe per change with a contract-delta/side-effect, listing consumer files', () => {
    const probes = regressionProbes(csWithFindings);
    expect(probes).toHaveLength(1);
    expect(probes[0].changeId).toBe('C1');
    expect(probes[0].consumerFiles).toEqual(['src/b.ts', 'src/c.ts']);
    expect(probes[0].contractDelta.breaking).toBe(true);
  });

  it('caps consumer files at the given cap', () => {
    const cs = { ...csWithFindings, changes: [{ ...csWithFindings.changes[0], impacted: ['a', 'b', 'c', 'd', 'e', 'f'] }] };
    expect(regressionProbes(cs, { cap: 3 })[0].consumerFiles).toHaveLength(3);
  });
});

describe('buildNarrationBrief findings sections', () => {
  it('lists deterministic findings and a regressions instruction', () => {
    const brief = (await import('../narration-brief.mjs')).buildNarrationBrief(csWithFindings);
    expect(brief).toMatch(/findingExplanations/);
    expect(brief).toMatch(/F1/);
    expect(brief).toMatch(/regressions/);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run scripts/__tests__/narrationBrief.test.mjs -t "regressionProbes"`
Expected: FAIL — `regressionProbes` not exported.

- [ ] **Step 3: Add `regressionProbes` + brief sections to `scripts/narration-brief.mjs`**

Add the export (top-level):
```js
// Deterministic "map" for Tier-B: for each change with a contract-delta or side-effect, which
// downstream consumer files the LLM should read to judge behavioural regressions.
export function regressionProbes(changeset, { cap = 5 } = {}) {
  const findings = changeset?.findings ?? [];
  const changeById = new Map((changeset?.changes ?? []).map((c) => [c.id, c]));
  const byChange = new Map();
  for (const f of findings) {
    if (f.kind !== 'contract-delta' && f.kind !== 'side-effect') continue;
    const e = byChange.get(f.changeId) ?? { contractDelta: undefined, sideEffects: [] };
    if (f.kind === 'contract-delta') e.contractDelta = { was: f.detail.was, now: f.detail.now, breaking: f.detail.breaking };
    if (f.kind === 'side-effect') e.sideEffects.push({ category: f.detail.category, direction: f.detail.direction });
    byChange.set(f.changeId, e);
  }
  const probes = [];
  for (const [changeId, e] of byChange) {
    const c = changeById.get(changeId);
    const consumerFiles = (c?.impacted ?? []).slice(0, cap);
    if (consumerFiles.length === 0) continue; // no downstream → nothing for the LLM to inspect
    probes.push({ changeId, symbol: c?.symbol ?? changeId, contractDelta: e.contractDelta, sideEffects: e.sideEffects, consumerFiles });
  }
  return probes;
}
```

Then, inside `buildNarrationBrief`, before the `## Definition of done` block, add:
```js
  const findings = changeset?.findings ?? [];
  const deterministic = findings.filter((f) => f.source === 'deterministic');
  p('## findingExplanations — the analyzer PROVED these facts (do not restate them; explain in one sentence WHY each matters to a reviewer):');
  if (deterministic.length) {
    for (const f of deterministic) {
      const ev = f.evidence?.[0];
      p(`- ${f.id} [${f.kind} · ${f.severity} · ${f.confidence}] ${f.title}${ev ? `  (${ev.file}:${ev.line})` : ''}`);
    }
    p('  Return findingExplanations: { "F1": "one grounded sentence", … }. You CANNOT change severity/confidence/detail — text only.');
  } else p('- (none)');
  p();

  const probes = regressionProbes(changeset);
  p('## regressions — Tier B: read the ACTUAL source of the listed consumer files and report unwanted/regressed behaviour there:');
  if (probes.length) {
    for (const pr of probes) {
      const cd = pr.contractDelta ? ` contract ${pr.contractDelta.was} → ${pr.contractDelta.now}` : '';
      p(`- ${pr.changeId} ${pr.symbol}${cd} → inspect: ${pr.consumerFiles.join(', ')}`);
    }
    p('  Return regressions: [{ probeChangeId, node, severity, title, evidence:[{file,line,snippet}], explanation }].');
    p('  Every evidence.file MUST be one of that probe\'s listed consumer files — you may only cite code shown to you. Ungrounded entries are dropped.');
  } else p('- (no downstream consumers to inspect)');
  p();
```

- [ ] **Step 4: Run**

Run: `npx vitest run scripts/__tests__/narrationBrief.test.mjs`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add scripts/narration-brief.mjs scripts/__tests__/narrationBrief.test.mjs
git commit -m "feat(narration): brief lists findings + blast-radius regression probes"
```

---

## Task 10: Merge — attach explanations, preserve breaking, admit grounded regressions

**Files:**
- Modify: `scripts/merge-narration.mjs`
- Test: `scripts/__tests__/mergeNarration.test.mjs` (append)

**Interfaces:**
- Consumes: `regressionProbes` from `narration-brief.mjs`; `narration.findingExplanations`, `narration.regressions`.
- Produces: `mergeNarration` now (a) attaches Tier-A `explanation` by id (source `deterministic` only), (b) preserves analyzer-set `apiImpact.breaking` while taking `text` from narration, (c) appends grounded Tier-B `behavioural-regression` findings, (d) re-validates.

- [ ] **Step 1: Write the failing tests** (append to `mergeNarration.test.mjs`)

```js
const withFindings = {
  ...base,
  changes: [
    { ...base.changes[0], impacted: ['src/b.ts'], apiImpact: { breaking: true, text: '' } },
    base.changes[1], base.changes[2],
  ],
  findings: [
    { id: 'F1', kind: 'contract-delta', source: 'deterministic', changeId: 'C1', node: 'a', severity: 'high', confidence: 'high', title: 'f contract broke', evidence: [{ file: 'src/a.ts', line: 1, snippet: [] }], detail: { kind: 'contract-delta', was: '(a)', now: '(a,b)', breaking: true } },
  ],
};

describe('mergeNarration — findings', () => {
  it('attaches a Tier-A explanation by id (text only)', () => {
    const out = mergeNarration(withFindings, { findingExplanations: { F1: 'Callers passing one arg now under-supply.' } });
    expect(out.findings.find((f) => f.id === 'F1').explanation).toMatch(/under-supply/);
  });

  it('ignores an attempt to change a deterministic finding severity via explanation map', () => {
    const out = mergeNarration(withFindings, { findingExplanations: { F1: 'x' } });
    expect(out.findings.find((f) => f.id === 'F1').severity).toBe('high'); // unchanged
  });

  it('preserves analyzer breaking, taking only text from narration apiImpact', () => {
    const out = mergeNarration(withFindings, { apiImpact: { C1: { breaking: false, text: 'Adds currency.' } } });
    const c1 = out.changes.find((c) => c.id === 'C1');
    expect(c1.apiImpact).toEqual({ breaking: true, text: 'Adds currency.' }); // breaking NOT overridden
  });

  it('admits a grounded Tier-B regression', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{ probeChangeId: 'C1', node: 'a', severity: 'high', title: 'Under-charges', evidence: [{ file: 'src/b.ts', line: 4, snippet: [] }], explanation: 'b passes no currency.' }],
    });
    const reg = out.findings.find((f) => f.kind === 'behavioural-regression');
    expect(reg.source).toBe('inferred');
    expect(reg.evidence[0].file).toBe('src/b.ts');
  });

  it('drops a Tier-B regression that cites a file outside the probe', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{ probeChangeId: 'C1', node: 'a', severity: 'high', title: 'x', evidence: [{ file: 'src/NOT-A-CONSUMER.ts', line: 1, snippet: [] }], explanation: 'y' }],
    });
    expect(out.findings.some((f) => f.kind === 'behavioural-regression')).toBe(false);
  });

  it('drops a Tier-B regression referencing an unknown probe', () => {
    const out = mergeNarration(withFindings, {
      regressions: [{ probeChangeId: 'C999', node: 'a', severity: 'high', title: 'x', evidence: [{ file: 'src/b.ts', line: 1, snippet: [] }], explanation: 'y' }],
    });
    expect(out.findings.some((f) => f.kind === 'behavioural-regression')).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run scripts/__tests__/mergeNarration.test.mjs -t "findings"`
Expected: FAIL — `out.findings` explanation/regression logic missing.

- [ ] **Step 3: Update `scripts/merge-narration.mjs`**

Add the import at the top:
```js
import { regressionProbes } from './narration-brief.mjs';
```

Change the apiImpact assignment inside the `for (const c of cs.changes)` loop from:
```js
    if (has(apiImpact, c.id)) c.apiImpact = apiImpact[c.id];
```
to:
```js
    if (has(apiImpact, c.id)) {
      const incoming = apiImpact[c.id];
      // Analyzer-set breaking is authoritative; the LLM may only supply the human text.
      if (c.apiImpact && typeof c.apiImpact.breaking === 'boolean') {
        c.apiImpact = { breaking: c.apiImpact.breaking, text: incoming?.text ?? c.apiImpact.text };
      } else {
        c.apiImpact = incoming;
      }
    }
```

After the `for (const [fileId, role] ...)` loop and the `prSummary` line, before `validateChangeset(cs)`, add:
```js
  // Tier A: attach explanations by id — deterministic findings only, text field only.
  const findingExplanations = narration?.findingExplanations ?? {};
  cs.findings = cs.findings ?? [];
  for (const f of cs.findings) {
    if (f.source === 'deterministic' && has(findingExplanations, f.id) && typeof findingExplanations[f.id] === 'string') {
      f.explanation = findingExplanations[f.id];
    }
  }

  // Tier B: admit LLM behavioural-regression findings only when grounded in a real probe's consumers.
  const probes = regressionProbes(cs);
  const probeByChange = new Map(probes.map((p) => [p.changeId, p]));
  let next = cs.findings.length + 1;
  for (const r of narration?.regressions ?? []) {
    const probe = probeByChange.get(r?.probeChangeId);
    const evidence = Array.isArray(r?.evidence) ? r.evidence : [];
    const grounded = probe && evidence.length >= 1 && evidence.every((e) => probe.consumerFiles.includes(e?.file));
    if (!grounded) {
      console.warn(`[merge] dropped ungrounded regression for ${r?.probeChangeId ?? '?'} (cites ${evidence.map((e) => e?.file).join(', ') || 'nothing'})`);
      continue;
    }
    cs.findings.push({
      id: `F${next++}`,
      kind: 'behavioural-regression',
      source: 'inferred',
      changeId: r.probeChangeId,
      node: r.node,
      severity: r.severity,
      confidence: 'medium',
      title: r.title,
      evidence: evidence.map((e) => ({ file: e.file, line: e.line, snippet: e.snippet ?? [] })),
      detail: { kind: 'behavioural-regression' },
      explanation: r.explanation ?? null,
    });
  }
```

- [ ] **Step 4: Run**

Run: `npx vitest run scripts/__tests__/mergeNarration.test.mjs`
Expected: all pass (existing + new).

- [ ] **Step 5: Commit**

```bash
git add scripts/merge-narration.mjs scripts/__tests__/mergeNarration.test.mjs
git commit -m "feat(merge): Tier-A explanation lock + grounded Tier-B regressions; preserve breaking"
```

---

## Task 11: Regenerate the golden snapshot + sample changeset

**Files:**
- Modify: `fixtures/sample-app.golden.json`
- Modify: `ui-src/sample/changeset.sample.ts`
- Test: existing `scripts/analyzer/__tests__/assemble.test.mjs` golden test (re-run)

**Interfaces:**
- Consumes: `runAnalyzer` output for the sample-app fixture (now includes `findings` + `apiImpact` on the signature change).

- [ ] **Step 1: Regenerate the golden** with a one-off script

Run:
```bash
node -e '
import("./scripts/analyzer/__tests__/fixtureRepo.mjs").then(async ({ buildFixtureRepo }) => {
  const { runAnalyzer } = await import("./scripts/analyze.mjs");
  const repo = buildFixtureRepo();
  const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
  const { writeFileSync } = await import("node:fs");
  writeFileSync("fixtures/sample-app.golden.json", JSON.stringify(cs, null, 2) + "\n");
  repo.cleanup();
  console.log("regenerated; findings:", cs.findings.length);
});
'
```
Expected: prints `regenerated; findings: N` (N ≥ 1 — the `processPayment` contract-delta at minimum).

- [ ] **Step 2: Inspect the diff** to confirm only additive changes

Run: `git diff --stat fixtures/sample-app.golden.json`
Expected: `fixtures/sample-app.golden.json` shows added `findings` array + `apiImpact` on the signature change; no unrelated churn.

- [ ] **Step 3: Run the golden test**

Run: `npx vitest run scripts/analyzer/__tests__/assemble.test.mjs`
Expected: all pass (golden now matches).

- [ ] **Step 4: Add representative findings to `ui-src/sample/changeset.sample.ts`**

Add a `findings` array to the exported `sampleChangeset` object (after `changes`), covering both tiers so the demo renders them:
```ts
  findings: [
    {
      id: 'F1', kind: 'contract-delta', source: 'deterministic', changeId: 'C1', node: 'payment',
      severity: 'high', confidence: 'high', title: 'processPayment contract broke',
      evidence: [{ file: 'src/services/payment.ts', line: 12, snippet: [{ t: 'add', text: 'export function processPayment(order: Order, idempotencyKey: string) {', n: 12 }] }],
      detail: { kind: 'contract-delta', was: '(order: Order): Receipt', now: '(order: Order, idempotencyKey: string): Receipt', breaking: true },
      explanation: 'Existing callers that omit the key now fail to type-check and must be updated.',
    },
    {
      id: 'F2', kind: 'side-effect', source: 'deterministic', changeId: 'C1', node: 'payment',
      severity: 'medium', confidence: 'medium', title: 'processPayment introduces a module-state side-effect',
      evidence: [{ file: 'src/services/payment.ts', line: 18, snippet: [{ t: 'add', text: 'seen.add(idempotencyKey);', n: 18 }] }],
      detail: { kind: 'side-effect', category: 'module-state', direction: 'modified' },
      explanation: 'Dedup state lives in a module-level set, so it resets on restart and is not shared across workers.',
    },
    {
      id: 'F3', kind: 'behavioural-regression', source: 'inferred', changeId: 'C1', node: 'retryJob',
      severity: 'high', confidence: 'medium', title: 'Retry may skip legitimately-distinct charges',
      evidence: [{ file: 'src/jobs/retry.job.ts', line: 24, snippet: [{ t: 'ctx', text: 'await processPayment(order, order.id);', n: 24 }] }],
      detail: { kind: 'behavioural-regression' },
      explanation: 'The job derives the key from order.id, so a retried-but-changed order reuses the key and is silently skipped.',
    },
  ],
```

Ensure the file imports/uses the `Finding` type if it is typed (add `Finding` to the existing `import type { … } from '../../schema/types'` line if present).

- [ ] **Step 5: Typecheck + full suite**

Run: `npx tsc --noEmit && npx vitest run`
Expected: no TS errors; all tests pass (target ≈ 92 + new).

- [ ] **Step 6: Commit**

```bash
git add fixtures/sample-app.golden.json ui-src/sample/changeset.sample.ts
git commit -m "test(fixtures): regenerate golden with findings; add demo findings to sample"
```

---

## Task 12: Full verification + plugin validate

**Files:** none (verification only)

- [ ] **Step 1: Run the entire test suite**

Run: `npx vitest run`
Expected: all pass.

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Validate the plugin manifest/schema wiring**

Run: `claude plugin validate . --strict`
Expected: OK.

- [ ] **Step 4: End-to-end smoke on the findings fixture (analyze → brief)**

Run:
```bash
node -e '
import("./scripts/analyzer/__tests__/findingsRepo.mjs").then(async ({ buildFindingsRepo }) => {
  const { runAnalyzer } = await import("./scripts/analyze.mjs");
  const { buildNarrationBrief } = await import("./scripts/narration-brief.mjs");
  const repo = buildFindingsRepo();
  const cs = runAnalyzer({ repo: repo.dir, base: repo.base, head: repo.head, write: false });
  console.log("FINDINGS:", cs.findings.map(f => `${f.id} ${f.kind}/${f.severity}/${f.confidence} ${f.title}`).join("\n"));
  console.log("\n--- BRIEF (findings + regressions) ---");
  const brief = buildNarrationBrief(cs);
  console.log(brief.slice(brief.indexOf("## findingExplanations")));
  repo.cleanup();
});
'
```
Expected: prints a contract-delta (formatAmount, breaking, high), an un-updated-caller (report.ts, high), env + module-state side-effects (getRate), a never-tested gap (computeTax), and a `## regressions` probe listing consumer files.

- [ ] **Step 5: Commit any final touch-ups** (only if Steps 1–4 required a fix)

```bash
git add -A && git commit -m "chore: analysis & side-effects verification pass"
```

---

## Self-Review

**Spec coverage:**
- §1 two-tier model → Tasks 5–8 (Tier A) + Tasks 9–10 (Tier B). ✅
- §2 data model (`Finding`, `Evidence`, `FindingDetail`, `source`, evidence-mandatory) → Task 1. ✅
- §2 `apiImpact.breaking` deterministic → Task 8 (assemble) + Task 10 (merge preserves it). ✅
- §2 `risks[]` decision → Plan decides: **retained as-is** (UI migration/removal deferred to sub-project #3). Documented in Global Constraints + this line. ✅ (deliberate deviation from spec's "default remove" — keeps the UI and 92 tests green now).
- §3 placement (`findings.mjs`, base loader, assemble wiring, merge, brief) → Tasks 2, 5–10. ✅
- §4 A1 contract-delta → Tasks 3, 5. A2 un-updated caller (typecheck) → Task 6. A3 side-effect → Task 5. A4 coverage-gap + escalation → Task 7. ✅
- §5 regression probes + grounded admission → Tasks 9, 10. ✅
- §6 merge locks → Task 10 (tests for tamper-ignored, breaking-preserved, ungrounded-dropped). ✅
- §7 testing (fixture, per-detector, merge grounding, schema, golden, sample) → Tasks 1, 4–11. ✅
- §8 open items: consumer cap = 5 (Task 9); base-project scope = changed files only (Task 2, noted best-effort → medium confidence); diagnostic scoping = whole head project (Task 6 — acceptable for fixture/typical repos; large-repo scoping is a documented follow-up).

**Placeholder scan:** No TBD/TODO; every code step shows complete code; fixture file contents are literal. The only heuristic explicitly flagged as such is the `test-removed` substring match (Task 7) — intentional and labelled.

**Type consistency:** `detectFindings`/`detectContractDeltas`/`detectSideEffects`/`detectUnupdatedCallers`/`detectCoverageGaps`/`escalateCoverage` names consistent across Tasks 5–8. `regressionProbes(changeset, {cap})` signature consistent between Task 9 (definition) and Task 10 (consumer). `Finding` field set identical between Task 1 (types/schema), the detectors, and merge. `loadBaseProject(repo, base, relPaths)` and `gitShowFile(repo, ref, relPath)` consistent between Tasks 2, 5, 7. `finalChanges` / `changeset` object edit in Task 8 matches the real `assemble.mjs` variable names.

**Deviation logged:** `findings` is schema-optional (not `required`) and `risks[]` is retained — both to keep existing hand-written changeset literals and the UI working within this sub-project; noted in Global Constraints.
