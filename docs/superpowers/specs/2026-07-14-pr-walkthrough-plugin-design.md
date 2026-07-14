# pr-walkthrough — Implementation Design

**Date:** 2026-07-14
**Status:** Approved (brainstorming); pending implementation plan
**Source brief:** `SPEC.md` (design brief from planning session)
**Scope:** Whole plugin, all four phases, structured as separable phase-modules.

This document turns the `SPEC.md` design brief into an implementation-ready engineering
design. Where this doc and `SPEC.md` disagree, this doc wins (it reflects decisions made after
inspecting the actual repo state). Implementation is expected to be carried out by a later
session (Opus).

---

## 0. Context & decisions

### Repo reality at design time

The repo contained only `LICENSE`, `README.md`, `CLAUDE.md`, and `SPEC.md`. The artifacts
`SPEC.md`/`CLAUDE.md` describe as "already existing" — `pr-walkthrough.jsx`, `site/`, and the
draft plugin manifests — **do not exist in this repo**. They were produced in the planning
session but never landed here. Consequences:

- There is no UI mockup to reuse and no live consumer to validate the `changeset.json` contract
  against. The contract must be locked explicitly (see §1).
- Rebuilding the UI is in scope (Phase 0), not just wiring it.

### Decisions locked during brainstorming

| Decision | Choice | Rationale |
|---|---|---|
| UI approach | **Rebuild the mockup first (Phase 0), then wire it (Phase 3)** | Re-establishes `changeset.json` as real, testable ground truth before anything consumes it |
| Analyzer depth | **Full deterministic per SPEC** | ts-morph resolves references/call hierarchy/reachability; causal edges derived deterministically |
| Validation target | **Synthetic fixture repo + golden `changeset.json`** | Self-contained, reproducible, part of the test suite |
| Posting scope (Phase 4) | **GitHub only** (gh CLI primary, Octokit fallback) | Primary audience; GitLab deferred |
| Contract lock | **JSON Schema + shared TS types in `schema/`** (addition beyond SPEC) | Prevents analyzer output and UI input from drifting |
| Phase 1 extras | **Commit provenance + deterministic App Model cache included** | Deterministic, cheap, better than inference; reachability needs the entry-point inventory anyway |

### Non-goals (v1)

- Go language support (SPEC defers to later).
- GitLab / Bitbucket posting.
- A hosted backend / Agent SDK path (SPEC marks this "beyond this repo").
- Exhaustive causal rules — v1 ships an extensible rule set, not every possible edge type.

---

## 1. The `changeset.json` contract (locked)

`SPEC.md` §3 is authoritative for field shapes. This design adds a **formal lock** so producer
and consumer cannot drift:

- `schema/changeset.schema.json` — JSON Schema (draft 2020-12) describing the full object.
- `schema/types.ts` — TypeScript types (`Changeset`, `Change`, `FileModel`, `GraphNode`, …),
  exported for the UI to import.

**Enforcement:**
- The analyzer validates its emitted object against the schema before writing; a validation
  failure is a hard error (fail loud, never emit a malformed changeset).
- The UI imports `schema/types.ts` for its props; the Phase 0 sample data is typed against it.
- A test asserts the schema and the TS types describe the same shape (round-trip a sample).

Deterministic vs. non-deterministic fields (unchanged from SPEC): everything is deterministic
**except** `files[].role` and `changes[].why` when `whySource` is `pr`/`inferred`. `causal` and
`commit` whys are deterministic (traced / quoted).

---

## 2. System shape

One repo serves three roles: marketplace, plugin, and public demo.

```
pr-walkthrough/
├── .claude-plugin/
│   └── marketplace.json              # catalog; name field = marketplace name
├── plugins/pr-walkthrough/           # the installable plugin
│   ├── .claude-plugin/plugin.json
│   ├── skills/pr-review/SKILL.md
│   ├── commands/review.md            # /pr-walkthrough:review
│   ├── .mcp.json                     # analyzer + poster MCP server
│   ├── scripts/{analyze.mjs, serve.mjs, mcp-server.mjs}
│   ├── ui/                           # built React app (Vite output, shipped)
│   └── package.json
├── ui-src/                           # React source (dev); builds → plugin ui/ AND docs/
├── schema/
│   ├── changeset.schema.json         # THE contract (JSON Schema)
│   └── types.ts                      # THE contract (TS types)
├── fixtures/
│   ├── sample-app/                   # small TS project with base+head git states
│   └── sample-app.golden.json        # expected changeset (deterministic fields)
├── docs/                             # GitHub Pages demo (UI + baked sample data, .nojekyll)
└── README.md
```

**Plugin gotchas (enforced throughout):** reference internal files with `${CLAUDE_PLUGIN_ROOT}`;
never use `../` paths (install copies the dir to a cache location); the skill checks Node is
present (20+) and warns if not.

**Build order:** Phase 0 → 1 → 2 → 3 → 4. Phase 0 precedes Phase 1 because the UI defines the
contract ground truth.

