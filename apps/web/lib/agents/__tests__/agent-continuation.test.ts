import { NextRequest } from 'next/server';
import type { UserScopedDb } from '@/lib/server/rls-db';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type RequestProcessorModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/request-processor');
type RequestSurfaceModule = typeof import('@/app/api/llm/v1/chat/completions/lib/request-surface');
type ConversationTurnAdmissionModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission');
type ConnectorToolPermissionsModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions');
type ConnectorToolSessionGrantsModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/connector-tool-session-grants');
type ToolApprovalPolicyModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy');

type LoggerModule = typeof import('@/lib/logger');
type AuthGateModule = typeof import('@/app/api/llm/v1/chat/completions/lib/auth-gate');
type RateLimitModule = typeof import('@/lib/rate-limit');
type DurableStreamBoundsModule = typeof import('@/lib/workflows/durable-stream-bounds');
type ServerModule = typeof import('next/server');
type ToolLoopModule = typeof import('@/app/api/llm/v1/chat/completions/lib/tool-loop');
type ConnectorCapabilityModule = typeof import('@/lib/connectors/connector-capability');
type UserConnectorToolsModule = typeof import('@/lib/user-connector-tools');
type RequiredSearchModule = typeof import('@/lib/web-search/required-search');
type WebSearchToolModule = typeof import('@/lib/web-search/web-search-tool');
type FreePlanEntitlementsModule = typeof import('@/lib/services/free-plan-entitlements');
type CorsModule = typeof import('@/lib/cors');
type ManagedComputeGateModule = typeof import('@/lib/managed-compute-gate');
type CloudAgentRunServiceModule = typeof import('@/lib/services/cloud-agent-run-service');
type CustomAgentServiceModule = typeof import('@/lib/services/custom-agent-service');
type ManagedUsageRequestServiceModule =
  typeof import('@/lib/services/managed-usage-request-service');
type StartCloudAgentWorkflowModule = typeof import('@/lib/workflows/start-cloud-agent-workflow');

const mocks = vi.hoisted(() => ({
  authGate: vi.fn(),
  thread: vi.fn(),
  processRequest: vi.fn(),
  admit: vi.fn(),
  runTurn: vi.fn(),
  acquireSlot: vi.fn(),
  transition: vi.fn(),
  finalizeUsage: vi.fn(),
  markStarted: vi.fn(),
  settleTrial: vi.fn(),
  query: vi.fn(),
  managedGate: vi.fn(),
  orgGate: vi.fn(),
  spendGate: vi.fn(),
  controls: vi.fn(),
}));

const CONVERSATION_ID = '0190a000-0000-7000-8000-0000000000c1';
const AGENT_ID = '0190a000-0000-7000-8000-0000000000a1';
const USER_ID = 'user-1';
const ASSET_ID = '0190a000-0000-7000-8000-0000000000d1';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/auth-gate', async (importOriginal) => ({
  ...(await importOriginal<AuthGateModule>()),
  authorizeServerStartedTurn: mocks.authGate,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  acquireManagedTurnSlot: mocks.acquireSlot,
}));
vi.mock('@/lib/workflows/durable-stream-bounds', async (importOriginal) => ({
  ...(await importOriginal<DurableStreamBoundsModule>()),
  boundDurableTurnStream: ({ readable }: { readable: ReadableStream<Uint8Array> }) => readable,
}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<ServerModule>()),
  after: (task: () => Promise<unknown>) => void task(),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/request-processor', async (importOriginal) => ({
  ...(await importOriginal<RequestProcessorModule>()),
  processRequest: mocks.processRequest,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/request-surface', async (importOriginal) => ({
  ...(await importOriginal<RequestSurfaceModule>()),
  resolveAuthenticatedSurface: () => 'web',
}));
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission',
  async (importOriginal) => ({
    ...(await importOriginal<ConversationTurnAdmissionModule>()),
    admitConversationTurn: mocks.admit,
  }),
);
vi.mock('@/app/api/llm/v1/chat/completions/lib/settle-refused-free-trial', () => ({
  settleRefusedFreeTrial: mocks.settleTrial,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopModule>()),
  loadMcpToolDefs: async () => [],
}));
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions',
  async (importOriginal) => ({
    ...(await importOriginal<ConnectorToolPermissionsModule>()),
    loadConnectorToolPermissions: async () => ({}),
    scopeConnectorPermissionsToTurn: () => ({
      isConnectorToolDenied: () => false,
      isConnectorDenied: () => false,
    }),
  }),
);
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/connector-tool-session-grants',
  async (importOriginal) => ({
    ...(await importOriginal<ConnectorToolSessionGrantsModule>()),
    managedConversationGrantScope: () => ({}),
  }),
);
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy', async (importOriginal) => ({
  ...(await importOriginal<ToolApprovalPolicyModule>()),
  hostedToolRunsUnasked: () => true,
  loadToolApprovalPolicy: async () => ({}),
  turnToolApprovalPolicy: (_account: unknown, _agent: unknown, attendance: string) => ({
    attendance,
  }),
}));
vi.mock('@/lib/connectors/connector-capability', async (importOriginal) => ({
  ...(await importOriginal<ConnectorCapabilityModule>()),
  connectorsAllowedForTurn: async () => false,
}));
vi.mock('@/lib/user-connector-tools', async (importOriginal) => ({
  ...(await importOriginal<UserConnectorToolsModule>()),
  loadUserConnectorToolDefs: async () => [],
}));
vi.mock('@/lib/web-search/required-search', async (importOriginal) => ({
  ...(await importOriginal<RequiredSearchModule>()),
  substituteGatedWebSearchTool: (tools: unknown) => tools,
}));
vi.mock('@/lib/web-search/web-search-tool', async (importOriginal) => ({
  ...(await importOriginal<WebSearchToolModule>()),
  WEB_SEARCH_TOOL: 'web_search',
  webSearchBackendConfigured: () => true,
}));
vi.mock('@/lib/services/free-plan-entitlements', async (importOriginal) => ({
  ...(await importOriginal<FreePlanEntitlementsModule>()),
  getCustomRemoteMcpLimit: () => null,
}));
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  getSecurityHeaders: () => ({}),
}));
vi.mock('@/lib/managed-compute-gate', async (importOriginal) => ({
  ...(await importOriginal<ManagedComputeGateModule>()),
  buildManagedComputeGateResponse: mocks.managedGate,
  buildOrganizationPolicyGateResponse: mocks.orgGate,
  buildSpendLimitGateResponse: mocks.spendGate,
  resolveWorkspaceControlsForRequest: mocks.controls,
}));
vi.mock('@/lib/services/cloud-agent-run-service', async (importOriginal) => ({
  ...(await importOriginal<CloudAgentRunServiceModule>()),
  transitionCloudAgentRun: mocks.transition,
}));
vi.mock('@/lib/services/custom-agent-service', async (importOriginal) => ({
  ...(await importOriginal<CustomAgentServiceModule>()),
  readAgentThread: mocks.thread,
}));
vi.mock('@/lib/services/managed-usage-request-service', async (importOriginal) => ({
  ...(await importOriginal<ManagedUsageRequestServiceModule>()),
  finalizeManagedUsageRequest: mocks.finalizeUsage,
  markManagedUsageProviderStarted: mocks.markStarted,
}));
vi.mock('@/lib/workflows/start-cloud-agent-workflow', async (importOriginal) => ({
  ...(await importOriginal<StartCloudAgentWorkflowModule>()),
  runCloudAgentTurn: mocks.runTurn,
}));

