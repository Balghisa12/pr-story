# pr-walkthrough

Grounded, visual code review for pull requests. Instead of guessing what a diff does,
it explains **what each change does, why it exists, and what it impacts** — and shows the
**causal links between changes** (one change forces others).

## Before doing any build work

**Read `SPEC.md` in full first.** It is the complete design brief transferred from the
planning session: vision, core concepts, the `changeset.json` data contract, architecture,
distribution model, and the phased build plan. Do not start coding until you've read it.

## Stack & conventions

- Language: **TypeScript first** (Go planned later). Node 20+.
- Analyzer uses **ts-morph** (TS compiler API) for accurate references — NOT tree-sitter,
  because we need the type system to resolve re-exports, barrel files, and structural types.
- UI is **React**, already prototyped in `pr-walkthrough.jsx` (uses lucide-react; styling is
  plain CSS injected via a `<style>` tag, not Tailwind).
- Package manager: npm. Conventional commits (`feat:`, `fix:`, `refactor:`).
- Prefer named exports. Keep changes targeted; read existing code before editing.

## What already exists (do not rebuild from scratch)

- `pr-walkthrough.jsx` — the working UI mockup with hardcoded sample data. Its data shapes
  ARE the `changeset.json` contract (see SPEC.md). Reuse it as the UI; swap sample data for
  real data loaded at runtime.
- `site/` — static build of the mockup for the public demo (GitHub Pages front door).
- Draft plugin manifests (`marketplace.json`, `plugin.json`) — see SPEC.md for the layout.

## Current status & next task

- Built: UI mockup, static demo site, plugin manifest drafts.
- NOT built: the analyzer. **First task = Phase 1 analyzer** (`scripts/analyze.mjs`): take a
  git diff, emit `changeset.json` matching the exact shape in SPEC.md. Validate against a
  real past PR before moving on.

## Guardrails

- Human-in-the-loop before posting PR comments — never auto-post. See SPEC.md §Posting.
- Inside the plugin, reference files with `${CLAUDE_PLUGIN_ROOT}`; never use `../` paths
  (plugins are copied to a cache dir on install).
- Ask before destructive git operations. Don't commit unless asked.
