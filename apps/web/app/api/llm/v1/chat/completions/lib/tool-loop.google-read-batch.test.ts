import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';

const provider = vi.hoisted(() => ({ stream: vi.fn() }));
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type E2BRuntimeModule = typeof import('@/lib/e2b/runtime');

vi.mock('server-only', () => ({}));
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: provider.stream,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<E2BRuntimeModule>()),
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));

import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import { runToolLoop, type ConnectorToolExecutor } from './tool-loop';
import {
  EMPTY_CONNECTOR_TOOL_PERMISSIONS,
  type ConnectorToolPermissions,
} from './connector-tool-permissions';
import { classifyToolLoopInputs } from './tool-loop-routing';
import { resolveConnectorToolMetadata } from './tool-metadata';
import { gateHeldForInjection, resolveToolCallGate } from './tool-call-gate';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

// WEB-CONNECTOR-READ-ASKS-HIGH-RISK-01: the step seen in the local app, a
// Contacts search, a Calendar list and a Drive search requested together under
// the Auto level with every Google connector connected and nothing saved.
// Annotations are the ones Google's servers return from tools/list.
const READ_ONLY_HINTS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

function googleTool(
  serverId: string,
  toolName: string,
  annotations: Record<string, unknown> = READ_ONLY_HINTS,
): WebMcpToolDef {
  return {
    qualifiedName: `mcp__${serverId}__${toolName}`,
    serverId,
    toolName,
    description: `Google ${toolName}`,
    origin: 'connector',
    serverLabel: serverId,
    inputSchema: { type: 'object', properties: { query: { type: 'string' } } },
    annotations,
    googleUserData: true,
  };
}

const CONTACTS_SEARCH = googleTool('google-contacts', 'search_contacts');
const CALENDAR_LIST = googleTool('google-calendar', 'list_events');
const DRIVE_SEARCH = googleTool('google-drive', 'search_files');
const READ_BATCH = [CONTACTS_SEARCH, CALENDAR_LIST, DRIVE_SEARCH];

// Drive tools AGI holds no metadata for, as Google's server describes them.
const DRIVE_CREATE = googleTool('google-drive', 'create_file', {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: true,
});
const DRIVE_TRASH = googleTool('google-drive', 'trash_file', {
  readOnlyHint: false,
  destructiveHint: true,
  openWorldHint: false,
});
const GMAIL_SEND = googleTool('gmail', 'send_message', {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: true,
});

const ALL_TOOLS = [...READ_BATCH, DRIVE_CREATE, DRIVE_TRASH, GMAIL_SEND];

function sse(events: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')),
      );
      controller.close();
    },
  });
}

function oneStepCalling(tools: readonly WebMcpToolDef[]) {
  return sse([
    {
      choices: [
        {
          delta: {
            tool_calls: tools.map((tool, index) => ({
              index,
              id: `call-${tool.toolName}`,
              type: 'function',
              function: { name: tool.qualifiedName, arguments: '{"query":"planning review"}' },
            })),
          },
          index: 0,
        },
      ],
      model: 'fixture-model',
    },
    { choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }], model: 'fixture-model' },
  ]);
}

function finalAnswer() {
  return sse([
    {
      choices: [{ delta: { content: 'Here is what I found.' }, finish_reason: 'stop', index: 0 }],
      model: 'fixture-model',
    },
  ]);
}

function makeProcessed(): ProcessedRequest {
  const messages = [{ role: 'user', content: 'Who is in my planning review and what files?' }];
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'google-read-batch',
    chatRequest: { model: 'fixture-model', messages, stream: true },
    conversationId: undefined,
    requestedModel: 'fixture-model',
    provider: 'anthropic',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 512,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'fixture-model',
    resolvedTaskType: 'general',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    // The turn is limited to models that keep Google data out of training, so
    // the Google connector runs rather than refusing.
    googleUserData: true,
    llmRequest: { model: 'fixture-model', messages, max_tokens: 512, stream: true },
  } as ProcessedRequest;
}

interface ApprovalCard {
  tool_call_id: string;
  name: string;
  risk_tier: string;
  destructive: boolean;
  reason?: string;
  approval_scopes?: string[];
  task_scope?: true;
}

