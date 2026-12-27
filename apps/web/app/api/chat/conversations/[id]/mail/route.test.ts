import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type LibServerRlsDbModule = typeof import('@/lib/server/rls-db');
type LibServerNeonDbModule = typeof import('@/lib/server/neon-db');
type LibServerKeyValueModule = typeof import('@/lib/server/key-value');
type LibCsrfModule = typeof import('@/lib/csrf');
type LibRateLimitModule = typeof import('@/lib/rate-limit');
type LibLoggerModule = typeof import('@/lib/logger');
type LibCorsModule = typeof import('@/lib/cors');
type LibServicesArtifactRuntimeServiceModule =
  typeof import('@/lib/services/artifact-runtime-service');
type LibServicesConnectorPolicyGateModule = typeof import('@/lib/services/connector-policy-gate');

type TypesModule = typeof import('@agiworkforce/types');
type AuditModule = typeof import('@/lib/security-audit');
type GmailModule = typeof import('@/lib/connectors/gmail-actions');
type GraphModule = typeof import('@/lib/connectors/microsoft-graph');
type OAuthStoreModule = typeof import('@/lib/connectors/oauth-store');
type OAuthRegistryModule = typeof import('@/lib/connectors/oauth-registry');
type OAuthAccessModule = typeof import('@/lib/connectors/oauth-access');
type RuntimeCacheModule = typeof import('@/lib/connectors/mcp-runtime-cache');
type EgressPolicyModule = typeof import('@/lib/egress-policy');
type McpModule = typeof import('@agiworkforce/mcp');
type HealthModule = typeof import('@/lib/connectors/health');
type InspectionModule = typeof import('@/lib/security/outbound-content-inspection');
type PermissionsModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions');
type GateModule = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-call-gate');
type PolicyModule = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy');

const CONVERSATION_ID = '0b9f3f5e-8f3c-4c2a-9a55-2f1f4f1d7a10';
const ACCOUNT = 'person@example.test';

const state = vi.hoisted(() => ({
  released: true,
  providers: true,
  origin: 'managed' as string | null,
  conversation: { is_temporary: false } as { is_temporary: boolean } | null,
  accounts: {} as Record<string, unknown[]>,
  level: undefined as 'allow' | 'ask' | 'deny' | undefined,
  kvEnabled: true,
  kv: new Map<string, unknown>(),
  messages: new Map<
    string,
    { conversationId: string; role: string; metadata: Record<string, unknown> | null }
  >(),
  realGate: null as GateModule['resolveToolCallGate'] | null,
}));

const spies = vi.hoisted(() => ({
  audit: vi.fn(async (_event: Record<string, unknown>) => undefined),
  gmail: vi.fn(),
  graph: vi.fn(),
  callTool: vi.fn(),
  inspect: vi.fn(),
  gate: vi.fn(),
  connectorGate: vi.fn(async () => ({ allowed: true })),
  rateLimit: vi.fn(async (..._args: unknown[]) => null),
  policy: vi.fn(async (..._args: unknown[]) => ({
    allowed: true,
    code: 'allowed',
    reason: '',
    organizationId: null,
  })),
}));