const { COMPUTER_HANDOVER_NOTICE, startAgentContinuation } = await import('../agent-continuation');

function request(): NextRequest {
  return new NextRequest(
    `https://agiworkforce.test/api/custom-agents/${AGENT_ID}/computer/control`,
    {
      method: 'POST',
      headers: { authorization: 'Bearer token', 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'return' }),
    },
  );
}

function processedRequest() {
  return {
    ok: true,
    requestId: 'req-1',
    provider: 'managed',
    conversationId: CONVERSATION_ID,
    subscriptionTier: 'max',
    chatRequest: { model: 'auto-model' },
    llmRequest: { tools: [] },
    managedUsage: { id: 'reservation' },
    agentTurn: { config: {} },
  };
}

const release = vi.fn();
const scope = {
  db: { query: mocks.query },
  userId: USER_ID,
  organizationId: null,
} as unknown as UserScopedDb;
let turnStream: ReadableStreamDefaultController<Uint8Array>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authGate.mockResolvedValue({
    ok: true,
    userId: USER_ID,
    subscription: { plan_tier: 'max' },
  });
  mocks.acquireSlot.mockResolvedValue({ admitted: true, slot: { release }, limit: 2, active: 1 });
  release.mockResolvedValue(undefined);
  mocks.thread.mockResolvedValue({ agentId: AGENT_ID, conversationId: CONVERSATION_ID });
  mocks.managedGate.mockReturnValue(null);
  mocks.orgGate.mockResolvedValue(null);
  mocks.spendGate.mockResolvedValue(null);
  mocks.controls.mockResolvedValue({ ok: true, controls: null });
  mocks.query.mockResolvedValue([
    {
      id: 'm2',
      role: 'assistant',
      content: 'I will carry on when you hand control back.',
      metadata: {
        generatedFiles: [{ id: 'f1', fileName: 'totals.csv', mimeType: 'text/csv', kind: 'other' }],
      },
    },
    {
      id: 'm1',
      role: 'user',
      content: 'Sign in to the dashboard and read me the totals.',
      metadata: { attachments: [{ id: 'a1', name: 'notes.pdf', type: 'file', assetId: ASSET_ID }] },
    },
  ]);
  mocks.processRequest.mockResolvedValue(processedRequest());
  mocks.admit.mockResolvedValue({ admitted: true, run: { id: 'run-1' } });
  mocks.runTurn.mockImplementation(async () => ({
    transport: 'durable',
    workflowRunId: 'wf-1',
    readable: new ReadableStream<Uint8Array>({
      start(controller) {
        turnStream = controller;
      },
    }),
  }));
  mocks.transition.mockResolvedValue(undefined);
  mocks.markStarted.mockResolvedValue(undefined);
  mocks.finalizeUsage.mockResolvedValue(undefined);
});

