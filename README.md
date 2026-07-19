# pr-walkthrough

**Grounded, visual code review for pull requests.** Instead of guessing what a diff does, it explains — from the actual type-resolved code, not a hunch — **what each change does, why it exists, and what it impacts**, groups the changes into a guided **chaptered narrative** so a big PR reads like a book, and surfaces **provable risks** (stale callers, contract breaks, untested behaviour) with clickable evidence.

It runs as a [Claude Code](https://claude.com/claude-code) plugin: a deterministic analyzer builds the structure, your own Claude session narrates the *why*, and a local web app renders the walkthrough.

---

## Why it's different

Most AI review reads a diff and free-associates. pr-walkthrough separates **what's provable** from **what's judgment**, and never lets the model fake the former:

- **Deterministic analysis (can't be hallucinated).** A [ts-morph](https://ts-morph.com) pass resolves the real type graph to compute change units, the **causal graph** (a signature change → the call sites it forces), the **blast radius** (which files a change actually reaches), and a `findings[]` layer of provable facts — contract deltas, **un-updated callers** (a stale call site that no longer type-checks), side-effects, and coverage gaps — each carrying `file:line` evidence.
- **Grounded narration (clearly labelled).** Your Claude session writes a human `why` for each change and a `role` for each file, plus an evidence-grounded behavioural-regression analysis. Every claim is tied to code the model was actually shown; the merge step *validates and locks* it against the deterministic structure, so the model can explain a finding but never invent, drop, or downgrade one.
- **A guided reading path.** Changes are grouped **by intent** into 3–7 chapters (causal clusters never split), ordered risk-weighted-narrative, and rendered as a minimalist table of contents — so a 40-file PR is a handful of chapters, not a wall.

---

## What you get

Open the walkthrough and you see three panels plus a PR overview:

- **Overview** — a plain-language summary of what the PR does and its biggest risk.
- **Chapters spine** — the changes as a collapsible, book-like TOC; the current chapter expands to its changes in causal order; a red dot marks a high-risk chapter.
- **Diff** — the change's code, with the exact touched lines spotlighted.
- **Explanation** — the `why` (tagged by source: PR / commit / causal / inferred), API-impact (a **BREAKING** badge backed by a real signature diff), behavioural risks (rendered red on a blast-radius graph), an advisory suggestion, and the impacted files you can click to see the effect there.

---

## Requirements

- **Node 20+**
- A **TypeScript/JavaScript** target repo with a `tsconfig.json` (the analyzer is TS-first; files outside the tsconfig or non-TS are skipped).
- **git**, and **[`gh`](https://cli.github.com)** (authenticated) if you want to review a PR by number/URL.
- Claude Code, to run it as a plugin.

---

## Install & use

### From the marketplace (recommended)

```
/plugin marketplace add Balghisa12/pr-story
/plugin install pr-walkthrough@pr-walkthrough
```

That's it. On the **first session after install**, a SessionStart hook installs the analyzer's
runtime dependencies (`ts-morph`, the MCP SDK, …) into the plugin's data dir — a one-time
~30-second step that needs `npm` on your PATH; every session after is instant. The built
walkthrough UI ships with the plugin, so nothing else to build. Requires Node 20+ and `npm`.

### From a local clone (for development)

```bash
git clone git@github.com:Balghisa12/pr-story.git
cd pr-story
npm install
npm run build          # builds the walkthrough UI into ui/
```

Then load it in Claude Code, either way:

**A. Per session (dev-plugin):** `claude --plugin-dir /path/to/pr-story`
**B. Every session (skills-dir symlink):** `ln -s /path/to/pr-story ~/.claude/skills/pr-walkthrough`

Either way, from inside any repository you want to review:

```
/pr-walkthrough:review              # review the current working diff
/pr-walkthrough:review origin/main  # review vs a specific base ref
```

…or just ask Claude to *"review this PR"* / *"walk me through this diff"*. Claude will analyze the diff, write the narration, merge + validate it, and open the walkthrough in your browser.

### Reviewing a specific PR

From a **local clone** of the PR's repo (with `gh` authenticated), give Claude a PR number, branch, or GitHub URL — it checks it out and reviews exactly that PR's changes:

```
review PR #482
review https://github.com/owner/repo/pull/482
```

(A diff or URL alone isn't enough — the ts-morph analysis needs the full checked-out source + `node_modules`.)

---

## Use it without the plugin (CLI)

The analyzer and server are plain Node scripts:

```bash
# 1. Analyze a repo's working diff → changeset.json
npm run analyze -- --repo /path/to/target-repo --out changeset.json
#    (optional) --base <ref> --head <ref> --pr <number>

# 2. Narrate: the analyzer prints a grounded "narration brief" telling you exactly
#    which changes need a why, which are API/risk candidates, and how to chapter them.
#    Write narration.json, then merge it in (validates + locks against the contract):
node scripts/merge-narration.mjs changeset.json narration.json changeset.json

# 3. Serve the walkthrough (prints a local URL; --open launches your browser)
node scripts/serve.mjs --changeset changeset.json --open
```

`changeset.json` conforms to a locked JSON Schema (`schema/changeset.schema.json`); `merge-narration.mjs` re-validates on every merge, so malformed or ungrounded narration is rejected rather than shown.

---

## How it works

```
git diff ─▶ ts-morph analyzer ─▶ changeset.json ─▶ your Claude session ─▶ merge + validate ─▶ web walkthrough
             (deterministic)      (locked schema)     (narration: why,       (locks grounding)   (localhost:4173)
                                                        roles, chapters,
                                                        grounded regressions)
```

- **Analyzer** (`scripts/analyze.mjs`, `scripts/analyzer/*`) — deterministic; emits `changeset.json`.
- **MCP server** (`scripts/mcp-server.mjs`) — exposes `analyze_pr` / `get_blast_radius` to Claude (`post_review` is dry-run only; posting is not enabled).
- **Narration** — driven by `skills/pr-review/SKILL.md`, written in your own session so it's grounded in the real PR/commits.
- **Merge** (`scripts/merge-narration.mjs`) — applies narration, protecting deterministic facts and the causal trust hierarchy, then re-validates.
- **UI** (`ui-src/`, React + Vite) — renders the changeset; served by `scripts/serve.mjs`.

---

## Development

```bash
npm test                 # vitest suite (140 tests)
npm run test:watch
npm run analyze -- --repo <path>
npm run serve
npm run mcp              # MCP server on stdio
npm run plugin:validate  # validate plugin manifests (claude plugin validate . --strict)
npm run dev              # Vite dev server for the UI
npm run build:demo       # build the static demo into docs/
```

Design and implementation notes live in `docs/superpowers/specs/` and `docs/superpowers/plans/`; the data contract is `SPEC.md` + `schema/`.

---

## Status

**Working:** the analyzer, `findings[]` (contract deltas, un-updated callers, side-effects, coverage gaps), grounded behavioural-regression narration, chaptered narrative + logical blocks, and the local web walkthrough — end-to-end, installable **from the marketplace** (SessionStart hook bootstraps deps into the plugin data dir) or from a local clone.

**Pending:**
- **Posting to GitHub** — comment posting is designed but not enabled; review is always human-in-the-loop and never auto-posts.

## Guardrails

Human-in-the-loop before any PR comment — it never auto-posts. The analyzer only reads your code; narration is written in your own session.
