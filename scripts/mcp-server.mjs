#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { analyzePr, getBlastRadius, postReviewPreview } from './tools.mjs';
import { isMain } from './is-main.mjs';

const asText = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });

export function buildServer() {
  const server = new McpServer({ name: 'pr-walkthrough', version: '0.1.0' });

  server.registerTool(
    'analyze_pr',
    {
      title: 'Analyze PR',
      description:
        'START HERE to review a PR/diff. Runs ts-morph over the diff (base..head) → writes changeset.json (change units, causal graph, blast radius, reachability) and returns { changesetPath, summary, guidance }. `guidance` is a narration brief naming the exact changes that still need a grounded `why`, the changes to assess for API/behaviour impact, the specific downstream files to check for behavioural risk, and the files needing a role — follow it, then merge the narration.',
      inputSchema: { repo: z.string(), base: z.string().optional(), head: z.string().optional(), out: z.string().optional() },
    },
    async (args) => asText(analyzePr(args)),
  );

  server.registerTool(
    'get_blast_radius',
    {
      title: 'Get blast radius',
      description:
        "For a change id, return the files it impacts, the entry points it is reachable from, and correlated changes — use it to ground a behavioural-risk or API-impact assessment (which downstream code could break or change behaviour).",
      inputSchema: { changesetPath: z.string(), changeId: z.string() },
    },
    async (args) => asText(getBlastRadius(args)),
  );

  server.registerTool(
    'post_review',
    {
      title: 'Post review (dry-run)',
      description: 'Preview approved review comments. Does NOT post — posting is Phase 4 (human-in-the-loop).',
      inputSchema: {
        comments: z.array(z.object({ changeId: z.string(), file: z.string(), line: z.number().optional(), body: z.string() })),
      },
    },
    async (args) => asText(postReviewPreview(args)),
  );

  return server;
}

// stdio entry when run directly (e.g. by .mcp.json)
if (isMain(import.meta.url)) {
  const { StdioServerTransport } = await import('@modelcontextprotocol/sdk/server/stdio.js');
  await buildServer().connect(new StdioServerTransport());
}
