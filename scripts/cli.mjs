#!/usr/bin/env node
// pr-walkthrough CLI — one entry point for the analyze → merge → serve workflow, so an agent
// (or a human) can drive the whole thing without the Claude Code plugin. The MCP server has its
// own bin (`pr-walkthrough-mcp`). Each subcommand reuses the same functions the plugin uses.
import { readFileSync, writeFileSync } from 'node:fs';
import { runAnalyzer } from './analyze.mjs';
import { buildNarrationBrief } from './narration-brief.mjs';
import { mergeNarration } from './merge-narration.mjs';
import { serve } from './serve.mjs';

function parseFlags(argv) {
  const a = {};
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2);
      const next = argv[i + 1];
      a[k] = next !== undefined && !next.startsWith('--') ? argv[++i] : true;
    } else pos.push(argv[i]);
  }
  return { a, pos };
}

const HELP = `pr-walkthrough — grounded, visual PR review

usage:
  pr-walkthrough analyze --repo <path> [--base <ref>] [--head <ref>] [--out changeset.json] [--pr <n>] [--timeout <sec>] [--max-ref-calls <n>]
      Analyze a repo's diff into changeset.json, then print the narration brief to fill in.
      On very large monorepos, lower --timeout / --max-ref-calls to bound blast-radius search
      (it degrades to partial results rather than hanging).
  pr-walkthrough merge <changeset.json> <narration.json> [out.json]
      Apply narration (why / roles / chapters / blocks / regressions) and re-validate.
  pr-walkthrough serve [--changeset changeset.json] [--port 4173] [--open]
      Serve the walkthrough UI locally.
  pr-walkthrough-mcp
      Run the analyzer as a stdio MCP server (for Claude Code / OpenHands).`;

const [cmd, ...rest] = process.argv.slice(2);
const { a, pos } = parseFlags(rest);

async function main() {
  switch (cmd) {
    case 'analyze': {
      if (!a.repo) throw new Error('usage: pr-walkthrough analyze --repo <path> [--base ref] [--head ref] [--out file] [--pr n] [--timeout sec] [--max-ref-calls n]');
      const { changeset, out } = runAnalyzer({
        repo: a.repo, base: a.base, head: a.head ?? 'HEAD', out: a.out, prNumber: Number(a.pr ?? 0), write: true,
        scope: a['no-scope'] ? 'off' : a.scope ? 'on' : 'auto',
        timeoutMs: a.timeout ? Number(a.timeout) * 1000 : undefined,
        maxRefCalls: a['max-ref-calls'] ? Number(a['max-ref-calls']) : undefined,
      });
      console.log(`wrote ${out}\n`);
      console.log(buildNarrationBrief(changeset));
      break;
    }
    case 'merge': {
      const [csPath, narrPath, outPath] = pos;
      if (!csPath || !narrPath) throw new Error('usage: pr-walkthrough merge <changeset.json> <narration.json> [out.json]');
      const merged = mergeNarration(
        JSON.parse(readFileSync(csPath, 'utf8')),
        JSON.parse(readFileSync(narrPath, 'utf8')),
      );
      const target = outPath ?? csPath;
      writeFileSync(target, JSON.stringify(merged, null, 2) + '\n');
      console.log(`wrote ${target}`);
      break;
    }
    case 'serve': {
      const { url } = await serve({
        changesetPath: a.changeset ?? 'changeset.json',
        port: a.port ? Number(a.port) : 4173,
        open: a.open === true,
      });
      console.log(`pr-walkthrough serving at ${url}  (Ctrl-C to stop)`);
      break;
    }
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(HELP);
      break;
    default:
      console.error(`unknown command: ${cmd}\n\n${HELP}`);
      process.exit(1);
  }
}

main().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
