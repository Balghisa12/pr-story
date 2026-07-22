import { ts } from 'ts-morph';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runGit } from './git.mjs';

// Scoped loading: instead of loading a whole monorepo into ts-morph, load only the CHANGE'S
// NEIGHBOURHOOD — the changed files, their transitive imports (deps, for type resolution), and
// their importers within N hops (dependents = blast radius). We find those with a cheap
// import-graph scan (parse import/export specifiers only, no type-checking), so it's fast and
// low-memory even on a huge repo.

// TypeScript sources only — the analyzer is TS-first, and the whole-project (tsconfig) path only
// ever loads TS files. Including .js/.mjs here would add files the tsconfig doesn't compile, which
// makes ts-morph's findReferences throw ("Could not find source file"). Keep scoping consistent.
const SOURCE_GLOBS = ['*.ts', '*.tsx', '*.mts', '*.cts'];

// Tracked source files (repo-relative). git ls-files is fast and already skips node_modules/ignored.
export function listSourceFiles(repo) {
  let out = '';
  try { out = runGit(repo, ['ls-files', ...SOURCE_GLOBS]); } catch { return []; }
  return out.split('\n').map((s) => s.trim()).filter(Boolean).filter((f) => !/(^|\/)node_modules\//.test(f));
}

function compilerOptions(repo) {
  const configPath = join(repo, 'tsconfig.json');
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(read.config ?? {}, ts.sys, repo);
  return parsed.options;
}

// The module specifiers a file imports (static import/export-from + dynamic import('…')).
// Parses the file (no type-check) — fast and accurate vs regex.
function importSpecifiers(absPath) {
  let text;
  try { text = readFileSync(absPath, 'utf8'); } catch { return []; }
  const sf = ts.createSourceFile(absPath, text, ts.ScriptTarget.Latest, false);
  const specs = [];
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      specs.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) {
      specs.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return specs;
}

// Build the intra-repo module graph (forward = imports, reverse = importers), keyed by repo-relative path.
export function buildImportGraph(repo, { options } = {}) {
  const opts = options ?? compilerOptions(repo);
  const files = listSourceFiles(repo);
  const known = new Set(files);
  const forward = new Map(files.map((f) => [f, new Set()]));
  const reverse = new Map(files.map((f) => [f, new Set()]));
  const cache = ts.createModuleResolutionCache?.(repo, (x) => x, opts);

  for (const f of files) {
    const containing = join(repo, f);
    for (const spec of importSpecifiers(containing)) {
      const resolved = ts.resolveModuleName(spec, containing, opts, ts.sys, cache).resolvedModule?.resolvedFileName;
      if (!resolved || resolved.includes('/node_modules/')) continue;
      const rel = resolved.startsWith(repo + '/') ? resolved.slice(repo.length + 1) : null;
      if (!rel || !known.has(rel)) continue; // only intra-repo, tracked files
      forward.get(f).add(rel);
      reverse.get(rel).add(f);
    }
  }
  return { files, forward, reverse };
}

// The "interesting set": changed ∪ transitive imports ∪ importers within maxImporterHops, capped.
export function interestingFiles(repo, changedRel, { maxImporterHops = 6, maxFiles = 3000, graph } = {}) {
  const g = graph ?? buildImportGraph(repo);
  const keep = new Set();
  const seed = changedRel.filter((f) => g.forward.has(f));
  for (const s of seed) keep.add(s);

  // BFS out from `seed` along `edges`, adding reached files to `keep`, bounded by hops + maxFiles.
  const grow = (edges, hops) => {
    let frontier = [...seed];
    let h = 0;
    while (frontier.length && h < hops && keep.size < maxFiles) {
      const next = [];
      for (const f of frontier) {
        for (const n of edges.get(f) ?? []) {
          if (keep.has(n)) continue;
          keep.add(n);
          next.push(n);
          if (keep.size >= maxFiles) break;
        }
        if (keep.size >= maxFiles) break;
      }
      frontier = next;
      h++;
    }
  };

  grow(g.forward, Infinity);        // transitive imports (deps) — bounded by maxFiles
  grow(g.reverse, maxImporterHops); // importers up to N hops (blast radius)
  return { keep, total: g.files.length };
}
