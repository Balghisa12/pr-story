# Analysis & Codebase Side-Effects — Design

**Date:** 2026-07-16
**Status:** Approved (brainstorming); pending implementation plan
**Scope:** Sub-project #1 of a three-part "make the review better" effort. Adds deterministic
impact findings + LLM-inferred behavioural-regression findings to the analyzer/narration
pipeline. Prompts (sub-project #2) and UI/UX (sub-project #3) are separate specs.
**Predecessor:** `2026-07-14-pr-walkthrough-plugin-design.md` (whole-plugin design).

This document turns the brainstorming session of 2026-07-16 into an implementation-ready
engineering design. Where it disagrees with older docs, this doc wins for its scope.

---

## 0. Motivation & decisions

### The problem

The current review reads plausibly but (a) can miss real risks a change introduces across the
codebase, and (b) mixes provable facts with model guesses so the reader can't tell what to
trust. Today the only "risk" signal is `change.risks[]` / `change.apiImpact`, both **LLM-inferred**
— the model decides whether something is breaking or risky, which is exactly where hallucination
and missed cases hurt most.

### The goal (in the user's words)

> "Detect outside behaviour changes or unwanted API behaviour or regression using LLM and
> codebase — that's the whole goal of the skill."
> "Checking the behaviour of the API is consistent to what we have is important; if we change
> something we need to mark it and identify it."

### Decisions locked during brainstorming

| Decision | Choice | Rationale |
|---|---|---|
| Where findings live | **New top-level `findings[]` array** | Clean trust boundary: analyzer-owned, LLM cannot fabricate/drop |
| Which signals | **All four: contract-delta, un-updated caller, side-effect, coverage-gap** | Each is a distinct facet of "impact of a change"; contract-delta is the spine |
| Ambiguity policy | **Emit with `confidence` tier + mandatory evidence** | Matches "misses real risks" concern while staying grounded; low-confidence framed as "worth checking" |
| Two tiers | **Tier A deterministic (analyzer) + Tier B LLM-inferred (narration)** | Deterministic proves what's provable and maps the territory; LLM reasons over that map for semantic regressions |
| API-contract consistency | **Contract-delta runs on *every* touched export; nothing moves silently** | "If we change something we mark it" — identical fingerprints = provably unchanged |
| `apiImpact.breaking` | **Set deterministically by contract-delta**, LLM writes only `text` | The BREAKING badge becomes backed by a signature diff, not a hunch |
| Base comparison | **Load a second ts-morph `Project` on the base revision** | Only honest way to diff resolved types before/after; ~2× memory accepted |
| Tier B cost | **Token-heavy consumer-source reading accepted for now**, capped + logged | Optimisation deferred to a later pass |

### Non-goals (this sub-project)

- **No semantic-correctness claims.** We never assert "this logic is wrong" as a deterministic
  fact. Semantic judgment is Tier B (inferred, grounded, clearly marked) or the human.
- **No test execution.** The analyzer is static; tests are used as an *oracle by presence/
  reference*, never run.
- **No prompt-engineering depth.** Only the minimal narration instructions to populate the new
  fields. Rich reviewer-voice prompting is sub-project #2.
- **No UI beyond demo data.** The UI reading-path for findings is sub-project #3; here we only
  ensure the sample changeset carries findings so nothing breaks.

---

## 1. The two-tier model

Two producers write into **one** `findings[]`:

- **Tier A — deterministic**, produced by the analyzer (`scripts/analyzer/findings.mjs`). Proven
  from the ts-morph program + diff. Un-hallucinable. `source: 'deterministic'`.
- **Tier B — LLM-inferred**, produced by the narration step (in the user's own session, driven
  by `SKILL.md`) and admitted by `merge-narration.mjs` only if grounded. `source: 'inferred'`.

**The interlock:** Tier A proves *what moved* (contract deltas, side-effects) and the graph says
*who is downstream* (blast radius) → the analyzer packages that as a **regression probe** → the
LLM reasons *whether downstream behaviour regresses*, citing the real consumer code → merge
enforces *that it cited code it was actually shown*. Deterministic proof and LLM judgment each do
what only they can; both are grounded in clickable evidence.

---

## 2. Data model (contract additions)

Added to `schema/types.ts` and mirrored in `schema/changeset.schema.json`.

```ts
export type FindingKind =
  | 'contract-delta'     // return-type / nullability / param / enum / thrown-error change at an export
  | 'unupdated-caller'   // resolved call site of a changed signature this PR did NOT update
  | 'side-effect'        // change touches module state, env, I/O, or added/removed throw
  | 'coverage-gap'       // changed symbol never had, or lost, a referencing test in this PR
  | 'behavioural-regression'; // LLM-inferred unwanted/regressed behaviour in a downstream consumer

export type FindingSource = 'deterministic' | 'inferred';
export type Confidence = 'high' | 'medium' | 'low';

export interface Evidence {
  file: string;          // path; MAY be outside the diff (that is the point)
  line: number;          // 1-based, head revision
  snippet: DiffLine[];   // reuses existing DiffLine shape → CodeView renders it unchanged
}

export type FindingDetail =
  | { kind: 'contract-delta'; was: string; now: string; breaking: boolean }
  | { kind: 'unupdated-caller'; expected: string; actual: string }
  | { kind: 'side-effect'; category: 'module-state'|'env'|'io'|'throw'; direction: 'added'|'removed'|'modified' }
  | { kind: 'coverage-gap'; state: 'never-tested'|'test-removed' }
  | { kind: 'behavioural-regression' };  // no structured facts — prose in `explanation`

export interface Finding {
  id: string;                    // 'F1', 'F2', … stable within a changeset
  kind: FindingKind;
  source: FindingSource;
  changeId: string;              // → change.id that caused it
  node: string;                  // → graph.nodes[].id / files key it lands on
  severity: RiskSeverity;        // reuse existing 'high'|'medium'|'low'
  confidence: Confidence;        // orthogonal to severity; drives UI framing
  title: string;                 // terse deterministic label
  evidence: Evidence[];          // ALWAYS ≥1 — a finding without evidence is not emitted
  detail: FindingDetail;
  explanation?: string | null;   // the ONLY LLM-writable field on a deterministic finding
}

export interface Changeset {
  // …existing…
  findings: Finding[];           // NEW, top-level; minItems 0
}
```

**Schema enforcement (the grounding guarantee, mechanised):**
- `findings` required (may be empty); each `evidence` has `minItems: 1`.
- `kind`, `source`, `confidence`, `severity`, and every `detail.category`/`state` are locked enums.
- A `discriminator`-style `oneOf` on `detail.kind` matching `Finding.kind`.
- An LLM-tampered changeset (fabricated finding, flipped enum, missing evidence) **fails
  validation** in `merge-narration.mjs`'s re-validate step.

**Deliberate model choices:**
1. `evidence` mandatory & ≥1 — no finding can exist without a `file:line` a human can click.
2. `confidence` separate from `severity` — a stale caller can be high-severity (will crash) yet
   medium-confidence (resolved through an interface).
3. `explanation` is the sole LLM-writable field on Tier A, nullable, mirroring existing
   `why`/`role` — so the merge lock is a one-field allowance, easy to enforce and test.

### Relationship to existing fields

- `change.apiImpact.breaking` becomes **derived from the A1 contract-delta finding**, not inferred.
  The LLM writes only `apiImpact.text`.
- The old LLM-inferred `change.risks[]` is **superseded** by Tier-B `behavioural-regression`
  findings (grounded + evidence-required). `risks[]` may be kept as a deprecated read alias for
  one release or removed; implementation plan decides. Default: remove and migrate the UI in
  sub-project #3.

---

## 3. Architecture & placement

- **New module `scripts/analyzer/findings.mjs`** — exports `detectFindings(ctx)` returning
  `{ findings: Finding[], regressionProbes: RegressionProbe[] }`. Runs *inside*
  `assembleChangeset` after the graph is built (it already holds the ts-morph project, `graph`,
  `changes`, `reach`). Each detector is a small pure, independently-testable function:
  `detectContractDeltas`, `detectUnupdatedCallers`, `detectSideEffects`, `detectCoverageGaps`.
- **Base-revision project** — a helper `loadBaseProject(repo, base, changedPaths)` builds a second
  ts-morph `Project` from `git show <base>:<path>` for the changed files (+ their direct type
  deps). Used by contract-delta and un-updated-caller for before/after comparison.
- **`assemble.mjs`** — one addition: `const { findings, regressionProbes } = detectFindings(ctx)`;
  `changeset.findings = findings`; validate. `regressionProbes` is NOT in the final contract — it
  flows to the narration brief only.
- **`narration-brief.mjs`** — emits the `regressionProbes` section (see §5) so the LLM knows
  exactly which changes/consumers to reason about.
- **`merge-narration.mjs`** — attaches Tier-A `explanation`s (locked one-field), admits grounded
  Tier-B findings, sets `apiImpact.text` (not `breaking`), re-validates.
- **Everything else carries the richer changeset unchanged** — `analyze.mjs` CLI, MCP `analyzePr`,
  serve. `findings[]` is written once by these two producers and is read-only downstream.

```
git diff ─▶ change units ─▶ graph/reach ─▶ detectFindings() ──┬─▶ findings[] (Tier A) ─▶ changeset
                                              │                └─▶ regressionProbes[] ─▶ narration brief
                                              ▼
                            (SKILL.md narration, LLM, in-session)
                                              │  reads probes + consumer source
                                              ▼
                        merge-narration ─▶ Tier-A explanations + grounded Tier-B findings ─▶ changeset′
```

---

## 4. Tier A detectors (deterministic)

### A1. Contract-delta — centerpiece; runs on every touched exported symbol
- **Input:** each changed symbol that is `export`ed.
- **Method:** build a **contract fingerprint** `{ params:(name,type,optional)[], returnType,
  thrownTypes, enumMembers }` at base (from the base project) and head; diff field-by-field.
- **`breaking` rule (deterministic):** breaking = removed/renamed param · added *required* param ·
  narrowed param type · removed enum member · added thrown type · incompatible return type.
  Non-breaking-but-marked = added *optional* param · widened return · added enum member.
- **Confidence:** `high` when both fingerprints fully resolve; `medium` when a side is `any`/
  unresolved.
- **Output:** a `contract-delta` finding with `detail.was`/`detail.now`/`detail.breaking`;
  identical fingerprints emit nothing (silence = provably unchanged). Sets `change.apiImpact.breaking`.

### A2. Un-updated caller — the "provable bug"; typecheck-backed
- **Method:** after a signature contract-delta, collect the symbol's references
  (`findReferencesAsNodes`) in files **not in this PR's diff**. For each, compare
  `getPreEmitDiagnostics()` at head vs base: a **new** error at that call site is a bug the PR
  introduced. Scoped to files reachable from changed symbols (perf).
- **Confidence:** `high` if a real diagnostic fires; `medium` if the arity/type mismatch is
  structurally visible but no diagnostic (resolved through `any`/interface). `low` candidates are
  NOT asserted — they are folded into a Tier-B regression probe instead.
- **Detail:** `expected` (new signature) / `actual` (call-site form). **Evidence:** call-site line
  + diagnostic message.

### A3. Side-effect — AST over touched line ranges
- **Method:** inspect only nodes inside a change's touched ranges; classify:
  - `module-state` — assignment/mutation whose target symbol resolves to a module-level or
    imported binding (not a local/param).
  - `env` — property access on `process.env` or a known config accessor.
  - `io` — `CallExpression` whose callee symbol resolves to a known I/O module (`node:fs`,
    `node:http`, `fetch`, db client, `console`).
  - `throw` — `direction` from diff hunks (added/removed `ThrowStatement`).
- **Confidence:** `high` when the target/callee symbol resolves cleanly; `medium`/`low` when only
  the syntactic shape matches (barrel re-export, dynamic index).
- **Also an input to Tier B:** a new side-effect on a widely-reached symbol becomes a probe.

### A4. Coverage-gap
- changed symbol has **zero referencing tests** → `never-tested`; a referencing test file was
  **deleted in this PR** → `test-removed`.
- Severity `low` **alone**; **escalated** (severity bumped, title notes it) when it coincides with
  an A1/A3 finding on the same symbol — "behaviour changed *and* untested," the high-value join.

---

## 5. Tier B — LLM-inferred behavioural regression

### Regression probes (analyzer → narration brief)
`detectFindings` emits `regressionProbes[]`, each:
```ts
interface RegressionProbe {
  changeId: string;
  symbol: string;
  contractDelta?: { was: string; now: string; breaking: boolean };
  sideEffects?: { category: string; direction: string }[];
  consumerFiles: string[];   // deterministic blast radius from the graph — the "map"
}
```
Probes are generated for changes that have a contract-delta or a side-effect **and** at least one
downstream consumer. `consumerFiles` is capped at top-N by reachability (N configurable; default
covered in the plan); truncation is `log`-ged, never silent.

### Narration step (Tier B author, `SKILL.md`)
For each probe the LLM reads the change + delta + **the actual source of `consumerFiles`** and
answers one focused question: *does this change cause unwanted or regressed behaviour, and exactly
where?* It returns entries in `narration.json`:
```jsonc
"regressions": [{
  "probeChangeId": "C3",
  "node": "retryJob",
  "severity": "high",
  "title": "Unbounded retry loop",
  "evidence": [{ "file": "src/jobs/retry.ts", "line": 42, "snippet": [...] }],
  "explanation": "The retry ceiling was removed, so a permanently-failing job re-enqueues forever."
}]
```

### Merge admission (grounding enforcement, `merge-narration.mjs`)
For each `regressions[]` entry, admit **only if**: (a) `probeChangeId` matches a real emitted
probe, (b) every `evidence.file` is one of *that probe's* `consumerFiles` (the model cannot cite
code it was never shown), (c) ≥1 evidence. Pass → assign `Fn` id, `kind:'behavioural-regression'`,
`source:'inferred'`, append to `findings[]`. Fail → **drop and `log`**, never silently trust.

