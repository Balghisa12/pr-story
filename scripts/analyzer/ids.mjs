function baseId(relPath) {
  const file = relPath.split('/').pop() ?? relPath;
  return file.replace(/\.(ts|tsx|mts|cts)$/, '').replace(/\.(test|spec|repo|job|service)$/, '');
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
