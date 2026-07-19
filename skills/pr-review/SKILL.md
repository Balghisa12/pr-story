---
name: pr-review
description: Grounded, visual review of a pull request or working diff. Runs the analyzer to build a changeset (what each change does, why, and its blast radius), then narrates the why/role. Use when the user asks to review, walk through, or explain a PR or diff.
allowed-tools: Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/pr-checkout.mjs *), Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/analyze.mjs *), Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/merge-narration.mjs *), Bash(node ${CLAUDE_PLUGIN_ROOT}/scripts/serve.mjs *), mcp__plugin_pr-walkthrough_analyzer__analyze_pr, mcp__plugin_pr-walkthrough_analyzer__get_blast_radius
argument-hint: "[base-ref]"
---

# PR Walkthrough — Review

Produce a grounded walkthrough of a change: **what** each change does, **why** it exists, and **what it impacts**, with the causal links between changes.

The analyzer gives you the *structure* (change units, causal graph, blast radius). **The core of this skill is the narration you write: a human-readable `why` for each change and a one-line `role` for each file.** A walkthrough served *without* narration shows empty/placeholder "why" panels and no file roles — it is not useful.

**Do every step below, in order. Do NOT launch the UI (step 5) until narration has been written and merged (steps 3–4).**

## Reviewing a specific PR

If the user gives a **PR number, branch, or GitHub PR URL** and the current directory is a local clone of that repo with `gh` authenticated, check it out first:

    node "${CLAUDE_PLUGIN_ROOT}/scripts/pr-checkout.mjs" . <pr-number | branch | url>

Then continue from step 1 with `--repo .` — the analyzer auto-resolves the base as the merge-base against the default branch, so you get exactly the PR's changes. (Requires `gh auth status` OK; the analyzer reads the repo's source + `node_modules`, so a full local clone is needed — a diff/URL alone is not enough for the ts-morph analysis.)

## Steps (all required, in order)

1. **Analyze.** Run:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/analyze.mjs" --repo . --out changeset.json

   Pass `--base <ref> --head <ref>` if the user named refs (default base = merge-base against the default branch). This writes `changeset.json`. It pre-fills each `primary` change's `why` with the **commit subject as a placeholder** (so every primary change looks identical) and leaves every file `role` `null` — you replace/fill these next.

   The analyzer also prints a **narration brief** — a checklist computed from *this* diff naming the exact changes that need a `why`, the changes to assess for API/behaviour impact, the specific downstream files to check for behavioural risk, and the files needing a `role`. **Use it as your work-list for step 3** (the `analyze_pr` MCP tool returns the same brief in its `guidance` field).

2. **Read the ground truth.** Read `changeset.json` in full, plus the real diff (`git diff <base>..<head>`), the PR description if available, and the commit message(s). Understand the whole goal and the causal graph (primary changes → their derived ripples).

