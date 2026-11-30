import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  authGate: vi.fn(),
  thread: vi.fn(),
  processRequest: vi.fn(),
  admit: vi.fn(),
  startWorkflow: vi.fn(),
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

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/app/api/llm/v1/chat/completions/lib/auth-gate', () => ({ runAuthGate: mocks.authGate }));
vi.mock('@/app/api/llm/v1/chat/completions/lib/turn-slot', () => ({
  withManagedTurnSlot: (_scope: unknown, run: () => Promise<unknown>) => run(),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/request-processor', () => ({
  processRequest: mocks.processRequest,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/request-surface', () => ({
  resolveAuthenticatedSurface: () => 'web',
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/conversation-turn-admission', () => ({
  admitConversationTurn: mocks.admit,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/settle-refused-free-trial', () => ({
  settleRefusedFreeTrial: mocks.settleTrial,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-loop', () => ({
  loadMcpToolDefs: async () => [],
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions', () => ({
  loadConnectorToolPermissions: async () => ({}),
  scopeConnectorPermissionsToTurn: () => ({
    isConnectorToolDenied: () => false,
    isConnectorDenied: () => false,
  }),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/connector-tool-session-grants', () => ({
  managedConversationGrantScope: () => ({}),
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/tool-approval-policy', () => ({
  hostedToolRunsUnasked: () => true,
  loadToolApprovalPolicy: async () => ({}),
  turnToolApprovalPolicy: (_account: unknown, _agent: unknown, attendance: string) => ({
    attendance,
  }),
}));
vi.mock('@/lib/connectors/connector-capability', () => ({
  connectorsAllowedForTurn: async () => false,
}));
vi.mock('@/lib/user-connector-tools', () => ({ loadUserConnectorToolDefs: async () => [] }));
vi.mock('@/lib/web-search/required-search', () => ({
  substituteGatedWebSearchTool: (tools: unknown) => tools,
}));
vi.mock('@/lib/web-search/web-search-tool', () => ({
  WEB_SEARCH_TOOL: 'web_search',
  webSearchBackendConfigured: () => true,
}));
vi.mock('@/lib/services/free-plan-entitlements', () => ({ getCustomRemoteMcpLimit: () => null }));
vi.mock('@/lib/cors', () => ({ getSecurityHeaders: () => ({}) }));
vi.mock('@/lib/managed-compute-gate', () => ({
  buildManagedComputeGateResponse: mocks.managedGate,
  buildOrganizationPolicyGateResponse: mocks.orgGate,
  buildSpendLimitGateResponse: mocks.spendGate,
  resolveWorkspaceControlsForRequest: mocks.controls,
}));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: async () => ({
    db: { query: mocks.query },
    userId: USER_ID,
    organizationId: null,
  }),
}));
vi.mock('@/lib/services/cloud-agent-run-service', () => ({
  transitionCloudAgentRun: mocks.transition,
}));
vi.mock('@/lib/services/custom-agent-service', () => ({ readAgentThread: mocks.thread }));
vi.mock('@/lib/services/managed-usage-request-service', () => ({
  finalizeManagedUsageRequest: mocks.finalizeUsage,
  markManagedUsageProviderStarted: mocks.markStarted,
}));
vi.mock('@/lib/workflows/start-cloud-agent-workflow', () => ({
  startCloudAgentWorkflowExecution: mocks.startWorkflow,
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

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authGate.mockResolvedValue({
    ok: true,
    userId: USER_ID,
    subscription: { plan_tier: 'max' },
  });
  mocks.thread.mockResolvedValue({ agentId: AGENT_ID, conversationId: CONVERSATION_ID });
  mocks.managedGate.mockReturnValue(null);
  mocks.orgGate.mockResolvedValue(null);
  mocks.spendGate.mockResolvedValue(null);
  mocks.controls.mockResolvedValue({ ok: true, controls: null });
  mocks.query.mockResolvedValue([
    { id: 'm2', role: 'assistant', content: 'I will carry on when you hand control back.' },
    { id: 'm1', role: 'user', content: 'Sign in to the dashboard and read me the totals.' },
  ]);
  mocks.processRequest.mockResolvedValue(processedRequest());
  mocks.admit.mockResolvedValue({ admitted: true, run: { id: 'run-1' } });
  mocks.startWorkflow.mockResolvedValue({
    workflowRunId: 'wf-1',
    readable: { cancel: vi.fn().mockResolvedValue(undefined) },
    cancel: vi.fn(),
  });
  mocks.transition.mockResolvedValue(undefined);
  mocks.markStarted.mockResolvedValue(undefined);
  mocks.finalizeUsage.mockResolvedValue(undefined);
});

describe('startAgentContinuation', () => {
  it('starts a durable turn in the agent thread, and nowhere else', async () => {
    const result = await startAgentContinuation({ request: request(), agentId: AGENT_ID });

    expect(result).toEqual({ started: true, runId: 'run-1' });
    const [synthetic, , options] = mocks.processRequest.mock.calls[0]!;
    const body = (await (synthetic as NextRequest).json()) as {
      conversation_id: string;
      assistant_parent_id: string;
      user_message?: unknown;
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
    expect(mocks.startWorkflow).toHaveBeenCalledTimes(1);
    expect(mocks.startWorkflow.mock.calls[0]![0]).toMatchObject({
      runId: 'run-1',
      userId: USER_ID,
      approvalMode: 'manual',
    });
  });

  it('marks the continuation as the platform speaking and saves no message as the person', async () => {
    await startAgentContinuation({ request: request(), agentId: AGENT_ID });

    const [synthetic] = mocks.processRequest.mock.calls[0]!;
    const body = (await (synthetic as NextRequest).json()) as {
      messages: { role: string; content: string }[];
      user_message?: unknown;
    };
    expect(body.user_message).toBeUndefined();
    expect(body.messages.map((message) => message.content)).toEqual([
      'Sign in to the dashboard and read me the totals.',
      'I will carry on when you hand control back.',
      COMPUTER_HANDOVER_NOTICE,
    ]);
    expect(COMPUTER_HANDOVER_NOTICE).toMatch(/person did not type this/i);
    expect(body.messages.at(-1)?.role).toBe('user');
    for (const [sql] of mocks.query.mock.calls) {
      expect(String(sql)).not.toMatch(/insert|update|delete/i);
    }
  });

  it('starts nothing for an agent with no thread', async () => {
    mocks.thread.mockResolvedValue(null);
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID })).toEqual({
      started: false,
      reason: 'no-thread',
    });
    expect(mocks.startWorkflow).not.toHaveBeenCalled();
  });

  it('starts nothing when the person fails the gates a turn passes', async () => {
    mocks.spendGate.mockResolvedValue(new Response(null, { status: 402 }));
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID })).toEqual({
      started: false,
      reason: 'refused',
    });
    expect(mocks.processRequest).not.toHaveBeenCalled();
  });

  it('refuses a request that does not authenticate', async () => {
    mocks.authGate.mockResolvedValue({ ok: false, response: new Response(null, { status: 401 }) });
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID })).toEqual({
      started: false,
      reason: 'refused',
    });
    expect(mocks.thread).not.toHaveBeenCalled();
  });

  it('releases the reservation and starts nothing while another run holds the thread', async () => {
    mocks.admit.mockResolvedValue({ admitted: false, activeRun: { id: 'other' } });
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID })).toEqual({
      started: false,
      reason: 'busy',
    });
    expect(mocks.finalizeUsage).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'failed' }),
    );
    expect(mocks.startWorkflow).not.toHaveBeenCalled();
  });

  it('closes the run and releases the reservation when the durable start fails, with no inline retry', async () => {
    mocks.startWorkflow.mockRejectedValue(new Error('workflow platform down'));
    expect(await startAgentContinuation({ request: request(), agentId: AGENT_ID })).toEqual({
      started: false,
      reason: 'unavailable',
    });
    expect(mocks.transition).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ runId: 'run-1', state: 'failed' }),
    );
    expect(mocks.finalizeUsage).toHaveBeenCalled();
    expect(mocks.startWorkflow).toHaveBeenCalledTimes(1);
  });
});