// A kept conversation where a connector tool's answer can be remembered, so a
// card offers every scope the call allows.
const REMEMBERING_PERMISSIONS: ConnectorToolPermissions = {
  ...EMPTY_CONNECTOR_TOOL_PERMISSIONS,
  canRememberApproval: () => true,
  sessionGrantsAvailable: true,
};

async function runStep(
  calls: readonly WebMcpToolDef[],
  policy: ToolApprovalPolicy,
  connectorPermissions: ConnectorToolPermissions = REMEMBERING_PERMISSIONS,
): Promise<{ cards: ApprovalCard[]; executed: string[] }> {
  provider.stream.mockResolvedValueOnce(oneStepCalling(calls)).mockResolvedValueOnce(finalAnswer());
  const executor = vi.fn<ConnectorToolExecutor>(async () => ({
    handled: true,
    content: 'one result',
    isError: false,
  }));
  const approvalMode = classifyToolLoopInputs(ALL_TOOLS, undefined, policy).approvalMode;
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of runToolLoop(makeProcessed(), {
    approvalMode,
    mcpTools: ALL_TOOLS,
    userId: 'user-1',
    connectorExecutor: executor,
    toolApprovalPolicy: policy,
    connectorPermissions,
    onApprovalCheckpoint: vi.fn().mockResolvedValue(undefined),
  })) {
    output += decoder.decode(chunk);
  }
  const cards: ApprovalCard[] = [];
  for (const line of output.split('\n')) {
    if (!line.startsWith('data: ') || !line.includes('x_tool_approval_request')) continue;
    const event = JSON.parse(line.slice('data: '.length)) as {
      choices: { delta: { x_tool_approval_request?: ApprovalCard } }[];
    };
    const card = event.choices[0]?.delta.x_tool_approval_request;
    if (card) cards.push(card);
  }
  return {
    cards,
    executed: executor.mock.calls.map(([serverId, toolName]) => `${serverId}/${toolName}`),
  };
}

const POLICIES_THAT_RUN_READS: readonly ToolApprovalPolicy[] = [
  'autonomous',
  'auto_approve_read_only',
];

describe('WEB-CONNECTOR-READ-ASKS-HIGH-RISK-01: declared Google reads in one step', () => {
  beforeEach(() => provider.stream.mockReset());

  it.each(POLICIES_THAT_RUN_READS)('runs all three reads unasked under %s', async (policy) => {
    const { cards, executed } = await runStep(READ_BATCH, policy);
    expect(cards).toEqual([]);
    expect(executed.sort()).toEqual([
      'google-calendar/list_events',
      'google-contacts/search_contacts',
      'google-drive/search_files',
    ]);
  });

  it('runs a follow-up Drive search alone unasked under Auto', async () => {
    const { cards, executed } = await runStep([DRIVE_SEARCH], 'autonomous');
    expect(cards).toEqual([]);
    expect(executed).toEqual(['google-drive/search_files']);
  });

  it('asks before every read under Ask every time, naming each as a low-risk read', async () => {
    const { cards, executed } = await runStep(READ_BATCH, 'ask_every_time');
    expect(executed).toEqual([]);
    expect(cards).toHaveLength(3);
    for (const card of cards) {
      expect(card).toMatchObject({
        risk_tier: 'low',
        destructive: false,
        reason: 'approval_level',
      });
    }
  });

  it('asks before a Drive tool AGI holds no metadata for, with its real tier', async () => {
    const { cards, executed } = await runStep([DRIVE_CREATE], 'autonomous');
    expect(executed).toEqual([]);
    expect(cards).toEqual([
      expect.objectContaining({
        name: DRIVE_CREATE.qualifiedName,
        risk_tier: 'high',
        destructive: true,
        reason: 'approval_level',
        approval_scopes: ['once', 'session', 'always'],
        task_scope: true,
      }),
    ]);
  });

  it('names a destructive Drive tool critical, never the unreviewed high default', async () => {
    const { cards } = await runStep([DRIVE_TRASH], 'autonomous');
    expect(cards).toEqual([
      expect.objectContaining({
        name: DRIVE_TRASH.qualifiedName,
        risk_tier: 'critical',
        destructive: true,
        reason: 'always_asks',
      }),
    ]);
  });

  it('runs the reads and asks before an undeclared Drive tool beside them for the outside content', async () => {
    const { cards, executed } = await runStep([...READ_BATCH, DRIVE_CREATE], 'autonomous');
    expect(executed.sort()).toEqual([
      'google-calendar/list_events',
      'google-contacts/search_contacts',
      'google-drive/search_files',
    ]);
    expect(cards).toEqual([
      expect.objectContaining({
        name: DRIVE_CREATE.qualifiedName,
        risk_tier: 'high',
        destructive: true,
        reason: 'untrusted_content_can_send',
        approval_scopes: ['once'],
      }),
    ]);
    expect(cards[0]).not.toHaveProperty('task_scope');
  });

  it('asks before a send in the same step as the reads, for the outside content they bring', async () => {
    const { cards } = await runStep([...READ_BATCH, GMAIL_SEND], 'autonomous');
    expect(cards).toEqual([
      expect.objectContaining({
        name: GMAIL_SEND.qualifiedName,
        risk_tier: 'high',
        destructive: true,
        reason: 'untrusted_content_can_send',
        approval_scopes: ['once'],
      }),
    ]);
    // A task grant reaches the gate as a saved allow, which rank 7 still asks
    // for while the injection check holds, so offering one would mislead.
    expect(cards[0]).not.toHaveProperty('task_scope');
  });
});

