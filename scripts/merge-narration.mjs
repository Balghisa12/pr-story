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

  validateChangeset(cs); // throws on any contract violation (e.g. bad whySource enum)
  return cs;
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
