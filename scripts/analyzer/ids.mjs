function baseId(relPath) {
  const file = relPath.split('/').pop() ?? relPath;
  // Strip ONLY the file extension, then camelCase-join the remaining segments
  // split on '.', '_' and '-'. Semantic suffixes (test/repo/job/service/...) are
  // kept so distinct files never collapse onto the same base id.
  const stem = file.replace(/\.(ts|tsx|mts|cts)$/, '');
  const segments = stem.split(/[._-]/).filter(Boolean);
  if (segments.length === 0) return stem;
  return segments.reduce((acc, seg, i) =>
    i === 0 ? seg : acc + seg.charAt(0).toUpperCase() + seg.slice(1),
  '');
}

// Camel-join two path words: "a" + "index" → "aIndex".
function camel(prefix, name) {
  return prefix + name.charAt(0).toUpperCase() + name.slice(1);
}

function parentDir(relPath) {
  const parts = relPath.split('/');
  return parts[parts.length - 2] ?? 'x';
}

export function buildIdMap(paths) {
  // First pass: count how many paths share each base id so every member of a
  // colliding group can be disambiguated (not just the second one seen).
  const baseCounts = new Map();
  for (const p of paths) {
    const b = baseId(p);
    baseCounts.set(b, (baseCounts.get(b) ?? 0) + 1);
  }

  const map = {};
  const taken = new Set(); // ids already claimed
  for (const p of paths) {
    const base = baseId(p);
    let id = baseCounts.get(base) > 1 ? camel(parentDir(p), base) : base;
    // final collision guard: append an index
    let unique = id;
    let i = 2;
    while (taken.has(unique)) unique = id + i++;
    map[p] = unique;
    taken.add(unique);
  }
  return map;
}

export function fileIdFor(idMap, path) {
  return idMap[path] ?? null;
}
