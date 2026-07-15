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