async function finishTurn(): Promise<void> {
  turnStream.close();
  await vi.waitFor(() => expect(release).toHaveBeenCalled());
}

describe('startAgentContinuation', () => {
  it('starts a durable turn in the agent thread through the shared turn start', async () => {
    const result = await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope });

    expect(result).toEqual({ started: true, runId: 'run-1' });
    const [synthetic, , options] = mocks.processRequest.mock.calls[0]!;
    const body = (await (synthetic as NextRequest).json()) as {
      conversation_id: string;
      assistant_parent_id: string;
      stream: boolean;
    };
    expect(body.conversation_id).toBe(CONVERSATION_ID);
    expect(body.assistant_parent_id).toBe('m2');
    expect(body.stream).toBe(true);
    expect(options).toMatchObject({ attendance: 'unattended' });
    expect(mocks.admit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ conversationId: CONVERSATION_ID, workMode: 'chat' }),
    );
    expect(mocks.runTurn).toHaveBeenCalledTimes(1);
    expect(mocks.runTurn.mock.calls[0]![0]).toMatchObject({
      runId: 'run-1',
      userId: USER_ID,
      approvalMode: 'manual',
      onDurableUnavailable: 'fail',
    });
    expect(mocks.markStarted).toHaveBeenCalled();
    await finishTurn();
  });

  it('reads the thread as a turn the page sends does, and marks the notice as the platform', async () => {
    await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope });

    const [synthetic] = mocks.processRequest.mock.calls[0]!;
    const body = (await (synthetic as NextRequest).json()) as {
      messages: { role: string; content: unknown }[];
      user_message?: unknown;
    };
    expect(body.user_message).toBeUndefined();
    expect(body.messages).toEqual([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Sign in to the dashboard and read me the totals.' },
          { type: 'file', file: { asset_id: ASSET_ID } },
        ],
      },
      { role: 'assistant', content: 'I will carry on when you hand control back.' },
      {
        role: 'user',
        content: expect.stringContaining('The previous assistant reply created these files'),
      },
      { role: 'user', content: COMPUTER_HANDOVER_NOTICE },
    ]);
    expect(COMPUTER_HANDOVER_NOTICE).toMatch(/person did not type this/i);
    for (const [sql] of mocks.query.mock.calls) {
      expect(String(sql)).not.toMatch(/\b(insert|update|delete)\b/i);
    }
    await finishTurn();
  });

  it('counts against the concurrent-turn limit until the turn ends', async () => {
    await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope });
    await Promise.resolve();
    expect(release).not.toHaveBeenCalled();

    turnStream.enqueue(new TextEncoder().encode('data: {}\n\n'));
    await Promise.resolve();
    expect(release).not.toHaveBeenCalled();

    turnStream.close();
    await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(1));
  });

  it('starts nothing when the plan already runs its limit of turns', async () => {
    mocks.acquireSlot.mockResolvedValue({ admitted: false, limit: 1, active: 1 });
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope })).toEqual({
      started: false,
      reason: 'busy',
    });
    expect(mocks.processRequest).not.toHaveBeenCalled();
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('gives the slot back at once when no turn was started', async () => {
    mocks.thread.mockResolvedValue(null);
    await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope });
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('starts nothing for an agent with no thread', async () => {
    mocks.thread.mockResolvedValue(null);
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope })).toEqual({
      started: false,
      reason: 'no-thread',
    });
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('asks the workspace policy as automation, since a server-started turn has no client', async () => {
    await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope });

    expect(mocks.orgGate).toHaveBeenCalledTimes(1);
    expect(mocks.orgGate.mock.calls[0]![2]).toMatchObject({ surface: 'automation' });
    await finishTurn();
  });

  it('starts nothing when the person fails the gates a turn passes', async () => {
    mocks.spendGate.mockResolvedValue(new Response(null, { status: 402 }));
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope })).toEqual({
      started: false,
      reason: 'refused',
    });
    expect(mocks.processRequest).not.toHaveBeenCalled();
  });

  it('refuses an account that may not start a turn', async () => {
    mocks.authGate.mockResolvedValue(null);
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope })).toEqual({
      started: false,
      reason: 'refused',
    });
    expect(mocks.thread).not.toHaveBeenCalled();
  });

  it('releases the reservation and starts nothing while another run holds the thread', async () => {
    mocks.admit.mockResolvedValue({ admitted: false, activeRun: { id: 'other' } });
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope })).toEqual({
      started: false,
      reason: 'busy',
    });
    expect(mocks.finalizeUsage).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed' }),
    );
    expect(mocks.runTurn).not.toHaveBeenCalled();
  });

  it('closes the run and releases the reservation when the durable start fails, with no inline retry', async () => {
    mocks.runTurn.mockRejectedValue(new Error('workflow platform down'));
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID, scope })).toEqual({
      started: false,
      reason: 'unavailable',
    });
    expect(mocks.transition).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ runId: 'run-1', state: 'failed' }),
    );
    expect(mocks.finalizeUsage).toHaveBeenCalled();
    expect(mocks.runTurn).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
  });
});