---

## 3. Phase 0 — UI mockup (contract ground truth)

**Goal:** reconstruct the three-column walkthrough from `SPEC.md` §5 with hardcoded sample data
that exercises every field in the contract.

**Stack:** React + Vite, `lucide-react`, plain CSS injected via a `<style>` tag (no Tailwind).
Cool blue-slate dark theme; mono for code/structure, sans for prose; color encodes change type
(amber = primary, cyan = derived, violet = inferred).

**Components:**

- `App` — three-column layout + drawer; owns state: `currentChangeId`, `drawerFileId`,
  `viewMode` (unified | split). Keyboard: `←`/`→` and `j`/`k` navigate changes; `Esc` closes
  the drawer.
- `CausalSpine` (left) — change units ordered primary-first; `derived` indented under their
  `parent`; color by `type`. Click or arrow-key to select.
- `CodeView` (center) — full diff with line numbers + surrounding context; Unified / Split
  (Before | After) toggle; expandable "Where it's used" list rendering `callSites` (actual code
  at each site).
- `Explanation` (right) — `why` with `whySource` badge (inferred flagged violet); impact
  (`impacted` files + `entryPoints`); `MiniGraph`; clickable `relates` chips.
- `MiniGraph` — **hand-rolled SVG**, BFS-level layout, no external graph library (keeps the
  GitHub Pages demo self-contained and CSP-safe). Re-centers on the current change's `focus`,
  highlights `nodes`/`edges`.
- `FileDrawer` — role, lines this PR touches, and correlations (calls / called-by / changed-in),
  every item clickable to traverse correlation-to-correlation.

**Sample data:** the payment/checkout example from `SPEC.md` §3, expanded so it contains at
least one change of each `type` (primary/derived/inferred), each `whySource`, entry-point
reachability, and a populated drawer. This sample is the seed for `fixtures/sample-app.golden.json`.

**Outputs:** `npm run dev` shows it locally; `npm run build` emits to `plugins/pr-walkthrough/ui/`
(shipped) and to `docs/` (Pages demo with sample data baked in).

---

## 4. Phase 1 — Analyzer

`scripts/analyze.mjs`. **Input:** repo path + base/head refs (default: merge-base of the current
branch against the default branch → `HEAD`). **Output:** `changeset.json` with `why` and `role`
left `null`. Language scope: TypeScript only.

### Pipeline

1. **Diff acquisition** — `git diff --no-color base...head`, parsed into per-file hunks
   (`{ t: ctx|add|del, text, n }`) plus file status (A/M/D/R). Use a small unified-diff parser.
2. **Project load** — ts-morph `Project` from the repo's `tsconfig.json` (type-aware; required
   for resolving re-exports, barrels, structural types).
3. **Change-unit extraction** — map each file's changed line ranges to the enclosing declaration
   (function, method, class, export, interface, type alias, migration). Each becomes a candidate
   change unit. Classify `kind`:
   - `signature` — changed lines intersect the declaration's signature span (name, params,
     return type).
   - `new` — an added declaration.
   - `callsite` — only call expressions changed.
   - `test` / `migration` — by path heuristic (test globs, migration dirs).
   - `refactor` — body-only change.
4. **Structural file graph** — one ts-morph pass yields both directions: `calls` (outbound file
   ids, from resolved imports + symbol references) and `calledBy` (inverse). **Barrel files
   collapsed:** a pure re-export `index.ts` passes through to the real definition so edges don't
   inflate. Short stable ids via `PATH_TO_ID` (filename base; disambiguate collisions with a dir
   prefix). Node `kind` (entry/route/job/service/db/test/migration) from documented path +
   content heuristics.
5. **Causal graph (crown jewel)** — for each `signature` change to symbol S,
   `findReferences(S)`; every referencing location **also in the changed set** becomes a
   `derived` change (`kind: callsite`) with `parent` = the signature change's id and
   `whySource: causal`. Produces edges Cₛᵢg → C_callsite. Additional rules (extensible set):
   new export consumed by a changed call site; type change → its callers. Ordering: `primary`
   changes (not explained by any in-set change) first; `derived` grouped under their parents.
6. **Blast radius / reachability** — transitive callers up the call hierarchy → `impacted`
   files; test files among them → affected tests; walk up until reaching a file classified
   entry/route/job/cli → `entryPoints` (e.g., `POST /checkout`). Route-label extraction is
   framework-specific (express / fastify / Nest decorators) with a generic fallback
   (file/function name) when a label can't be parsed. `files[].reach` holds the reachability
   chain for entry-point files only.
7. **Assemble & validate** — build `graph`, `files{}`, `changes[]`; per change set
   `focus`/`nodes`/`edges` (mini-graph centering + blast highlight) and `relates` (parent +
   siblings + children). Leave `why`/`role` `null`. Validate against the schema before writing.

### Provenance & caching (Phase 1 extras)