vi.mock('server-only', () => ({}));
vi.mock('@agiworkforce/types', async (importOriginal) => ({
  ...(await importOriginal<TypesModule>()),
  connectorReleased: () => state.released,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<AuditModule>()),
  recordAuditEvent: spies.audit,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<LibServerRlsDbModule>()),
  getUserScopedDb: async () => ({
    db: {
      query: async (sql: string, params: unknown[] = []) => {
        if (sql.includes('from public.web_conversations')) {
          return state.conversation ? [state.conversation] : [];
        }
        if (sql.includes('from web_messages')) {
          const row = state.messages.get(String(params[0]));
          return row && row.conversationId === params[1] && row.role === 'assistant'
            ? [{ metadata: row.metadata }]
            : [];
        }
        return [];
      },
      execute: async (sql: string, params: unknown[] = []) => {
        if (!sql.includes('update web_messages')) return 0;
        const row = state.messages.get(String(params[1]));
        if (!row || row.conversationId !== params[2]) return 0;
        const current = row.metadata === null ? null : JSON.stringify(row.metadata);
        if (current !== params[3]) return 0;
        row.metadata = JSON.parse(String(params[0])) as Record<string, unknown>;
        return 1;
      },
    },
    userId: 'user-1',
    organizationId: null,
  }),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const original = await importOriginal<LibServerNeonDbModule>();
  const adapter = {
    query: async () => [],
    execute: async () => 0,
    transaction: async () => {
      throw new Error('no nested transactions in this fake');
    },
  };
  return { ...original, getNeonDb: () => adapter };
});
vi.mock('@/lib/server/key-value', async (importOriginal) => ({
  ...(await importOriginal<LibServerKeyValueModule>()),
  getKeyValueRateLimiter: () => null,
  getKeyValueProvider: () => 'memory',
  getKeyValueStore: () =>
    state.kvEnabled
      ? {
          get: async (key: string) => state.kv.get(key) ?? null,
          set: async (key: string, value: unknown, options?: { onlyIfAbsent?: boolean }) => {
            if (options?.onlyIfAbsent && state.kv.has(key)) return false;
            state.kv.set(key, value);
            return true;
          },
          delete: async (...keys: string[]) => keys.filter((key) => state.kv.delete(key)).length,
        }
      : null,
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<LibCsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<LibRateLimitModule>()),
  withRateLimit: spies.rateLimit,
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LibLoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<LibCorsModule>()),
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/services/artifact-runtime-service', async (importOriginal) => ({
  ...(await importOriginal<LibServicesArtifactRuntimeServiceModule>()),
  readConversationOriginPrivacyMode: async () => state.origin,
}));
vi.mock('@/lib/services/connector-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<LibServicesConnectorPolicyGateModule>()),
  evaluateConnectorPolicyForUser: spies.policy,
}));
vi.mock('@/lib/connectors/oauth-store', async (importOriginal) => ({
  ...(await importOriginal<OAuthStoreModule>()),
  listConnectorAccounts: async (_userId: string, connectorId: string) =>
    state.accounts[connectorId] ?? [],
}));
vi.mock('@/lib/connectors/oauth-registry', async (importOriginal) => ({
  ...(await importOriginal<OAuthRegistryModule>()),
  isConnectorOAuthSupported: () => state.providers,
  getConnectorOAuthProvider: (connectorId: string) =>
    (state.providers && connectorId === 'gmail') || connectorId === 'outlook'
      ? {
          connectorId,
          displayName: connectorId === 'gmail' ? 'Gmail' : 'Outlook',
          scopes: [],
          ...(connectorId === 'gmail'
            ? { mcpUrl: 'https://mail.example.test/mcp', transport: 'streamable-http' }
            : {}),
        }
      : null,
}));
vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<OAuthAccessModule>()),
  resolveConnectorAccessToken: async () => ({
    status: 'ready',
    accessToken: 'token',
    tokenType: 'Bearer',
    accountKey: 'default',
    grantedScopes: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
      'https://www.googleapis.com/auth/gmail.send',
    ],
  }),
}));
vi.mock('@/lib/connectors/mcp-runtime-cache', async (importOriginal) => ({
  ...(await importOriginal<RuntimeCacheModule>()),
  getMcpStatelessRuntime: async () => ({}),
}));
vi.mock('@/lib/egress-policy', async (importOriginal) => ({
  ...(await importOriginal<EgressPolicyModule>()),
  assertResolvedPublicHostname: async () => undefined,
}));
vi.mock('@agiworkforce/mcp', async (importOriginal) => ({
  ...(await importOriginal<McpModule>()),
  connectMcpServer: async () => ({ callTool: spies.callTool, close: async () => undefined }),
}));
vi.mock('@/lib/connectors/health', async (importOriginal) => ({
  ...(await importOriginal<HealthModule>()),
  readConnectorGate: spies.connectorGate,
  meterConnectorCall: vi.fn(),
}));
vi.mock('@/lib/connectors/gmail-actions', async (importOriginal) => ({
  ...(await importOriginal<GmailModule>()),
  executeGmailAction: spies.gmail,
}));
vi.mock('@/lib/connectors/microsoft-graph', async (importOriginal) => ({
  ...(await importOriginal<GraphModule>()),
  executeGraphTool: spies.graph,
}));
vi.mock('@/lib/security/outbound-content-inspection', async (importOriginal) => ({
  ...(await importOriginal<InspectionModule>()),
  inspectOutboundContent: spies.inspect,
}));
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions',
  async (importOriginal) => {
    const original = await importOriginal<PermissionsModule>();
    return {
      ...original,
      loadConnectorToolPermissions: async () => ({
        ...original.EMPTY_CONNECTOR_TOOL_PERMISSIONS,
        levelFor: () => state.level,
        levelForConnectorTool: () => state.level,
        isDenied: () => state.level === 'deny',
        isConnectorToolDenied: () => state.level === 'deny',
      }),
    };
  },
);
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-call-gate', async (importOriginal) => {
  const original = await importOriginal<GateModule>();
  state.realGate = original.resolveToolCallGate;
  return { ...original, resolveToolCallGate: spies.gate };
});
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy', async (importOriginal) => ({
  ...(await importOriginal<PolicyModule>()),
  loadToolApprovalPolicy: async () => 'auto_approve_read_only',
}));

