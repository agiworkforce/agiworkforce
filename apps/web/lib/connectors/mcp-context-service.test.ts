import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  readResource: vi.fn(),
  getPrompt: vi.fn(),
}));

vi.mock('@/lib/prompts/prompt-registry', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  resolvePromptText: () => 'UNTRUSTED_CONTEXT_RULES',
}));

vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  withUserConnectorMcpHandle: async (
    _userId: string,
    connectorId: string,
    operation: (connection: unknown) => Promise<unknown>,
  ) =>
    operation({
      connectorId,
      handle: {
        catalog: { prompts: [{ name: 'brief' }] },
        readResource: mocks.readResource,
        getPrompt: mocks.getPrompt,
      },
    }),
}));

import {
  connectorToolPermissionsFromEntries,
  EMPTY_CONNECTOR_TOOL_PERMISSIONS,
  LOCKED_DOWN_CONNECTOR_TOOL_PERMISSIONS,
  withDisabledConnectorIds,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import { loadSelectedMcpContext, McpContextError } from './mcp-context-service';

const OPEN = EMPTY_CONNECTOR_TOOL_PERMISSIONS;

function resources(...uris: string[]) {
  return { resources: uris.map((uri) => ({ connectorId: 'notion', uri })) };
}

function textBody(marker: string, length: number): string {
  return marker + 'x'.repeat(length - marker.length);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('loadSelectedMcpContext', () => {
  it('labels and includes a short text resource with no incompleteness notice', async () => {
    mocks.readResource.mockResolvedValue({ contents: [{ text: 'quarterly plan' }] });

    const context = await loadSelectedMcpContext('user-1', resources('notion://plan'), OPEN);

    expect(context).toContain('UNTRUSTED_CONTEXT_RULES');
    expect(context).toContain('MCP resource notion notion://plan');
    expect(context).toContain('quarterly plan');
    expect(context).not.toContain('incomplete');
  });

  it('refuses a selected resource that returns only binary content', async () => {
    mocks.readResource.mockResolvedValue({
      contents: [{ blob: 'aGVsbG8=', mimeType: 'image/png' }],
    });

    await expect(
      loadSelectedMcpContext('user-1', resources('notion://image'), OPEN),
    ).rejects.toThrow(McpContextError);
    await expect(
      loadSelectedMcpContext('user-1', resources('notion://image'), OPEN),
    ).rejects.toThrow('notion://image has no text content');
  });

  it('refuses a selected prompt that returns no text', async () => {
    mocks.getPrompt.mockResolvedValue({ messages: [{ role: 'user', content: { type: 'image' } }] });

    await expect(
      loadSelectedMcpContext(
        'user-1',
        {
          prompt: { connectorId: 'notion', name: 'brief' },
        },
        OPEN,
      ),
    ).rejects.toThrow('returned no text to attach');
  });

  it('says so, naming the resource, when one resource is shortened', async () => {
    mocks.readResource.mockResolvedValue({ contents: [{ text: textBody('LONG', 40_000) }] });

    const context = await loadSelectedMcpContext('user-1', resources('notion://long'), OPEN);

    expect(context).toContain('shortened to the first 32000 of 40000 characters');
    expect(context).toContain('Shortened to fit the per-item limit: notion://long');
    expect(context).toContain('Tell the user');
  });

  it('names every resource it leaves out when the selection exceeds the total budget', async () => {
    mocks.readResource.mockImplementation(async (uri: string) => ({
      contents: [{ text: textBody(`MARK-${uri.split('//')[1]}-`, 32_000) }],
    }));

    const context = await loadSelectedMcpContext(
      'user-1',
      resources('notion://a', 'notion://b', 'notion://c', 'notion://d'),
      OPEN,
    );

    expect(context).toContain('MARK-a-');
    expect(context).toContain('MARK-b-');
    expect(context).not.toContain('MARK-d-');
    expect(context).toContain('Left out to fit the total limit:');
    expect(context).toMatch(/Left out to fit the total limit:[^\n]*notion:\/\/d/);
    expect(context).not.toMatch(/Left out to fit the total limit:[^\n]*notion:\/\/a/);
  });

  it.each([
    ['the account turned it off', withDisabledConnectorIds(OPEN, new Set(['notion']))],
    ['the account is in lockdown', LOCKED_DOWN_CONNECTOR_TOOL_PERMISSIONS],
    [
      'reading from it is blocked',
      connectorToolPermissionsFromEntries([
        { connectorId: 'notion', toolName: '*read_only', level: 'deny' },
      ]),
    ],
  ])('reads no resource or prompt from a connector when %s', async (_label, permissions) => {
    mocks.readResource.mockResolvedValue({ contents: [{ text: 'secret' }] });
    mocks.getPrompt.mockResolvedValue({
      messages: [{ role: 'user', content: { type: 'text', text: 'x' } }],
    });

    await expect(
      loadSelectedMcpContext('user-1', resources('notion://plan'), permissions),
    ).rejects.toThrow(McpContextError);
    await expect(
      loadSelectedMcpContext(
        'user-1',
        { prompt: { connectorId: 'notion', name: 'brief' } },
        permissions,
      ),
    ).rejects.toThrow(McpContextError);
    expect(mocks.readResource).not.toHaveBeenCalled();
    expect(mocks.getPrompt).not.toHaveBeenCalled();
  });

  it('still reads from a connector whose write tools alone are blocked', async () => {
    mocks.readResource.mockResolvedValue({ contents: [{ text: 'quarterly plan' }] });

    const context = await loadSelectedMcpContext(
      'user-1',
      resources('notion://plan'),
      connectorToolPermissionsFromEntries([
        { connectorId: 'notion', toolName: '*write', level: 'deny' },
      ]),
    );

    expect(context).toContain('quarterly plan');
  });
});

type ImportedModule1 = typeof import('@/lib/prompts/prompt-registry');
type ImportedModule0 = typeof import('@/lib/user-connector-tools');
