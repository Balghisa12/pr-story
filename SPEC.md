# pr-walkthrough — Design Brief

This document is the full context transferred from the planning session. It is the source of
truth for the project. Read it before building.

---

## 1. Vision

Traditional code review shows *what characters changed*. This tool shows *what the change
means*: what it does, why it exists, and what it affects across the codebase. The reviewer
should understand the **whole goal** of a PR and the **correlations between changes**, instead
of guessing what each diff does.

Two front doors:
- **Hosted demo** (static, sample data) — "try the experience instantly," no install.
- **Claude Code plugin** — runs real analysis on the user's own PRs.

---

## 2. Core concepts

**Change unit** — the navigation unit is a meaningful change (a function, signature, class,
export, migration), NOT a raw diff hunk. Each change unit is one stop in the walkthrough.

**Change type** (drives the color coding: amber / cyan / violet):
- `primary` — the actual intent of the PR.
- `derived` — a mechanical consequence of a primary change (e.g. a call site updated because a
  signature changed).
- `inferred` — a change with no stated reason; the "why" is AI-inferred and must be labeled as
  unverified.

**Causal graph among changes** — the crown jewel. Within one PR, changes cause other changes.
We compute edges like `C1 (signature change) → C3, C4, C5 (call-site updates)`. This lets the
UI separate primary changes from their ripples and order the walkthrough as a story (primary
first, then consequences) rather than file-by-file.

**Why-source tiers** (trust matters — never invent motives):
- `pr` — from the PR description.
- `commit` — from the commit message.
- `causal` — deterministically traced from the causing change (most reliable for derived).
- `inferred` — LLM guess; label clearly, ask the reviewer to verify.

**Blast radius / reachability** — per change: transitive callers, affected tests, and which
**entry points** (HTTP routes, jobs, CLI commands) it is reachable from. "Reachable from
`POST /checkout`" is the bridge from a low-level change to a user-facing feature.

**App Model** — a cached, mostly-deterministic model of what the app does: entry-point
inventory, feature clusters, per-symbol facts, and short LLM-generated "role" summaries per
file (the one non-deterministic field). Built once, refreshed incrementally.

**Human-in-the-loop posting** — the tool never auto-posts. The reviewer approves findings in
the UI, then comments are posted to the PR.

---

## 3. The `changeset.json` contract (MOST IMPORTANT)

This is the exact shape the UI (`pr-walkthrough.jsx`) already consumes. The analyzer must emit
this. Deterministic fields come from static analysis; only `why` (for primary/inferred) and
file `role` come from the LLM.

```jsonc
{
  "pr": { "number": 482, "title": "...", "branch": "...", "description": "..." },

  // structural file graph (for the mini-graph)
  "graph": {
    "nodes": [{ "id": "payment", "label": "payment.ts", "kind": "service" }],
    "edges": [["checkout", "payment"], ["payment", "db"]]
  },

  // per-file model (for the file inspector drawer)
  "files": {
    "payment": {
      "name": "payment.ts",
      "path": "src/services/payment.ts",
      "kind": "service",              // entry|route|job|service|db|test|migration
      "role": "Core payment orchestration...",   // LLM-generated, cached
      "lines": [{ "range": "9-15", "changeId": "C1", "note": "key param + dedup guard" }],
      "calls": ["db"],               // outbound file ids
      "calledBy": ["checkout", "retryJob", "tests"],  // inbound file ids
      "changes": ["C1", "C2", "C8"], // change ids touching this file
      "reach": ["checkout", "payment", "db"]  // entry points only: reachability chain
    }
  },

  // ordered change units (primary first, then consequences)
  "changes": [
    {
      "id": "C1",
      "symbol": "processPayment()",
      "file": "src/services/payment.ts",
      "kind": "signature",           // signature|new|callsite|test|migration|refactor
      "type": "primary",             // primary|derived|inferred
      "parent": null,                // change id that caused this (for derived)
      "whySource": "pr",             // pr|commit|causal|inferred
      "why": "Retried checkout requests re-ran the charge...",
      "diff": [{ "t": "ctx", "text": "...", "n": 9 }],  // t: ctx|add|del, n: line number
      "callSites": [
        { "where": "checkoutHandler", "file": "src/routes/checkout.ts:31",
          "snippet": [{ "t": "add", "text": "..." }] }
      ],
      "impacted": ["src/routes/checkout.ts"],   // file paths touched downstream
      "entryPoints": ["POST /checkout"],        // reachable-from
      "relates": ["C3", "C4", "C5"],            // correlated change ids (clickable)
      "focus": "payment",            // file id the mini-graph centers on
      "nodes": ["payment", "checkout"],  // file ids to highlight for this change
      "edges": [["checkout", "payment"]] // edges to highlight for this change
    }
  ]
}
```

Notes:
- File ids are short stable keys (e.g. `payment`, `checkout`); `PATH_TO_ID` maps full paths to
  ids. Both directions of the graph (`calls` / `calledBy`) come from one ts-morph pass.
