import { validateChangeset } from './analyzer/assemble.mjs';
import { regressionProbes } from './narration-brief.mjs';
import { isMain } from './is-main.mjs';

// Apply LLM-produced narration to a changeset, enforcing the why-source trust hierarchy.
export function mergeNarration(changeset, narration) {
  const cs = structuredClone(changeset);
  const why = narration?.why ?? {};
  const roles = narration?.roles ?? {};
  const apiImpact = narration?.apiImpact ?? {};
  const suggestions = narration?.suggestions ?? {};
  const risks = narration?.risks ?? {};
  const has = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);

  for (const c of cs.changes) {
    const n = why[c.id];
    // why: never override a deterministic causal trace; keep inferred labeled inferred
    if (n && c.whySource !== 'causal') {
      c.why = n.text;
      c.whySource = c.type === 'inferred' ? 'inferred' : n.source;
    }
    // review layer applies to any change (additive, not a why)
    if (has(apiImpact, c.id)) {
      const incoming = apiImpact[c.id];
      // Analyzer-set breaking is authoritative; the LLM may only supply the human text.
      if (c.apiImpact && typeof c.apiImpact.breaking === 'boolean') {
        c.apiImpact = { breaking: c.apiImpact.breaking, text: incoming?.text ?? c.apiImpact.text };
      } else {
        // No analyzer verdict: the LLM may describe the change but may NOT assert a breaking badge.
        c.apiImpact = { breaking: false, text: incoming?.text ?? '' };
      }
    }
    if (has(suggestions, c.id)) c.suggestion = suggestions[c.id];
    if (has(risks, c.id)) c.risks = risks[c.id];
  }

  for (const [fileId, role] of Object.entries(roles)) {
    if (cs.files[fileId]) cs.files[fileId].role = role;
  }

  // PR-level overview (what the PR does + the behaviour change), shown in the overview panel.
  if (narration?.prSummary != null) cs.pr.summary = narration.prSummary;

  // Tier A: attach explanations by id — deterministic findings only, text field only.
  const findingExplanations = narration?.findingExplanations ?? {};
  cs.findings = cs.findings ?? [];
  for (const f of cs.findings) {
    if (f.source === 'deterministic' && has(findingExplanations, f.id) && typeof findingExplanations[f.id] === 'string') {
      f.explanation = findingExplanations[f.id];
    }
  }

  // Tier B: admit LLM behavioural-regression findings only when grounded in a real probe's consumers.
  const probes = regressionProbes(cs);
  const probeByChange = new Map(probes.map((p) => [p.changeId, p]));
  let next = cs.findings.length + 1;
  const SEVERITIES = new Set(['high', 'medium', 'low']);
  for (const r of narration?.regressions ?? []) {
    const probe = probeByChange.get(r?.probeChangeId);
    const evidence = Array.isArray(r?.evidence) ? r.evidence : [];
    const grounded = probe && evidence.length >= 1 && evidence.every((e) => probe.consumerFiles.includes(e?.file));
    if (!grounded) {
      console.warn(`[merge] dropped ungrounded regression for ${r?.probeChangeId ?? '?'} (cites ${evidence.map((e) => e?.file).join(', ') || 'nothing'})`);
      continue;
    }
    // Fix 1: shape-validate each grounded entry INSIDE the loop. A bad severity/title/evidence must
    // drop just this entry (warn + continue) — never fall through to validateChangeset and abort the
    // whole merge (killing every why/role/apiImpact/explanation/other regression too).
    if (!SEVERITIES.has(r?.severity)) {
      console.warn(`[merge] dropped regression for ${r.probeChangeId}: bad severity ${JSON.stringify(r?.severity)}`);
      continue;
    }
    if (typeof r?.title !== 'string' || r.title.trim() === '') {
      console.warn(`[merge] dropped regression for ${r.probeChangeId}: missing/empty title`);
      continue;
    }
    const evidenceOk = evidence.every(
      (e) => typeof e?.file === 'string' && Number.isInteger(e?.line) && (e?.snippet === undefined || Array.isArray(e.snippet)),
    );
    if (!evidenceOk) {
      console.warn(`[merge] dropped regression for ${r.probeChangeId}: malformed evidence`);
      continue;
    }
    // Fix 2 (T10/M1): ground the node — it drives the graph red-highlight, so it must never point
    // outside the grounded set. Do NOT trust r.node. Prefer the changeset node whose path matches
    // the first cited evidence file; else fall back to the probe change's file node (its `focus`).
    const evFile = evidence[0].file;
    let node = Object.keys(cs.files).find((k) => cs.files[k]?.path === evFile);
    if (!node) node = cs.changes.find((c) => c.id === r.probeChangeId)?.focus;
    if (!node) {
      console.warn(`[merge] dropped regression for ${r.probeChangeId}: could not ground node`);
      continue;
    }
    cs.findings.push({
      id: `F${next++}`,
      kind: 'behavioural-regression',
      source: 'inferred',
      changeId: r.probeChangeId,
      node,
      severity: r.severity,
      confidence: 'medium',
      title: r.title,
      evidence: evidence.map((e) => ({ file: e.file, line: e.line, snippet: e.snippet ?? [] })),
      detail: { kind: 'behavioural-regression' },
      explanation: r.explanation ?? null,
    });
  }

  // Chapters: a narrative grouping of changes. Narration proposes {title, summary, changeIds};
  // merge validates it into an exhaustive+disjoint partition with causal clusters kept intact,
  // severity derived (not authored), and the most-consequential chapter pinned first.
  const chapters = buildChapters(cs, narration?.chapters);
  if (chapters) cs.chapters = chapters;

  // Blocks: within each file, a logical grouping of its change-units + an explanation.
  const blocks = buildBlocks(cs, narration?.blocks);
  if (blocks) cs.blocks = blocks;

  validateChangeset(cs); // throws on any contract violation (e.g. bad whySource enum)
  return cs;
}

