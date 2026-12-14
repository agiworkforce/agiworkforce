// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

type ToolLoopModule = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');
type UrlFetchModule = typeof import('@/lib/url-fetch/url-fetch-tool');
type ConnectorPolicyServiceModule = typeof import('@/lib/services/connector-policy-service');

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  assertCapabilityAvailable: vi.fn(),
  executeOfferedToolCall: vi.fn(),
}));

vi.mock('@/lib/feature-flags/capability-gate', () => ({
  assertCapabilityAvailable: mocks.assertCapabilityAvailable,
  readKillSwitchGate: vi.fn(),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopModule>()),
  recordToolCallAudit: async () => undefined,
  loadMcpToolDefs: async () => [],
  executeOfferedToolCall: mocks.executeOfferedToolCall,
}));
vi.mock('@/lib/url-fetch/url-fetch-tool', async (importOriginal) => ({
  ...(await importOriginal<UrlFetchModule>()),
  executeUrlFetch: (...args: unknown[]) => mocks.fetch(...args),
}));
vi.mock('@/lib/services/connector-policy-service', async (importOriginal) => ({
  ...(await importOriginal<ConnectorPolicyServiceModule>()),
  readWorkspaceWebDomainPolicy: async () => null,
  readConnectorPolicy: async () => null,
}));

import { createError } from '@/lib/errors';
import { EXECUTE_CODE_TOOL } from '@/lib/e2b/execution-tools';
import { handleLiveVoiceToolCall } from '../live-voice-tool-runner';

const VOICE_SUBJECT = {
  userId: 'user-1',
  workspaceId: null,
  role: null,
  plan: 'premium',
  region: null,
  country: null,
  surface: 'web',
  clientVersion: null,
};

const CONVERSATION_ID = '0190a000-0000-7000-8000-000000000007';
const PAGE = 'https://example.com/guide/start';
const SWITCHED_OFF =
  'Web search is temporarily switched off while we investigate a problem with it.';

function voiceDb(): DatabaseAdapter {
  const query = vi.fn(async (sql: string) => {
    if (sql.includes('user_settings')) {
      return [{ settings: { 'tool-approvals': { defaultPolicy: 'autonomous' } } }];
    }
    if (sql.includes('web_conversations')) return [{ is_temporary: false }];
    if (sql.includes('web_messages')) return [{ role: 'user', content: `Read ${PAGE}` }];
    return [];
  });
  return { query } as unknown as DatabaseAdapter;
}

function voiceCall(name: string, args: Record<string, unknown>) {
  return handleLiveVoiceToolCall({
    db: voiceDb(),
    userId: 'user-1',
    organizationId: null,
    conversationId: CONVERSATION_ID,
    modelId: 'voice-backend',
    offeredTools: [name],
    textFilesOnly: false,
    killSwitchSubject: VOICE_SUBJECT,
    call: { callId: 'call-1', name, arguments: JSON.stringify(args) },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetch.mockResolvedValue({ ok: true, url: PAGE, title: 'Guide', content: 'Welcome' });
  mocks.assertCapabilityAvailable.mockResolvedValue(undefined);
  mocks.executeOfferedToolCall.mockResolvedValue({
    content: '2',
    isError: false,
    untrustedContent: false,
  });
});

describe('the operator switches on a live voice tool call (S-F57)', () => {
  it('refuses a page fetch once web search is switched off, without fetching', async () => {
    mocks.assertCapabilityAvailable.mockRejectedValue(
      createError.serviceUnavailable(SWITCHED_OFF).asUserSafe(),
    );

    const result = await voiceCall('url_fetch', { url: PAGE });

    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(result).toMatchObject({ isError: true, output: expect.stringContaining(SWITCHED_OFF) });
    expect(mocks.assertCapabilityAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', workspaceId: null }),
      'canUseWebSearch',
      'Web search',
    );
  });

  it('fetches while the switch is open', async () => {
    const result = await voiceCall('url_fetch', { url: PAGE });

    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ status: 'completed' });
  });

  it('hands the sandbox call a subject, so its own switch recheck reads one', async () => {
    await voiceCall(EXECUTE_CODE_TOOL, { language: 'python', code: '1+1' });

    expect(mocks.executeOfferedToolCall).toHaveBeenCalledWith(
      expect.objectContaining({
        killSwitchSubject: expect.objectContaining({ userId: 'user-1', workspaceId: null }),
      }),
    );
  });
});
