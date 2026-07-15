---
description: Review the current PR / working diff and build a grounded walkthrough (what changed, why, and its blast radius).
disable-model-invocation: true
argument-hint: "[base-ref]"
---

Use the **pr-review** skill to review the current repository's diff for $ARGUMENTS.

Follow the skill's steps: analyze → read the diff/PR/commits → narrate the why/role (never invent motives; label inferred as unverified) → merge + validate. Do not post any comments — posting is human-in-the-loop and not enabled.
