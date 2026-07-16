import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { fileIdFor } from './ids.mjs';
import { detectFindings } from './findings.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCHEMA = JSON.parse(readFileSync(join(HERE, '..', '..', 'schema', 'changeset.schema.json'), 'utf8'));

export function validateChangeset(obj) {
  const ajv = new Ajv2020({ allErrors: true });
  const validate = ajv.compile(SCHEMA);
  if (!validate(obj)) {
    throw new Error('changeset failed schema validation:\n' + JSON.stringify(validate.errors, null, 2));
  }
}

export function assembleChangeset(ctx) {
  const { fileDiffs, graph, changes, reach, prMeta } = ctx;
  const { idMap, kinds, calls, calledBy } = graph;

  const changedFileIds = new Set(
    changes.map((c) => fileIdFor(idMap, c.file)).filter(Boolean),
  );
  // Relevant files = changed files + the files each change actually impacts (downstream).
  // NOT every one-hop neighbour: a widely-imported module can have hundreds of callers, which
  // would bloat the emitted graph to thousands of nodes/edges and freeze the UI. The
  // walkthrough only ever shows a change's own neighbourhood, so that's all we emit.
  const relevant = new Set(changedFileIds);
  for (const c of changes) {
    for (const p of reach.perChange[c.id]?.impacted ?? []) {
      const fid = fileIdFor(idMap, p);
      if (fid) relevant.add(fid);
    }
  }

  const idToPath = Object.fromEntries(Object.entries(idMap).map(([p, id]) => [id, p]));
  const nameOf = (id) => (idToPath[id] ?? '').split('/').pop() ?? id;

  // graph nodes/edges limited to relevant files
  const nodes = [...relevant].sort().map((id) => ({ id, label: nameOf(id), kind: kinds[id] ?? 'service' }));
  const edges = graph.edges.filter(([a, b]) => relevant.has(a) && relevant.has(b));

  // touched lines per file id from change units
  const linesByFile = {};
  for (const c of changes) {
    const fid = fileIdFor(idMap, c.file);
    if (!fid) continue;
    (linesByFile[fid] ??= []).push({
      range: rangeOf(c._changedNewLines),
      changeId: c.id,
      note: c.symbol,
    });
  }
  const changesByFile = {};
  for (const c of changes) {
    const fid = fileIdFor(idMap, c.file);
    if (fid) (changesByFile[fid] ??= []).push(c.id);
  }

  const files = {};
  for (const id of relevant) {
    const path = idToPath[id];
    const isEntry = ['route', 'job', 'entry'].includes(kinds[id]);
    files[id] = {
      name: nameOf(id),
      path,
      kind: kinds[id] ?? 'service',
      role: null,
      lines: linesByFile[id] ?? [],
      calls: (calls[id] ?? []).filter((x) => relevant.has(x)),
      calledBy: (calledBy[id] ?? []).filter((x) => relevant.has(x)),
      changes: changesByFile[id] ?? [],
      reach: isEntry ? (reach.perFileReach[id] ?? []).filter((x) => relevant.has(x)) : [],
    };
  }

  // finalize changes
  const changeById = new Map(changes.map((c) => [c.id, c]));
  const finalChanges = changes.map((c) => {
    const fid = fileIdFor(idMap, c.file);
    const r = reach.perChange[c.id] ?? { impacted: [], entryPoints: [] };
    // relates = parent + same-parent siblings + children + same-file changes
    const relates = new Set();
    if (c.parent) relates.add(c.parent);
    for (const o of changes) {
      if (o.id === c.id) continue;
      if (o.parent === c.id) relates.add(o.id);                 // children
      if (c.parent && o.parent === c.parent) relates.add(o.id); // siblings
      if (o.file === c.file) relates.add(o.id);                 // same-file
    }
    const involved = new Set([fid]);
    for (const f of r.impacted) { const i = fileIdFor(idMap, f); if (i && relevant.has(i)) involved.add(i); }
    if (c.parent) { const p = changeById.get(c.parent); const pi = p && fileIdFor(idMap, p.file); if (pi) involved.add(pi); }
    const nodeIds = [...involved].filter((x) => relevant.has(x));
    const changeEdges = edges.filter(([a, b]) => involved.has(a) && involved.has(b));

    return {
      id: c.id,
      symbol: c.symbol,
      file: c.file,
      kind: c.kind,
      type: c.type,
      parent: c.parent,
      whySource: c.whySource,
      why: c.why,
      diff: c.diff,
      callSites: [], // Phase 1: call-site info is represented as derived changes (see note)
      impacted: r.impacted,
      entryPoints: r.entryPoints,
      relates: [...relates].sort(),
      focus: fid,
      nodes: nodeIds,
      edges: changeEdges,
    };
  });

  const findings = detectFindings(ctx);

  // Derive apiImpact.breaking deterministically from breaking contract-deltas (LLM writes text later).
  const breakingByChange = new Map();
  for (const f of findings) {
    if (f.kind === 'contract-delta') {
      breakingByChange.set(f.changeId, (breakingByChange.get(f.changeId) || false) || f.detail.breaking);
    }
  }
  for (const c of finalChanges) {
    if (breakingByChange.has(c.id)) c.apiImpact = { breaking: breakingByChange.get(c.id), text: '' };
  }

  const changeset = {
    pr: prMeta,
    graph: { nodes, edges },
    files,
    changes: finalChanges,
    findings,
  };
  validateChangeset(changeset);
  return changeset;
}

function rangeOf(lines) {
  if (!lines || lines.length === 0) return '0-0';
  return `${lines[0]}-${lines[lines.length - 1]}`;
}
