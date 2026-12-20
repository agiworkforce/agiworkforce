import { describe, expect, it, vi } from 'vitest';

import {
  MCP_BACKGROUND_TASK_STATUSES,
  MCP_BACKGROUND_TASK_STATUS_LABELS,
  createMcpBackgroundTasksClient,
  mcpBackgroundTaskProgressId,
  parseMcpBackgroundTaskProgressId,
} from '../mcp-background-tasks';

const TASK = '0190a000-0000-4000-8000-000000000001';
const wire = {
  id: TASK,
  conversationId: 'conversation-1',
  toolCallId: 'call-1',
  connectorId: 'fixture-crm',
  toolName: 'research_account',
  status: 'working',
  statusMessage: null,
  createdAt: '2026-12-19T10:00:00.000Z',
  updatedAt: '2026-12-19T10:00:05.000Z',
  deliveredAt: null,
  cancelRequestedAt: null,
};

describe('MCP background task contract', () => {
  it('round-trips the progress id and labels every status', () => {
    expect(parseMcpBackgroundTaskProgressId(mcpBackgroundTaskProgressId(TASK))).toBe(TASK);
    expect(parseMcpBackgroundTaskProgressId('tool-draft:1')).toBeNull();
    for (const status of MCP_BACKGROUND_TASK_STATUSES) {
      expect(MCP_BACKGROUND_TASK_STATUS_LABELS[status]).toBeTruthy();
    }
  });

  it('lists and cancels through the routes with the surface headers', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ tasks: [wire] }), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ task: { ...wire, status: 'cancelled' } }), { status: 200 }),
      );
    const client = createMcpBackgroundTasksClient({
      fetch,
      baseUrl: 'https://app.example/',
      headers: () => ({ authorization: 'Bearer fixture' }),
    });
    expect((await client.list('conversation-1')).map((task) => task.status)).toEqual(['working']);
    expect((await client.cancel(TASK)).status).toBe('cancelled');
    expect(fetch.mock.calls[0]?.[0]).toBe(
      'https://app.example/api/llm/v1/mcp-tasks?conversationId=conversation-1',
    );
    expect(fetch.mock.calls[1]?.[0]).toBe(
      `https://app.example/api/llm/v1/mcp-tasks/${TASK}/cancel`,
    );
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({
      method: 'POST',
      headers: { authorization: 'Bearer fixture' },
    });
  });

  it.each(['', 'https://app.example', 'https://app.example////'])(
    'joins the route to the base URL %j with one slash',
    async (baseUrl) => {
      const fetch = vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify({ tasks: [] }), { status: 200 }));
      await createMcpBackgroundTasksClient({ fetch, baseUrl }).list('conversation-1');
      expect(fetch.mock.calls[0]?.[0]).toBe(
        `${baseUrl ? 'https://app.example' : ''}/api/llm/v1/mcp-tasks?conversationId=conversation-1`,
      );
    },
  );

  it('throws on a refused request instead of returning nothing', async () => {
    const client = createMcpBackgroundTasksClient({
      fetch: vi.fn().mockResolvedValue(new Response('{}', { status: 404 })),
    });
    await expect(client.cancel(TASK)).rejects.toThrow('not cancelled');
  });
});
