// Deterministic "map" for Tier-B: for each change with a contract-delta or side-effect, which
// downstream consumer files the LLM should read to judge behavioural regressions.
export function regressionProbes(changeset, { cap = 5 } = {}) {
  const findings = changeset?.findings ?? [];
  const changeById = new Map((changeset?.changes ?? []).map((c) => [c.id, c]));
  const byChange = new Map();
  for (const f of findings) {
    if (f.kind !== 'contract-delta' && f.kind !== 'side-effect') continue;
    const e = byChange.get(f.changeId) ?? { contractDelta: undefined, sideEffects: [] };
    if (f.kind === 'contract-delta') e.contractDelta = { was: f.detail.was, now: f.detail.now, breaking: f.detail.breaking };
    if (f.kind === 'side-effect') e.sideEffects.push({ category: f.detail.category, direction: f.detail.direction });
    byChange.set(f.changeId, e);
  }
  const probes = [];
  for (const [changeId, e] of byChange) {
    const c = changeById.get(changeId);
    const consumerFiles = (c?.impacted ?? []).slice(0, cap);
    if (consumerFiles.length === 0) continue; // no downstream → nothing for the LLM to inspect
    probes.push({ changeId, symbol: c?.symbol ?? changeId, contractDelta: e.contractDelta, sideEffects: e.sideEffects, consumerFiles });
  }
  return probes;
}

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

  const findings = changeset?.findings ?? [];
  const deterministic = findings.filter((f) => f.source === 'deterministic');
  p('## findingExplanations — the analyzer PROVED these facts (do not restate them; explain in one sentence WHY each matters to a reviewer):');
  if (deterministic.length) {
    for (const f of deterministic) {
      const ev = f.evidence?.[0];
      p(`- ${f.id} [${f.kind} · ${f.severity} · ${f.confidence}] ${f.title}${ev ? `  (${ev.file}:${ev.line})` : ''}`);
    }
    p('  Return findingExplanations: { "F1": "one grounded sentence", … }. You CANNOT change severity/confidence/detail — text only.');
  } else p('- (none)');
  p();

  const probes = regressionProbes(changeset);
  p('## regressions — Tier B: read the ACTUAL source of the listed consumer files and report unwanted/regressed behaviour there:');
  if (probes.length) {
    for (const pr of probes) {
      const cd = pr.contractDelta ? ` contract ${pr.contractDelta.was} → ${pr.contractDelta.now}` : '';
      p(`- ${pr.changeId} ${pr.symbol}${cd} → inspect: ${pr.consumerFiles.join(', ')}`);
    }
    p('  Return regressions: [{ probeChangeId, node, severity, title, evidence:[{file,line,snippet}], explanation }].');
    p('  Every evidence.file MUST be one of that probe\'s listed consumer files — you may only cite code shown to you. Ungrounded entries are dropped.');
  } else p('- (no downstream consumers to inspect)');
  p();

  p('## chapters — group the changes into a guided, book-like reading order:');
  const clusters = causalClusters(changeset);
  if (changes.length) {
    for (const cl of clusters) {
      const lead = cl.lead;
      const ripples = cl.memberIds.filter((id) => id !== lead.id);
      const tail = ripples.length ? ` (+ ripples ${ripples.join(', ')} — MUST stay in the same chapter)` : '';
      p(`- atom: ${lead.id} ${lead.symbol} [${lead.kind}]${tail}`);
    }
    p('  Group these atoms into 3–7 chapters BY INTENT (what the work accomplishes), never by file. Merge related atoms into one themed chapter.');
    p('  HARD RULES: never split an atom across chapters; every change lands in exactly one chapter (leftovers → a final "Housekeeping" chapter); a chapter title = the intent in a few words; summary = 1–2 grounded sentences (what + why).');
    p('  Order chapters as a narrative (foundational first, tests/cleanup last); the merge step will pin the single most-consequential chapter first, so just tell the story.');
    p('  Return chapters: [{ title, summary, changeIds: [...] }] in reading order.');
  } else p('- (no changes)');
  p();

  p('## blocks — within EACH file, group its change-units into logical blocks with an explanation:');
  if (changes.length) {
    const byFile = new Map();
    for (const c of changes) {
      if (!byFile.has(c.file)) byFile.set(c.file, []);
      byFile.get(c.file).push(c);
    }
    for (const [file, cs2] of byFile) p(`- ${file}: ${cs2.map((c) => `${c.id} ${c.symbol}`).join(', ')}`);
    p('  Return blocks: [{ file, title, explanation, changeIds:[...] }]. Each block groups change-units from ONE file into a coherent edit. title = the logical change in a few words; explanation = 1–2 grounded sentences on what it does. A change belongs to one block; anything you leave out is auto-collected into an "Other edits" block for its file.');
  } else p('- (no changes)');
  p();

  p('## Definition of done');
  p('- [ ] every primary/inferred change has a real, specific, grounded why');
  p('- [ ] every touched file and its neighbours has a specific role');
  p('- [ ] genuine cross-file regressions captured as risks with severity');
  p('- [ ] nothing asserted that you cannot point to in the diff/PR/commit');

  return L.join('\n');
}

// The causal "atoms" a chapter grouping must respect: each root change (no causal parent) plus
// all of its transitive derived ripples. These never split across chapters.
export function causalClusters(changeset) {
  const changes = changeset?.changes ?? [];
  const byId = new Map(changes.map((c) => [c.id, c]));
  const childrenOf = new Map();
  const roots = [];
  for (const c of changes) {
    if (c.parent && byId.has(c.parent)) {
      (childrenOf.get(c.parent) ?? childrenOf.set(c.parent, []).get(c.parent)).push(c);
    } else roots.push(c);
  }
  return roots.map((lead) => {
    const memberIds = [];
    const visit = (c) => { memberIds.push(c.id); for (const ch of childrenOf.get(c.id) ?? []) visit(ch); };
    visit(lead);
    return { lead, memberIds };
  });
}
