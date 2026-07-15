---
name: pr-review
description: Grounded, visual review of a pull request or working diff. Runs the analyzer to build a changeset (what each change does, why, and its blast radius), then narrates the why/role. Use when the user asks to review, walk through, or explain a PR or diff.
allowed-tools: Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/analyze.mjs *), Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/merge-narration.mjs *), Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/serve.mjs *), mcp__plugin_pr-walkthrough_analyzer__analyze_pr, mcp__plugin_pr-walkthrough_analyzer__get_blast_radius
argument-hint: "[base-ref]"
---

# PR Walkthrough — Review

Build a grounded walkthrough of a change: **what** each change does, **why** it exists, and **what it impacts** — with the causal links between changes.

## Steps

1. **Analyze.** Call the `analyze_pr` MCP tool (or run `node "${CLAUDE_PLUGIN_ROOT}/scripts/analyze.mjs" --repo . --out changeset.json`) for the current repo. Default base is the merge-base against the default branch; pass `base`/`head` if the user specified refs. This writes `changeset.json` with `why` and file `role` left `null`.

2. **Read the ground truth.** Read `changeset.json`, the diff, the PR description (if available), and the commit messages. Understand the whole goal of the change and the causal graph (primary changes and their derived ripples).

3. **Narrate — never invent motives.** Produce a `narration.json` `{ "why": { "<changeId>": { "text": ..., "source": ... }, ... }, "roles": { "<fileId>": ... } }` following the trust hierarchy:
   - **`causal`** (derived changes): already traced by the analyzer — **do not touch these**. The merge step ignores any narration for them.
   - **`commit`**: quote the commit message when it explains a primary change.
   - **`pr`**: use the PR description when it explains a primary change.
   - **`inferred`**: only when there is no stated reason. Write it as an explicit guess and **label it unverified** ("Likely … — verify."). The merge step forces `whySource: "inferred"` for any `inferred` change, so never dress an inferred guess up as `pr`/`commit`.
   Also write a short one-line `role` per touched file.

4. **Merge + validate.** Run `node "${CLAUDE_PLUGIN_ROOT}/scripts/merge-narration.mjs" changeset.json narration.json changeset.json` (see the script's CLI). This applies the narration — **protecting deterministic `causal` traces (never overwritten) and keeping every `inferred` change labeled `inferred`** — and re-validates against the contract.

5. **Blast radius on demand.** Use the `get_blast_radius` MCP tool to answer "what does change X touch / what is it reachable from" while walking the reviewer through the change.

6. **Launch the walkthrough.** Start the local UI over the enriched changeset:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/serve.mjs" --changeset changeset.json --open

   This serves the built UI (`${CLAUDE_PLUGIN_ROOT}/ui`) and `changeset.json`, and opens the browser. It runs until stopped (Ctrl-C). If the UI hasn't been built yet in a dev checkout, run `npm run build` first.

## Guardrails

- Never state a motive you cannot ground in the diff, a commit, the PR text, or a causal trace. Uncertain → `inferred`, labeled unverified.
- Posting comments to the PR is **human-in-the-loop** and is not enabled here (Phase 4). The `post_review` tool only previews.
- Check Node is available (`node --version`); warn if not (the analyzer requires Node 20+).