// Turn narration.blocks into validated Block[], or undefined if none supplied. Rules:
//   - known change ids only; a change belongs to exactly one block (first placement wins)
//   - a block is single-file: its file = the file of its first member; members from another
//     file are dropped (they fall through to their own file's "Other edits")
//   - every change lands in a block; per-file leftovers collect into an "Other edits" block
//   - members ordered by the changeset's (causal/line) order
export function buildBlocks(cs, narrationBlocks) {
  if (!Array.isArray(narrationBlocks) || narrationBlocks.length === 0) return undefined;
  const changeById = new Map(cs.changes.map((c) => [c.id, c]));
  const validIds = new Set(changeById.keys());
  const assign = new Set();

  const blocks = narrationBlocks.map((b, idx) => ({
    title: typeof b?.title === 'string' && b.title.trim() ? b.title.trim() : `Block ${idx + 1}`,
    explanation: typeof b?.explanation === 'string' ? b.explanation : '',
    file: null,
    members: [],
    _idx: idx,
  }));

  narrationBlocks.forEach((b, idx) => {
    for (const cid of Array.isArray(b?.changeIds) ? b.changeIds : []) {
      if (!validIds.has(cid) || assign.has(cid)) continue;
      const file = changeById.get(cid).file;
      if (blocks[idx].file === null) blocks[idx].file = file;
      if (file !== blocks[idx].file) continue; // single-file: drop a cross-file member
      assign.add(cid);
      blocks[idx].members.push(cid);
    }
  });

  // per-file leftovers → an "Other edits" block for that file
  const leftoverByFile = new Map();
  for (const c of cs.changes) {
    if (assign.has(c.id)) continue;
    if (!leftoverByFile.has(c.file)) leftoverByFile.set(c.file, []);
    leftoverByFile.get(c.file).push(c.id);
  }
  for (const [file, ids] of leftoverByFile) {
    blocks.push({ title: 'Other edits', explanation: '', file, members: ids, _idx: blocks.length });
  }

  const order = new Map(cs.changes.map((c, i) => [c.id, i]));
  const live = blocks.filter((b) => b.members.length > 0);
  for (const b of live) b.members.sort((a, z) => order.get(a) - order.get(z));
  live.sort((a, b) => a._idx - b._idx);
  return live.map((b, i) => ({ id: `B${i + 1}`, file: b.file, title: b.title, explanation: b.explanation, changeIds: b.members }));
}

const SEV_RANK = { high: 3, medium: 2, low: 1 };
const RANK_SEV = { 3: 'high', 2: 'medium', 1: 'low', 0: null };