import { readMailSendRecords } from '@agiworkforce/cloud-contracts';
import { CONFIRMED_CONTENT_REDACTED_MESSAGE } from '@/lib/user-connector-tools';
import { GET, POST } from './route';

const routeContext = { params: Promise.resolve({ id: CONVERSATION_ID }) };
const MESSAGE_ID = '5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const CARD = { messageId: MESSAGE_ID, blockIndex: 0 };
const DRAFT = {
  to: ['friend@example.test'],
  cc: [],
  bcc: ['quiet@example.test'],
  subject: 'Lunch',
  body: 'Noon on Friday?',
};

function getRequest(): NextRequest {
  return new NextRequest(`http://localhost/api/chat/conversations/${CONVERSATION_ID}/mail`);
}

function postRequest(body: unknown, key: string | null = 'agi.mail.test.key-1'): NextRequest {
  return new NextRequest(`http://localhost/api/chat/conversations/${CONVERSATION_ID}/mail`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(key ? { 'idempotency-key': key } : {}),
    },
    body: JSON.stringify(body),
  });
}

function sendBody(overrides: Record<string, unknown> = {}) {
  return { connectorId: 'gmail', confirmed: true, card: CARD, draft: DRAFT, ...overrides };
}

function connectGmail(): void {
  state.accounts = {
    gmail: [
      { connectorId: 'gmail', isDefault: true, accountLabel: ACCOUNT, needsReauthorization: false },
    ],
  };
}

function auditTypes(): unknown[] {
  return spies.audit.mock.calls.map(([event]) => event['eventType']);
}

beforeEach(() => {
  state.released = true;
  state.providers = true;
  state.origin = 'managed';
  state.conversation = { is_temporary: false };
  state.accounts = {};
  state.level = undefined;
  state.kvEnabled = true;
  state.kv.clear();
  state.messages.clear();
  state.messages.set(MESSAGE_ID, {
    conversationId: CONVERSATION_ID,
    role: 'assistant',
    metadata: { model: 'stored-model' },
  });
  spies.audit.mockClear();
  spies.gmail.mockReset();
  spies.graph.mockReset();
  spies.callTool.mockReset();
  spies.gate.mockReset();
  spies.gate.mockImplementation((...args: Parameters<GateModule['resolveToolCallGate']>) =>
    state.realGate!(...args),
  );
  spies.connectorGate.mockClear();
  spies.rateLimit.mockClear();
  spies.policy.mockClear();
  spies.inspect.mockReset();
  spies.inspect.mockImplementation(async (input: { value: unknown }) => ({
    action: 'allowed',
    value: input.value,
    findings: [],
  }));
  spies.gmail.mockResolvedValue({ content: '{"sent":true}', isError: false });
});