- Deterministic: everything except `files[].role` and `changes[].why` (when `whySource` is
  `pr`/`inferred`). `causal` and `commit` whys are also deterministic-ish (traced/quoted).

---

## 4. Architecture

**Claude Code = the engine. A local web app = the visuals.** A plugin can't render a React app
in the terminal, so the plugin *launches* the UI.

Flow of `/pr-walkthrough:review`:
1. Skill runs `scripts/analyze.mjs` → deterministic `changeset.json` (change units, causal
   graph, blast radius, call sites, reachability).
2. Claude (the user's own session) fills in `why` narration + file `role` summaries → merges
   into `changeset.json`. No separate API key needed.
3. Skill runs `scripts/serve.mjs` → local web server serves `ui/` + `changeset.json`, opens
   browser.
4. Reviewer steps through, approves comments.
5. Approved comments posted to the PR via the GitHub integration (Octokit) / `gh` CLI.

**Analysis layer:** ts-morph for the TS compiler API. Optionally lean on the official
`typescript-lsp` plugin (find-references, call hierarchy) as a dependency. TS gotchas to
handle: barrel files (`index.ts` re-exports inflate the graph — collapse/special-case them),
structural typing, dynamic imports, DI/decorators. Use tsserver/ts-morph, not raw AST matching.

**Standalone reuse:** the same review logic can run headlessly via the Claude Agent SDK, which
loads skills from the filesystem (`settingSources: ['user','project']`, `cwd` at the repo).
That's the path to a future hosted backend (Phase beyond this repo).

---

## 5. UI (already prototyped in `pr-walkthrough.jsx`)

Three-column walkthrough:
- **Left — causal spine:** change units ordered by cause; primary changes are anchors, derived
  ones indent under their parent. Click or arrow-key to navigate.
- **Center — the code:** full diff with line numbers and surrounding context; a Unified / Split
  (Before | After) toggle; and an expandable "Where it's used" list showing the actual code at
  each call site.
- **Right — explanation:** the "why" with its source tier badge (inferred flagged in violet);
  impact (files touched, reachable-from); a mini-graph that re-centers on the current change
  and highlights its blast radius; and clickable correlated-change chips.
- **File inspector drawer:** clicking any file (graph node, impact chip, or call-site path)
  opens a drawer with the file's role, the lines this PR touches, and its correlations
  (calls / called-by / changed-in) — every item clickable to traverse correlation-to-correlation.

Navigation: `←` / `→` (also `j` / `k`); `Esc` closes the drawer. Design: cool blue-slate dark
theme; mono for code/structure, sans for prose; color encodes change type.

---

## 6. Distribution

One GitHub repo IS both the marketplace and the plugin.

```
pr-walkthrough/                     # the repo = the marketplace
├── .claude-plugin/
│   └── marketplace.json            # catalog (name field = marketplace name)
├── plugins/
│   └── pr-walkthrough/
│       ├── .claude-plugin/plugin.json
│       ├── skills/pr-review/SKILL.md
│       ├── commands/review.md      # /pr-walkthrough:review
│       ├── .mcp.json               # analyzer + PR-poster MCP server
│       ├── scripts/{analyze.mjs,serve.mjs}
│       ├── ui/                      # built React walkthrough
│       └── package.json
├── docs/                           # GitHub Pages public demo (index.html, app.js, .nojekyll)
└── README.md
```

Install (for anyone):
```
/plugin marketplace add YOURNAME/pr-walkthrough
/plugin install pr-walkthrough@pr-walkthrough
```

Public demo: enable GitHub Pages → Deploy from branch `main`, folder `/docs` →
`https://YOURNAME.github.io/pr-walkthrough/`. Validate the plugin with `claude plugin validate .`.

Plugin gotchas: use `${CLAUDE_PLUGIN_ROOT}` for internal paths; no `../` references (install
copies the dir to a cache location); Node must be installed (skill should check and warn).

---

## 7. Phased build plan

- **Phase 1 — Analyzer (START HERE).** `scripts/analyze.mjs`: git diff → `changeset.json`
  matching §3. Include change-unit grouping, causal graph, blast radius, call sites,
  reachability. Skip LLM `why`/`role` for now (leave nulls). Validate on a real past PR.
- **Phase 2 — Skill + MCP + narration.** Wrap analyzer in the skill; Claude fills `why`/`role`;
  expose `analyze_pr`, `get_blast_radius`, `post_review` via `.mcp.json`.
- **Phase 3 — Web UI wired to real data.** Serve `ui/` (from `pr-walkthrough.jsx`) + live
  `changeset.json`; `/pr-walkthrough:review` launches it.
- **Phase 4 — Posting.** Approval gate in the UI → post to GitHub/GitLab (Octokit / gitbeaker).

## 8. Quality bar (evals)

Validate against past PRs that caused real bugs. Targets: majority of surfaced findings are
ones a reviewer would want; low false-positive rate; fast first result. Use the `skill-creator`
plugin's with/without benchmarking once the skill exists.
