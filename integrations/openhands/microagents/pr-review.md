---
triggers:
  - pr-walkthrough
  - walk me through
  - walkthrough
  - review this pr
  - review this diff
  - review the pr
---

# pr-walkthrough — grounded, visual PR review

When the user asks to **review / walk through / explain a PR or diff**, produce a grounded visual
walkthrough with the `pr-walkthrough` tool (an npm package; `npx` fetches it on first use — no
prior install needed). Run the steps in order from the repository root.

## 1. (Optional) check out a specific PR
If the user named a PR number / branch / GitHub URL and this repo is a clone with `gh` authed:

    gh pr checkout <number-or-url>

## 2. Analyze the diff → changeset.json (deterministic; also prints a narration brief)

    npx -y pr-walkthrough analyze --repo . --out changeset.json

Pass `--base <ref> --head <ref>` if the user named refs (default base = merge-base vs the default
branch). This writes `changeset.json` (change units, causal graph, blast radius, and a `findings[]`
layer of provable facts) and **prints a "narration brief"** that enumerates exactly what to fill in.

## 3. Write narration.json (this is the important part — the walkthrough is useless without it)
Following the printed brief, create `narration.json`. **Ground everything** in the actual diff / PR
description / commit messages — never invent a motive; if unsure, mark it inferred and say "verify".
Fields:

    {
      "prSummary": "2–4 sentences: what the PR does + the behaviour change + biggest risk",
      "why":       { "<changeId>": { "text": "…", "source": "pr" | "commit" }, … },
      "roles":     { "<fileId>":  "one line: what this file is/does", … },
      "apiImpact": { "<changeId>": { "breaking": true|false, "text": "…" }, … },
      "risks":     { "<changeId>": [ { "node": "<fileId>", "severity": "high"|"medium"|"low", "note": "…" } ] },
      "chapters":  [ { "title": "…", "summary": "…", "changeIds": ["…"] }, … ],
      "blocks":    [ { "file": "<path>", "title": "…", "explanation": "…", "changeIds": ["…"] }, … ],
      "regressions": [ { "probeChangeId": "…", "node": "…", "severity": "…", "title": "…", "evidence": [{ "file": "…", "line": 0, "snippet": [] }], "explanation": "…" } ]
    }

- Write a real `why` for every `primary`/`inferred` change (don't keep the placeholder commit text).
- Group changes into 3–7 intent **chapters** and, within each file, into logical **blocks** with an
  explanation — the brief lists the causal atoms and per-file units you must respect.
- `regressions`/`risks`: only real, grounded cross-file behaviour changes (they render red).

## 4. Merge + validate

    npx -y pr-walkthrough merge changeset.json narration.json changeset.json

This applies the narration (protecting deterministic facts, keeping causal/inferred labeled) and
re-validates against the contract. If it throws, fix `narration.json` (usually a bad id or enum) and
re-run.

## 5. Serve the walkthrough

    npx -y pr-walkthrough serve --changeset changeset.json --port 4173

Give the user the URL. In OpenHands the sandbox port is forwarded — open `http://localhost:4173`.

## Guardrails
- Never post PR comments — review is read-only and human-in-the-loop.
- TypeScript/JavaScript repos only for now (the analyzer needs a `tsconfig.json`; other files are skipped).
