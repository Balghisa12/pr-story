// Build a changeset-specific narration brief: a grounded, enumerated instruction the
// reviewing model follows to fill why / roles / apiImpact / risks / suggestions. Because it
// is computed from THIS changeset, it names the exact changes and downstream files to assess
// — so guidance is concrete (not generic) and travels with the analyzer/MCP tool output.
export function buildNarrationBrief(changeset) {
  const changes = changeset?.changes ?? [];
  const files = changeset?.files ?? {};
  const L = [];
  const p = (s = '') => L.push(s);

  const needWhy = changes.filter((c) => c.type === 'primary' || c.type === 'inferred');
  const apiCandidates = changes.filter((c) => c.kind === 'signature' || c.kind === 'new');
  const riskCandidates = changes.filter((c) => (c.impacted?.length ?? 0) > 0);

  p(`# Narration brief — PR #${changeset?.pr?.number ?? '?'}: ${changeset?.pr?.title ?? ''}`);
  p();
  p(`${changes.length} change(s) across ${Object.keys(files).length} file(s). Write narration.json, then run merge-narration.mjs.`);
  p('GROUND EVERYTHING in the diff, PR description, and commit messages. Never invent a motive; if you are not sure, mark it inferred and say "verify". Be specific — name the actual symbols, lines, and downstream functions, not vague summaries.');
  p();

  p('## prSummary — the FIRST thing the reviewer reads. 2–4 sentences: what this PR does overall, the behaviour change it introduces, and the single biggest risk. Grounded in the PR description + the changes below.');
  p();

  p('## why — one per change below (replace any placeholder commit-subject text):');
  if (needWhy.length) {
    for (const c of needWhy) {
      const tag = c.type === 'inferred' ? '  ← inferred: write an explicit guess labeled "verify"' : '';
      p(`- ${c.id}  ${c.symbol}  [${c.kind} · ${c.type}]${tag}`);
    }
  } else p('- (none)');
  p('Leave derived/causal changes alone — the analyzer already traced them.');
  p();

  p('## apiImpact — assess each change that may alter an API surface / observable behaviour:');
  if (apiCandidates.length) {
    for (const c of apiCandidates) {
      const ep = c.entryPoints?.length ? ` — reachable from ${c.entryPoints.join(', ')} (user-facing)` : ' — no tracked entry point';
      p(`- ${c.id} ${c.symbol}${ep}. Would an existing caller/consumer break? set breaking + one grounded sentence.`);
    }
  } else p('- (no signature/new changes)');
  p();

  p('## risks — behavioural regressions in OTHER files. For each change with downstream impact:');
  if (riskCandidates.length) {
    for (const c of riskCandidates) p(`- ${c.id} ${c.symbol} → check: ${c.impacted.join(', ')}`);
  } else p('- (no downstream impact detected by the analyzer)');
  p('  For each downstream file, look for: a caller left un-updated · a changed return / thrown / null / empty contract · an altered side-effect or ordering · a widened/narrowed type · async/timing · error-handling changes.');
  p('  Emit { node, severity: high|medium|low, note } ONLY for real, grounded risks (node = a files key). These render red on the graph — do not cry wolf.');
  p();

  p('## roles — one specific line per file (specific beats the generic kind fallback):');
  for (const [id, f] of Object.entries(files)) p(`- ${id}  (${f.path})  [${f.kind}]`);
  p();

  p('## suggestions — optional, advisory, concrete (a better/safer/simpler approach or an edge case). Omit if nothing substantive; do not pad.');
  p();

  p('## Definition of done');
  p('- [ ] every primary/inferred change has a real, specific, grounded why');
  p('- [ ] every touched file and its neighbours has a specific role');
  p('- [ ] genuine cross-file regressions captured as risks with severity');
  p('- [ ] nothing asserted that you cannot point to in the diff/PR/commit');

  return L.join('\n');
}