describe('GET /api/chat/conversations/[id]/mail', () => {
  it('offers Send with the address the provider reported for a connected released mail account', async () => {
    connectGmail();
    const response = await GET(getRequest(), routeContext);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      capability: {
        state: 'send',
        connectorId: 'gmail',
        connectorName: 'Gmail',
        accountLabel: ACCOUNT,
      },
    });
  });

  it('offers Connect through the connector start flow when no mail account is connected', async () => {
    const response = await GET(getRequest(), routeContext);
    expect(await response.json()).toEqual({
      capability: {
        state: 'connect',
        connectorId: 'gmail',
        connectorName: 'Gmail',
        connectUrl: '/api/connectors/oauth/start?connectorId=gmail',
      },
    });
  });

  it('offers Connect again when the connected account needs reauthorization', async () => {
    state.accounts = {
      gmail: [
        {
          connectorId: 'gmail',
          isDefault: true,
          accountLabel: ACCOUNT,
          needsReauthorization: true,
        },
      ],
    };
    const { capability } = await (await GET(getRequest(), routeContext)).json();
    expect(capability.state).toBe('connect');
  });

  it.each([
    ['the chat ran on a local model', () => (state.origin = 'local')],
    ['the chat ran on a BYOK key', () => (state.origin = 'byok')],
    ['the chat origin is unknown', () => (state.origin = null)],
    ['the chat is temporary', () => (state.conversation = { is_temporary: true })],
    ['the chat is not this account’s', () => (state.conversation = null)],
    ['sending is blocked in connector permissions', () => (state.level = 'deny')],
  ])('offers nothing when %s', async (_label, arrange) => {
    connectGmail();
    arrange();
    expect(await (await GET(getRequest(), routeContext)).json()).toEqual({ capability: null });
  });

  it('says connecting is coming soon, naming the first mail connector, while none is released', async () => {
    state.released = false;
    const response = await GET(getRequest(), routeContext);
    expect(await response.json()).toEqual({
      capability: { state: 'coming_soon', connectorName: 'Gmail' },
    });
  });

  it('says coming soon even for a connected account while the connector is unreleased', async () => {
    connectGmail();
    state.released = false;
    expect((await (await GET(getRequest(), routeContext)).json()).capability.state).toBe(
      'coming_soon',
    );
  });

  it('says coming soon with no provider descriptor or OAuth support configured', async () => {
    state.released = false;
    state.providers = false;
    expect(await (await GET(getRequest(), routeContext)).json()).toEqual({
      capability: { state: 'coming_soon', connectorName: 'Gmail' },
    });
  });

  it('says coming soon to a plan whose workspace gate refuses connectors, without asking the gate', async () => {
    state.released = false;
    spies.policy.mockResolvedValue({
      allowed: false,
      code: 'plan_required',
      reason: 'Upgrade',
      organizationId: null,
    });
    expect(await (await GET(getRequest(), routeContext)).json()).toEqual({
      capability: { state: 'coming_soon', connectorName: 'Gmail' },
    });
    expect(spies.policy).not.toHaveBeenCalled();
  });

  it('offers nothing when the send tool is denied, even while unreleased', async () => {
    state.released = false;
    state.level = 'deny';
    expect(await (await GET(getRequest(), routeContext)).json()).toEqual({ capability: null });
  });

  it('keeps the released checks: no provider means no Connect', async () => {
    state.providers = false;
    expect(await (await GET(getRequest(), routeContext)).json()).toEqual({ capability: null });
  });

  it.each([
    ['the chat ran on a local model', () => (state.origin = 'local')],
    ['the chat ran on a BYOK key', () => (state.origin = 'byok')],
    ['the chat is temporary', () => (state.conversation = { is_temporary: true })],
    ['sending is blocked in connector permissions', () => (state.level = 'deny')],
  ])('does not say coming soon when %s', async (_label, arrange) => {
    state.released = false;
    arrange();
    expect(await (await GET(getRequest(), routeContext)).json()).toEqual({ capability: null });
  });

  it('offers nothing when the workspace policy refuses the connector', async () => {
    connectGmail();
    spies.policy.mockResolvedValue({
      allowed: false,
      code: 'connector_denied',
      reason: 'Blocked by policy',
      organizationId: null,
    });
    expect(await (await GET(getRequest(), routeContext)).json()).toEqual({ capability: null });
  });
});

