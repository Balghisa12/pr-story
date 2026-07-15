import { describe, it, expect, afterEach } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { buildServer } from '../mcp-server.mjs';
import { buildFixtureRepo } from '../analyzer/__tests__/fixtureRepo.mjs';
import { join } from 'node:path';

let repo;
afterEach(() => repo?.cleanup());

async function connect() {
  const server = buildServer();
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverT), client.connect(clientT)]);
  return { client, server };
}

describe('MCP server', () => {
  it('exposes the three tools', async () => {
    const { client, server } = await connect();
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(['analyze_pr', 'get_blast_radius', 'post_review']);
    await client.close();
    await server.close();
  });

  it('runs analyze_pr end to end', async () => {
    repo = buildFixtureRepo();
    const { client, server } = await connect();
    const out = join(repo.dir, 'changeset.json');
    const res = await client.callTool({
      name: 'analyze_pr',
      arguments: { repo: repo.dir, base: repo.base, head: repo.head, out },
    });
    const payload = JSON.parse(res.content[0].text);
    expect(payload.changesetPath).toBe(out);
    expect(payload.summary.total).toBeGreaterThan(0);
    await client.close();
    await server.close();
  });

  it('post_review never posts', async () => {
    const { client, server } = await connect();
    const res = await client.callTool({
      name: 'post_review',
      arguments: { comments: [{ changeId: 'C1', file: 'a.ts', body: 'x' }] },
    });
    expect(JSON.parse(res.content[0].text).posted).toBe(false);
    await client.close();
    await server.close();
  });
});