describe('the read and write groups of the tool permissions dialog', () => {
  // The capabilities route groups a connector's tools by this owner, the same
  // table the gate reads, so a declared Gmail read never lands under writes.
  it.each([
    ['gmail', 'get_draft', 'read'],
    ['gmail', 'list_filters', 'read'],
    ['gmail', 'search_threads', 'read'],
    ['gmail', 'create_draft', 'write'],
    ['gmail', 'send_message', 'external_send'],
    ['google-calendar', 'list_events', 'read'],
    ['google-drive', 'search_files', 'read'],
  ] as const)('%s %s resolves as %s', (connectorId, toolName, actionClass) => {
    expect(resolveConnectorToolMetadata(connectorId, toolName).actionClass).toBe(actionClass);
  });
});

describe('an injection-held ask in a manual-mode turn reads like the same ask under auto', () => {
  // Web search creates an egress path, so under read-only auto-approval the
  // injection check holds for it once outside content is in the run. A turn
  // with connector tools runs in manual mode, where rank 11 decides it.
  const request = {
    qualifiedName: 'web_search',
    savedLevel: undefined,
    batchIntroducesUntrustedContent: false,
  };
  const context = (approvalMode: 'auto' | 'manual') => ({
    approvalMode,
    toolApprovalPolicy: 'auto_approve_read_only' as const,
    unattended: false,
    deviceHostPresent: false,
    cloudHostPresent: false,
    untrustedContentInContext: true,
    sensitiveSourceAvailable: true,
  });

  it('asks at rank 11 in manual mode, marked as held for the injection check', () => {
    const gate = resolveToolCallGate(request, context('manual'));
    expect(gate).toEqual({
      verdict: 'ask',
      reason: 'manual_approval_mode',
      rank: 11,
      heldForInjection: true,
    });
    expect(gateHeldForInjection(gate)).toBe(true);
  });

  it('asks at rank 12 in auto mode for the same reason', () => {
    const gate = resolveToolCallGate(request, context('auto'));
    expect(gate).toEqual({ verdict: 'ask', reason: 'lethal_trifecta', rank: 12 });
    expect(gateHeldForInjection(gate)).toBe(true);
  });

  it('leaves an ordinary manual-mode ask unmarked', () => {
    const gate = resolveToolCallGate(request, {
      ...context('manual'),
      untrustedContentInContext: false,
    });
    expect(gate).toEqual({ verdict: 'allow', reason: 'account_default_read_only', rank: 10 });
    const undeclared = resolveToolCallGate(
      { ...request, qualifiedName: 'mcp__fixture-custom__search' },
      { ...context('manual'), untrustedContentInContext: false },
    );
    expect(undeclared).toEqual({ verdict: 'ask', reason: 'manual_approval_mode', rank: 11 });
    expect(gateHeldForInjection(undeclared)).toBe(false);
  });
});
