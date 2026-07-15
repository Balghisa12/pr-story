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
      description: 'Run the analyzer on a repo diff (base..head) and write changeset.json. Returns the path and a summary.',
      inputSchema: { repo: z.string(), base: z.string().optional(), head: z.string().optional(), out: z.string().optional() },
    },
    async (args) => asText(analyzePr(args)),
  );

  server.registerTool(
    'get_blast_radius',
    {
      title: 'Get blast radius',
      description: 'Return impacted files, entry points, and correlated changes for a change id in a changeset.',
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