---

## 6. Merge & grounding summary (`merge-narration.mjs`)

- **Tier A is immutable.** `narration.findingExplanations: { F1: "prose" }` attaches `explanation`
  **by id, that field only**. Attempts to change `severity`/`confidence`/`detail`/`evidence` or
  delete a finding are ignored.
- **`apiImpact.breaking` is analyzer-owned;** merge sets only `apiImpact.text`.
- **Tier B admitted only if grounded** (§5).
- **Re-validate** the whole changeset against the extended schema at the end (existing pattern).

This reuses the causal-`why` protection shape already in the codebase — a known, tested mechanism,
not a new trust system.

---

## 7. Testing

Follows existing vitest + fixture conventions; existing 92 tests stay green (additions are new
optional/appended fields).

- **Fixture repo `fixtures/findings-app/`** with a base and head revision containing:
  a signature change with one updated + one stale caller (A2); a return-type widening and a param
  removal (A1 non-breaking + breaking); a function that starts mutating module state (A3); a symbol
  whose referencing test was deleted (A4); a behaviour-changed-but-untested symbol (A3+A4 join).
- **Per-detector unit tests** — each detector against the fixture, asserting kind/severity/
  confidence/evidence.
- **Contract-fingerprint tests** — base-vs-head diffing in isolation (pure function).
- **Base-project loader test** — `git show`-backed project builds and resolves types.
- **Merge grounding tests (the important ones):** an LLM narration that (1) tries to flip
  `breaking` → ignored; (2) tries to add a deterministic finding → rejected; (3) cites a file
  outside the probe's `consumerFiles` → dropped; (4) omits evidence → dropped.
- **Schema tests** — `evidence` `minItems:1`; `kind`/`source`/`confidence` enums enforced;
  `detail.kind` matches `Finding.kind`.
- **Golden regeneration** — `fixtures/sample-app.golden.json` gains a `findings` array;
  `ui-src/sample/changeset.sample.ts` gets representative findings (both tiers) for the demo.
- Estimate ~18–22 new tests.

---

## 8. Open items deferred to the implementation plan

- Exact `consumerFiles` cap N and reachability ordering.
- Whether `change.risks[]` is removed now or kept one release as a read alias.
- Base-project scope: changed files only vs changed files + direct type deps (affects A1/A2
  accuracy vs cost).
- Diagnostic scoping strategy for A2 on large repos (which files to typecheck).