- **Commit provenance** — `git blame`/`log` on changed lines attaches the commit message as a
  deterministic `commit` why-source candidate for `primary` changes (preferred over inference).
- **App Model cache** — `.pr-walkthrough/appmodel.json`, keyed by git tree hash, holds the
  deterministic subset (entry-point inventory, file graph, per-symbol facts). Refreshed
  incrementally. File `role` (LLM) is written into this cache in Phase 2.

### `whySource` assignment in Phase 1

- `derived` changes → `whySource: causal`, `why` = traced statement (deterministic).
- `primary` changes with a matching commit message → `whySource: commit`, `why` quoted.
- Everything else → `why: null`, `whySource` unset; Phase 2 fills `pr`/`inferred`.

### Known risks (documented, not hidden)

- **ts-morph performance** on large/monorepo tsconfigs. Mitigation: tsconfig-driven load, a
  `--max-files` guard, and the App Model cache.
- **Entry-point label extraction** is framework-specific — scoped to common patterns with a
  generic fallback.
- **Causal rules** beyond signature→callsite (DI/decorators, dynamic imports) are an extensible
  rule set, not exhaustive in v1.

### Validation

`fixtures/sample-app/` is a small TS app (payment / checkout / db / retryJob / routes / tests /
migration) committed with a base state and a head state (or a stored patch applied in the test).
A vitest test runs `analyze.mjs` against it and asserts deep equality with
`fixtures/sample-app.golden.json` on all deterministic fields (`why`/`role` expected `null`).

---

## 5. Phase 2 — Skill, command, MCP, narration

- **`skills/pr-review/SKILL.md`** + **`commands/review.md`** (`/pr-walkthrough:review`). The
  skill checks Node ≥ 20 and warns if absent.
- **Orchestration:** the command runs `analyze.mjs` → `changeset.json` (nulls); then the user's
  own Claude session reads the changeset + diff + PR/commit text and fills `why` (for `primary`/
  `inferred`) and file `role`, setting `whySource` correctly and **flagging every `inferred`
  why as unverified**. No separate API key — it runs in the user's session.
- **MCP server** (`scripts/mcp-server.mjs`, Node MCP SDK) declared in `.mcp.json`, exposing:
  - `analyze_pr` — run the analyzer, return the changeset path + a summary.
  - `get_blast_radius` — query a symbol's reachability on demand.
  - `post_review` — post approved comments (Phase 4).
- **Narration guardrail** encoded in SKILL.md: never invent motives; trust order
  `causal` > `commit` > `pr` > `inferred`; inferred whys must be labeled unverified.

---

## 6. Phase 3 — Serve & wire

- **`scripts/serve.mjs`** — static server for the built `ui/` + the live `changeset.json` at a
  known route; opens the browser. Also hosts the Phase 4 approval endpoint.
- **UI change** — swap hardcoded sample for `fetch('/changeset.json')`; add loading / empty /
  error states. Components are otherwise unchanged from Phase 0.
- **Build** — Vite build → `plugins/pr-walkthrough/ui/`. The command launches analyze → serve.
- Paths use `${CLAUDE_PLUGIN_ROOT}`; no `../`.

---

## 7. Phase 4 — Posting (GitHub only)

- **Approval gate in the UI:** the reviewer marks findings approved and edits comment text per
  change, then clicks "Post". The UI POSTs the approved set to a `serve.mjs` endpoint.
- **Poster:** maps each approved change to file + line (right side) via diff position, then posts
  PR review comments through `gh` (`gh pr comment` / `gh api`), with an Octokit fallback when
  `gh` is absent (`GH_TOKEN` / `gh auth`).
- **Human-in-the-loop (hard rule):** nothing is posted without explicit UI approval **and** a
  final confirm. A `--dry-run` prints what would be posted. Never auto-post.

---

## 8. Cross-cutting concerns

- **Test runner:** vitest (Vite is already in the stack). Analyzer tested against the fixture
  golden file; UI gets light component tests.
- **CI:** GitHub Actions runs vitest + `claude plugin validate .`.
- **Distribution:** `marketplace.json` + `plugin.json`; install via
  `/plugin marketplace add <owner>/pr-walkthrough` then
  `/plugin install pr-walkthrough@pr-walkthrough`. Public demo: GitHub Pages from `/docs`.
- **Conventions:** Node 20+ ESM, named exports, conventional commits (`feat:`/`fix:`/`refactor:`).

---

## 9. Open questions for implementation

- Exact diff-parser choice (hand-rolled vs. a small dependency like `parse-diff`) — decide at
  implementation time; must produce the `{ t, text, n }` hunk shape.
- Precise set of entry-point framework adapters to ship in v1 (express + fastify + Nest
  proposed; confirm against the fixture app's shape).
- Whether the App Model cache lives per-repo in `.pr-walkthrough/` (proposed) or in a plugin
  cache dir — settle when Phase 1 is built.