// Turn narration.chapters into a validated Chapter[] partition, or undefined if none supplied.
// Rules (all enforced here, never trusted from the LLM):
//   - known change ids only; a change appears in exactly one chapter (first placement wins)
//   - a derived change is forced into its parent's chapter (causal clusters never split)
//   - every change lands somewhere; leftovers go to a final "Housekeeping" chapter
//   - members ordered causally (cs.changes is already parent-before-ripples)
//   - severity derived from findings + apiImpact.breaking
//   - most-consequential chapter pinned first; the rest keep the LLM's relative order
export function buildChapters(cs, narrationChapters) {
  if (!Array.isArray(narrationChapters) || narrationChapters.length === 0) return undefined;
  const changeById = new Map(cs.changes.map((c) => [c.id, c]));
  const validIds = new Set(changeById.keys());
  const parentOf = new Map(
    cs.changes.filter((c) => c.parent && changeById.has(c.parent)).map((c) => [c.id, c.parent]),
  );

  const chapters = narrationChapters.map((ch, idx) => ({
    title: typeof ch?.title === 'string' && ch.title.trim() ? ch.title.trim() : `Chapter ${idx + 1}`,
    summary: typeof ch?.summary === 'string' ? ch.summary : '',
    members: [],
    _idx: idx,
  }));

  // 1. assign from narration — known ids only, first placement wins (disjoint)
  const assign = new Map();
  narrationChapters.forEach((ch, idx) => {
    for (const cid of Array.isArray(ch?.changeIds) ? ch.changeIds : []) {
      if (!validIds.has(cid) || assign.has(cid)) continue;
      assign.set(cid, idx);
    }
  });

  // 2. causal-intact repair. cs.changes is causal-ordered (parent before child), so one forward
  //    pass propagates a parent's chapter down its whole chain. A child leads a still-unplaced parent.
  for (const c of cs.changes) {
    const p = parentOf.get(c.id);
    if (!p) continue;
    if (assign.has(p)) assign.set(c.id, assign.get(p));
    else if (assign.has(c.id)) assign.set(p, assign.get(c.id));
  }

  // 3. exhaustive — any unplaced change goes to a Housekeeping chapter
  const unassigned = cs.changes.filter((c) => !assign.has(c.id));
  if (unassigned.length) {
    const hk = chapters.length;
    chapters.push({ title: 'Housekeeping', summary: 'Remaining mechanical or unrelated changes.', members: [], _idx: hk });
    for (const c of unassigned) assign.set(c.id, hk);
  }

  // 4. fill members in causal order (cs.changes order is already causal)
  for (const c of cs.changes) chapters[assign.get(c.id)].members.push(c.id);

  // 5. drop empties
  const live = chapters.filter((ch) => ch.members.length > 0);

  // 6. derive severity from findings + apiImpact.breaking
  const sevRank = (cid) => {
    let best = 0;
    if (changeById.get(cid)?.apiImpact?.breaking) best = SEV_RANK.high;
    for (const f of cs.findings ?? []) if (f.changeId === cid) best = Math.max(best, SEV_RANK[f.severity] ?? 0);
    return best;
  };
  for (const ch of live) {
    ch._sev = ch.members.reduce((m, cid) => Math.max(m, sevRank(cid)), 0);
    ch.severity = RANK_SEV[ch._sev];
  }

  // 7. risk-weighted narrative order: pin the single most-consequential chapter first
  //    (highest severity; tie → the LLM's earliest), rest keep the LLM's relative order.
  const byIdx = (a, b) => a._idx - b._idx;
  let pin = null;
  for (const ch of live) {
    if (ch._sev > 0 && (!pin || ch._sev > pin._sev || (ch._sev === pin._sev && ch._idx < pin._idx))) pin = ch;
  }
  const ordered = pin
    ? [pin, ...live.filter((ch) => ch !== pin).sort(byIdx)]
    : live.slice().sort(byIdx);

  // 8. assign final ids, strip internals
  return ordered.map((ch, i) => ({
    id: `CH${i + 1}`,
    title: ch.title,
    summary: ch.summary,
    changeIds: ch.members,
    severity: ch.severity,
  }));
}

// CLI: node merge-narration.mjs <changeset.json> <narration.json> [out.json]
if (isMain(import.meta.url)) {
  const { readFileSync, writeFileSync } = await import('node:fs');
  const [csPath, narrPath, outPath = csPath] = process.argv.slice(2);
  if (!csPath || !narrPath) {
    console.error('usage: node merge-narration.mjs <changeset.json> <narration.json> [out.json]');
    process.exit(1);
  }
  const merged = mergeNarration(
    JSON.parse(readFileSync(csPath, 'utf8')),
    JSON.parse(readFileSync(narrPath, 'utf8')),
  );
  writeFileSync(outPath, JSON.stringify(merged, null, 2) + '\n');
  console.log(`wrote ${outPath}`);
}