describe('POST /api/chat/conversations/[id]/mail', () => {
  it('sends through the gated executor and records the person’s approval and the send', async () => {
    connectGmail();
    const response = await POST(postRequest(sendBody()), routeContext);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'sent',
      connectorId: 'gmail',
      replayed: false,
      sentAt: expect.any(String),
    });
    expect(spies.rateLimit).toHaveBeenCalledWith(
      expect.anything(),
      'connector-mail-send',
      'user:user-1',
    );
    expect(spies.gate).toHaveBeenCalledWith(
      expect.objectContaining({ qualifiedName: 'mcp__gmail__send_composed_email' }),
      expect.objectContaining({ approvalMode: 'manual', unattended: false }),
    );
    expect(spies.gate.mock.results[0]?.value).toMatchObject({ verdict: 'ask' });
    expect(spies.connectorGate).toHaveBeenCalledWith(expect.anything(), 'user-1', {
      connectorId: 'gmail',
    });
    expect(spies.inspect).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'connector_write',
        value: DRAFT,
        resourceId: 'gmail:send_composed_email',
      }),
    );
    expect(spies.gmail).toHaveBeenCalledTimes(1);
    expect(spies.gmail).toHaveBeenCalledWith(
      'user-1',
      'send_composed_email',
      DRAFT,
      null,
      expect.any(Function),
    );
    expect(auditTypes()).toEqual(['tool_approval_decided', 'tool_executed']);
    expect(spies.audit.mock.calls[0]?.[0]).toMatchObject({
      detail: { status: 'approved', source: 'mail_card', conversationId: CONVERSATION_ID },
    });
    expect(spies.audit.mock.calls[1]?.[0]).toMatchObject({
      detail: { status: 'sent', connectorId: 'gmail' },
    });
  });

  // WEB-MAIL-CARD-SEND-LEAVES-DRAFT-01
  it('sends the Gmail draft this answer created instead of a new message', async () => {
    connectGmail();
    state.messages.set(MESSAGE_ID, {
      conversationId: CONVERSATION_ID,
      role: 'assistant',
      metadata: {
        model: 'stored-model',
        tools: [
          {
            name: 'mcp__gmail__create_draft',
            status: 'completed',
            result: JSON.stringify({ id: 'draft-1', subject: 'Lunch', threadId: 'thread-1' }),
          },
        ],
      },
    });

    const response = await POST(postRequest(sendBody()), routeContext);

    expect(response.status).toBe(200);
    expect(spies.gmail).toHaveBeenCalledWith(
      'user-1',
      'send_composed_email',
      { ...DRAFT, draft_id: 'draft-1' },
      null,
      expect.any(Function),
    );
  });

  it('refuses a retried request as already sent, naming when it went', async () => {
    connectGmail();
    const first = await POST(postRequest(sendBody()), routeContext);
    const { sentAt } = (await first.json()) as { sentAt: string };
    const retry = await POST(postRequest(sendBody()), routeContext);

    expect(retry.status).toBe(409);
    expect((await retry.json()).error).toMatchObject({ code: 'mail_already_sent', sentAt });
    expect(spies.gmail).toHaveBeenCalledTimes(1);
  });

  it('treats a retry whose first attempt never settled as an unknown outcome and does not send', async () => {
    connectGmail();
    spies.gmail.mockRejectedValueOnce(new Error('connection reset'));
    const first = await POST(postRequest(sendBody()), routeContext);
    const retry = await POST(postRequest(sendBody()), routeContext);

    expect((await first.json()).error.code).toBe('mail_send_outcome_unknown');
    expect(retry.status).toBe(409);
    expect((await retry.json()).error.code).toBe('mail_send_outcome_unknown');
    expect(spies.gmail).toHaveBeenCalledTimes(1);
  });

  it('records the send on the answer, so a reloaded page or second device is refused', async () => {
    connectGmail();
    const first = await POST(postRequest(sendBody(), 'agi.mail.web.first-tab'), routeContext);
    const { sentAt } = (await first.json()) as { sentAt: string };

    const metadata = state.messages.get(MESSAGE_ID)?.metadata;
    expect(metadata?.['model']).toBe('stored-model');
    expect(readMailSendRecords(metadata)).toEqual([
      expect.objectContaining({
        status: 'sent',
        blockIndex: 0,
        connectorId: 'gmail',
        to: ['friend@example.test'],
        sentAt,
      }),
    ]);

    const otherDevice = await POST(
      postRequest(sendBody(), 'agi.mail.web.second-device'),
      routeContext,
    );
    expect(otherDevice.status).toBe(409);
    expect((await otherDevice.json()).error).toMatchObject({ code: 'mail_already_sent', sentAt });
    expect(spies.gmail).toHaveBeenCalledTimes(1);
  });

  it('still refuses the same draft after the short retry window has passed', async () => {
    connectGmail();
    await POST(postRequest(sendBody()), routeContext);
    state.kv.clear();
    const later = await POST(postRequest(sendBody()), routeContext);

    expect(later.status).toBe(409);
    expect((await later.json()).error.code).toBe('mail_already_sent');
    expect(spies.gmail).toHaveBeenCalledTimes(1);
  });

  it('sends a changed draft from the same card as a new email', async () => {
    connectGmail();
    await POST(postRequest(sendBody()), routeContext);
    const changed = await POST(
      postRequest(sendBody({ draft: { ...DRAFT, body: 'Noon on Saturday?' } })),
      routeContext,
    );

    expect(await changed.json()).toMatchObject({ status: 'sent', replayed: false });
    expect(spies.gmail).toHaveBeenCalledTimes(2);
    expect(readMailSendRecords(state.messages.get(MESSAGE_ID)?.metadata)).toHaveLength(2);
  });

  it('keeps the same draft in another email card of the answer separate', async () => {
    connectGmail();
    await POST(postRequest(sendBody()), routeContext);
    const otherCard = await POST(
      postRequest(sendBody({ card: { ...CARD, blockIndex: 1 } })),
      routeContext,
    );

    expect(await otherCard.json()).toMatchObject({ status: 'sent', replayed: false });
    expect(spies.gmail).toHaveBeenCalledTimes(2);
  });

  it('refuses a card that is not a saved answer in this chat, without sending', async () => {
    connectGmail();
    const missing = await POST(
      postRequest(
        sendBody({ card: { messageId: '7d2c1c64-3f0e-4b8a-9d3e-5a1b2c3d4e5f', blockIndex: 0 } }),
      ),
      routeContext,
    );
    state.messages.set(MESSAGE_ID, { conversationId: CONVERSATION_ID, role: 'user', metadata: {} });
    const userTurn = await POST(postRequest(sendBody()), routeContext);

    expect(missing.status).toBe(404);
    expect((await missing.json()).error.code).toBe('mail_card_not_found');
    expect(userTurn.status).toBe(404);
    expect(spies.gmail).not.toHaveBeenCalled();
  });

  it('keeps a send whose outcome is unknown blocked on every device, as possibly sent', async () => {
    connectGmail();
    spies.gmail.mockRejectedValueOnce(new Error('connection reset'));
    await POST(postRequest(sendBody()), routeContext);
    state.kv.clear();
    const otherDevice = await POST(postRequest(sendBody(), 'agi.mail.web.other'), routeContext);

    expect(otherDevice.status).toBe(409);
    expect((await otherDevice.json()).error.code).toBe('mail_send_outcome_unknown');
    expect(readMailSendRecords(state.messages.get(MESSAGE_ID)?.metadata)).toEqual([
      expect.objectContaining({ status: 'pending' }),
    ]);
    expect(spies.gmail).toHaveBeenCalledTimes(1);
  });

  describe('when Gmail does not answer', () => {
    const timedOut = () =>
      Object.assign(new Error('Request timed out'), { code: 'REQUEST_TIMEOUT' });

    beforeEach(async () => {
      const { executeGmailAction } = await vi.importActual<GmailModule>(
        '@/lib/connectors/gmail-actions',
      );
      spies.gmail.mockImplementation(executeGmailAction);
      connectGmail();
    });

    it('does not send again after the reply to a send is lost', async () => {
      let delivered = 0;
      spies.callTool.mockImplementation(async () => {
        delivered += 1;
        if (delivered === 1) throw timedOut();
        return { structuredContent: { id: 'm2', threadId: 't2' }, content: [] };
      });
      const first = await POST(postRequest(sendBody()), routeContext);
      const second = await POST(postRequest(sendBody(), 'agi.mail.web.retry'), routeContext);

      expect(first.status).toBe(502);
      expect((await first.json()).error.code).toBe('mail_send_outcome_unknown');
      expect(second.status).toBe(409);
      expect((await second.json()).error.code).toBe('mail_send_outcome_unknown');
      expect(delivered).toBe(1);
    });

    it('allows a retry when the lost reply was to reading the draft, which sends nothing', async () => {
      const card = { ...CARD, gmailDraftId: 'r-123' };
      spies.callTool.mockRejectedValue(timedOut());
      const first = await POST(postRequest(sendBody({ card })), routeContext);
      spies.callTool.mockReset();
      spies.callTool.mockImplementation(async (name: string) =>
        name === 'send_message'
          ? { structuredContent: { id: 'm1', threadId: 't1' }, content: [] }
          : {
              structuredContent: {
                id: 'r-123',
                toRecipients: DRAFT.to,
                bccRecipients: DRAFT.bcc,
                subject: DRAFT.subject,
              },
              content: [],
            },
      );
      const retry = await POST(postRequest(sendBody({ card }), 'agi.mail.web.retry'), routeContext);

      expect((await first.json()).error.code).toBe('mail_send_failed');
      expect(await retry.json()).toMatchObject({ status: 'sent', replayed: false });
    });
  });

  it('lets the person retry a send the connector refused, without replaying the failure', async () => {
    connectGmail();
    spies.gmail.mockResolvedValueOnce({ content: 'Gmail is unavailable', isError: true });
    const first = await POST(postRequest(sendBody()), routeContext);
    const retry = await POST(postRequest(sendBody(), 'agi.mail.web.retry'), routeContext);

    expect(first.status).toBe(502);
    expect((await first.json()).error.code).toBe('mail_send_failed');
    expect(await retry.json()).toMatchObject({ status: 'sent', replayed: false });
    expect(spies.gmail).toHaveBeenCalledTimes(2);
  });

  it('lets a send that needed reconnecting run again with the same key', async () => {
    connectGmail();
    spies.gmail.mockResolvedValueOnce({
      content: JSON.stringify({ agi_connector_authorization_required: true, connectorId: 'gmail' }),
      isError: true,
    });
    const first = await POST(postRequest(sendBody()), routeContext);
    const retry = await POST(postRequest(sendBody()), routeContext);

    expect(first.status).toBe(409);
    expect((await first.json()).error.code).toBe('mail_reconnect_required');
    expect(retry.status).toBe(200);
    expect(spies.gmail).toHaveBeenCalledTimes(2);
  });

  it('refuses a draft that still holds a fill-in label, as a second guard behind the card', async () => {
    connectGmail();
    const response = await POST(
      postRequest(sendBody({ draft: { ...DRAFT, body: 'Noon on Friday?\n\n[Your name]' } })),
      routeContext,
    );

    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatchObject({
      code: 'mail_unfilled_placeholder',
      message: 'Fill in [Your name] before sending.',
    });
    expect(spies.gmail).not.toHaveBeenCalled();
    expect(readMailSendRecords(state.messages.get(MESSAGE_ID)?.metadata)).toEqual([]);
  });

  it('refuses when no released mail connector is connected', async () => {
    const response = await POST(postRequest(sendBody()), routeContext);
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('mail_not_available');
    expect(spies.gmail).not.toHaveBeenCalled();
    expect(spies.audit).not.toHaveBeenCalled();
  });

  it('refuses a connector the person was not offered', async () => {
    connectGmail();
    const response = await POST(postRequest(sendBody({ connectorId: 'outlook' })), routeContext);
    expect(response.status).toBe(409);
    expect(spies.graph).not.toHaveBeenCalled();
  });

  it('refuses when connectors are not released whatever the client sends', async () => {
    connectGmail();
    state.released = false;
    const response = await POST(postRequest(sendBody()), routeContext);
    expect(response.status).toBe(409);
    expect(spies.gmail).not.toHaveBeenCalled();
  });

  it.each([
    ['local', { is_temporary: false }],
    ['byok', { is_temporary: false }],
    ['managed', { is_temporary: true }],
  ])('refuses a %s chat (temporary %#) at the trust boundary', async (origin, conversation) => {
    connectGmail();
    state.origin = origin;
    state.conversation = conversation;
    const response = await POST(postRequest(sendBody()), routeContext);
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe('mail_trust_boundary');
    expect(spies.gmail).not.toHaveBeenCalled();
    expect(spies.gate).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty recipient list', sendBody({ draft: { ...DRAFT, to: [] } })],
    ['an invalid address', sendBody({ draft: { ...DRAFT, to: ['not an address'] } })],
    [
      'a header injected through the address',
      sendBody({ draft: { ...DRAFT, to: ['a@b.test\r\nBcc: x@y.test'] } }),
    ],
    ['an empty body', sendBody({ draft: { ...DRAFT, body: '   ' } })],
    ['an empty subject', sendBody({ draft: { ...DRAFT, subject: '\r\n' } })],
    ['an HTML body field', sendBody({ draft: { ...DRAFT, html: '<b>x</b>' } })],
    ['no confirmation', sendBody({ confirmed: false })],
    [
      'too many recipients',
      sendBody({
        draft: { ...DRAFT, to: Array.from({ length: 21 }, (_, i) => `p${i}@example.test`) },
      }),
    ],
  ])('refuses %s at the boundary', async (_label, body) => {
    connectGmail();
    const response = await POST(postRequest(body), routeContext);
    expect(response.status).toBe(400);
    expect(spies.gmail).not.toHaveBeenCalled();
  });

  it('refuses an oversized request before parsing it', async () => {
    connectGmail();
    const response = await POST(
      postRequest(sendBody({ draft: { ...DRAFT, body: 'x'.repeat(600_000) } })),
      routeContext,
    );
    expect(response.status).toBe(400);
    expect(spies.gmail).not.toHaveBeenCalled();
  });

  it('refuses a send without an idempotency key', async () => {
    connectGmail();
    const response = await POST(postRequest(sendBody(), null), routeContext);
    expect(response.status).toBe(400);
    expect(spies.gmail).not.toHaveBeenCalled();
  });

  it('refuses when the account blocked the send tool, even after the confirm', async () => {
    connectGmail();
    state.level = 'deny';
    const response = await POST(postRequest(sendBody()), routeContext);
    expect(response.status).toBe(409);
    expect(spies.gmail).not.toHaveBeenCalled();
  });

  it('records the person’s confirm as the approval when the saved level is allow', async () => {
    connectGmail();
    state.level = 'allow';
    await POST(postRequest(sendBody()), routeContext);
    expect(spies.gate.mock.results[0]?.value).toMatchObject({ verdict: 'ask' });
    expect(auditTypes()[0]).toBe('tool_approval_decided');
  });

  it('does not send a draft the workspace would have redacted', async () => {
    connectGmail();
    spies.inspect.mockImplementation(async (input: { value: unknown }) => ({
      action: 'redacted',
      value: input.value,
      findings: [{ scanner: 'secret_patterns', name: 'api_key', severity: 'high', count: 1 }],
    }));
    const response = await POST(postRequest(sendBody()), routeContext);
    expect(response.status).toBe(422);
    expect((await response.json()).error.message).toBe(CONFIRMED_CONTENT_REDACTED_MESSAGE);
    expect(spies.gmail).not.toHaveBeenCalled();
    expect(spies.audit.mock.calls.at(-1)?.[0]).toMatchObject({
      eventType: 'tool_executed',
      detail: { status: 'failed' },
    });
  });

  it('does not send when outbound inspection blocks the draft', async () => {
    connectGmail();
    spies.inspect.mockResolvedValue({ action: 'blocked', findings: [], message: 'blocked' });
    const response = await POST(postRequest(sendBody()), routeContext);
    expect(response.status).toBe(502);
    expect(spies.gmail).not.toHaveBeenCalled();
  });

  it('refuses to send without a store that rules out a second send', async () => {
    connectGmail();
    state.kvEnabled = false;
    const response = await POST(postRequest(sendBody()), routeContext);
    expect(response.status).toBe(503);
    expect(spies.gmail).not.toHaveBeenCalled();
  });

  it('sends through Outlook with Bcc when Outlook is the connected mail account', async () => {
    state.accounts = {
      outlook: [
        {
          connectorId: 'outlook',
          isDefault: true,
          accountLabel: ACCOUNT,
          needsReauthorization: false,
        },
      ],
    };
    spies.graph.mockResolvedValue({ content: 'Sent "Lunch".', isError: false });
    const response = await POST(postRequest(sendBody({ connectorId: 'outlook' })), routeContext);
    expect(response.status).toBe(200);
    expect(spies.graph).toHaveBeenCalledWith('user-1', 'outlook', 'send_mail', DRAFT);
    expect(spies.gmail).not.toHaveBeenCalled();
  });
});