3. **Write `narration.json`.** Create a file of this shape:

       {
         "prSummary": "2–4 sentences: what the PR does + the behaviour change + biggest risk",
         "why":       { "<changeId>": { "text": "…", "source": "pr" | "commit" }, … },
         "roles":     { "<fileId>":  "one line", … },
         "apiImpact": { "<changeId>": { "breaking": true|false, "text": "…" }, … },
         "suggestions": { "<changeId>": "…", … },
         "risks":     { "<changeId>": [ { "node": "<fileId>", "severity": "high"|"medium"|"low", "note": "…" }, … ], … },
         "chapters":  [ { "title": "…", "summary": "…", "changeIds": ["<changeId>", …] }, … ],
         "blocks":    [ { "file": "<path>", "title": "…", "explanation": "…", "changeIds": ["<changeId>", …] }, … ]
       }

   - `prSummary` (recommended): 2–4 sentences shown as the **PR overview** — the first thing the reviewer reads. What the PR does overall, the behaviour change it introduces, and the biggest risk. Ground it in the PR description + the changes.
   - Write a `why` for **every `primary` and every `inferred` change** — do NOT keep the placeholder commit-subject text. One or two sentences: what the change does and *why*, grounded in the diff / PR / commit.
   - `source`: `"pr"` when the PR description explains it, `"commit"` when the commit message does. For **`inferred`** changes write an explicit guess and label it unverified (e.g. "Likely … — verify."); the merge forces `source:"inferred"` regardless, so never dress a guess up as pr/commit.
   - Do **not** write entries for `derived` (`causal`) changes — the analyzer already traced those and the merge ignores narration for them.
   - Write a one-line `role` for **every** file in `changeset.json`'s `files` (what that file is / does in the app). The drawer falls back to a generic kind-based description for any file you omit, so prioritise the files touched by the change and their neighbours with specific, informative roles.
   - `apiImpact` (optional, per change): whether the change alters an **API surface or observable behaviour** — an exported/public signature, an HTTP route or response shape, a job's contract. Set `breaking: true` only when an existing caller/consumer would break. Ground it in the diff plus the change's `kind` (a `signature` change) and `entryPoints` (reachable from a route/job ⇒ user-facing). Omit for changes with no external effect (pure internal refactors, tests).
   - `suggestions` (optional, per change): a short **advisory** "is there a better way to write this" note — simpler/safer/more idiomatic approach, an edge case, a risk. It is an opinion; keep it concrete and it will be shown labeled "advisory". Omit when you have nothing substantive to add — do not pad.
   - `chapters` (recommended for PRs with more than a handful of changes): group the changes into a guided, **book-like** reading order so a big PR doesn't read as a flat wall. See the `## chapters` section of the analyzer's narration brief — it lists the causal **atoms** (a root change + its ripples) you must respect. Group those atoms into **3–7 chapters by intent** (what the work accomplishes, never by file); merge related atoms into one themed chapter. HARD RULES: never split an atom across chapters; every change lands in exactly one chapter (leftovers are auto-collected into a "Housekeeping" chapter, so you needn't list them); `title` = the intent in a few words; `summary` = 1–2 grounded sentences (what + why). Order them as a narrative — the merge step pins the single most-consequential (breaking/high-risk) chapter first and derives each chapter's risk badge, so just tell the story. The merge validates the grouping into an exhaustive, causal-safe partition, so a slip degrades gracefully rather than dropping a change.
   - `blocks` (recommended when a file has several change-units): within each file, group its changes into **logical blocks** — a coherent edit with a short `title` and a 1–2 sentence `explanation` (what the block does). See the `## blocks` section of the narration brief, which lists each file's change-units to group. Every block's changes must be from **one file**; a change belongs to one block; anything you omit is auto-collected into an "Other edits" block for that file. This turns a file's raw symbol rows into explained units in the walkthrough.
   - `risks` (optional, per change): the **behavioural-regression analysis** — does this change break or *silently alter the behaviour* of a function in **another file** that depends on it? Use the change's `impacted` files, the causal graph, and `findReferences`-style reasoning over the diff. For each at-risk downstream file emit `{ node, severity, note }`: `node` is a `files` key / graph-node id; `severity` is `high` (likely breaks or changes behaviour — e.g. a caller that wasn't updated, a changed return/exception contract, an altered side-effect), `medium` (could, depending on usage), or `low` (worth a glance); `note` states the specific negative/behavioural impact and what to verify. These render **red** on the blast-radius graph and in a "Behavioural risk" panel, so include only real, grounded risks — omit when a downstream is unaffected.

4. **Merge + validate.** Run:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/merge-narration.mjs" changeset.json narration.json changeset.json

   This applies the narration (protecting `causal` traces, keeping `inferred` labeled) and re-validates against the contract. If it throws, fix `narration.json` (usually a bad `source` value or a wrong id) and re-run.

5. **Launch the walkthrough.** *Only after step 4 succeeds*, serve it:

       node "${CLAUDE_PLUGIN_ROOT}/scripts/serve.mjs" --changeset changeset.json --open

   Serves the built UI + `changeset.json` and opens the browser (runs until Ctrl-C). In a dev checkout, run `npm run build` first if `ui/` is missing.

## What good looks like

Ground every field in evidence and be specific — name the actual symbols, lines, and downstream functions. Compare:

- **why** — ✅ *"Adds an `idempotencyKey` param and dedups on it so a retried `POST /checkout` can't double-charge (the bug in the PR description)."*  ❌ *"Updates the processPayment function."* (vague, ungrounded)
- **apiImpact** — ✅ *`breaking: true` — "processPayment now requires idempotencyKey; the two in-repo call sites are updated here, but any out-of-tree caller breaks."*  ❌ *"Changes the API."* (no specifics, no breaking judgment)
- **risk** — ✅ *`{ node: "retryJob", severity: "high" }` — "retryCharge passes job.idempotencyKey, but jobs enqueued before this deploy have none → they pass undefined, skip the guard, and double-charge on retry."*  ❌ a low-signal *"this might affect other files."*

If you cannot point to a line in the diff, a sentence in the PR, or a commit message for a claim, either mark it `inferred` and say "verify", or leave it out.

## Definition of done (check before launching)

- [ ] every `primary`/`inferred` change has a real `why` (NOT the repeated commit subject),
- [ ] every file in `files` has a non-null `role`,
- [ ] `derived` changes still show their traced `causal` why.

If any box is unchecked, you skipped the narration — go back to step 3.

## Blast radius

Read a change's `impacted` / `entryPoints` / `relates` (or use the `get_blast_radius` MCP tool) to explain "what does change X touch / what is it reachable from." Expect these to be **sparse for leaf/UI changes and rich for service/route/job code** — a change to a widely-called function reachable from an HTTP route or a job is where the impact story is strongest.

## Guardrails

- Never state a motive you can't ground in the diff, a commit, the PR text, or a causal trace. Uncertain → `inferred`, labeled unverified.
- Posting comments is **human-in-the-loop** and not enabled here (Phase 4); `post_review` only previews.
- Check Node ≥ 20 (`node --version`); warn if it's missing (the analyzer requires it).
