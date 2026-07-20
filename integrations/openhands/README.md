# Using pr-walkthrough in OpenHands

pr-walkthrough runs as an npm package, so it works inside an OpenHands sandbox with no build step —
`npx` fetches it (and its deps) on first use. Two ways to wire it in; the microagent alone is enough.

## Option A — microagent only (simplest)

Copy the microagent into the repository you want reviewed:

```
.openhands/microagents/pr-review.md   ←  integrations/openhands/microagents/pr-review.md
```

Then just tell OpenHands **“walk me through this PR”** (or “review this diff”). The microagent
triggers on those phrases and runs the workflow via `npx -y pr-walkthrough …` (analyze → narrate →
merge → serve), then hands you the walkthrough URL on a forwarded port.

Requires Node 20+ and `npm`/`npx` available in the sandbox (the default OpenHands runtime has them).

## Option B — also register the MCP server (first-class tools)

If you want the agent to call the analyzer as MCP tools (`analyze_pr`, `get_blast_radius`) rather
than via the CLI, add a stdio MCP server in OpenHands **Settings → MCP**, or in `config.toml`:

```toml
[mcp]
stdio_servers = [
  { name = "pr-walkthrough", command = "npx", args = ["-y", "pr-walkthrough-mcp"] }
]
```

The server runs **inside the sandbox**, next to your code — required, because the analyzer reads
the repo's files on disk (a hosted SHTTP/SSE server can't see your local checkout). Use the
microagent (Option A) alongside it for the narration/merge/serve steps.

## What you get
A guided, chaptered walkthrough of the PR: what each change does and why, its blast radius, provable
`findings` (contract breaks, stale callers, coverage gaps), and behavioural-regression analysis —
grouped into intent chapters and per-file logical blocks. See the repo README for the full picture.

## Limitations
- TypeScript/JavaScript repos (needs a `tsconfig.json`); other files are skipped for now.
- Review is read-only — it never posts PR comments.
