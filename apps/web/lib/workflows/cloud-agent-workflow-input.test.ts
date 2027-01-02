import { contextPolicySnapshotFixture } from '@/lib/services/__tests__/fixtures/context-policy-snapshot';
import { createManagedToolInventoryMessage } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import { describe, expect, it } from 'vitest';

import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import type { ResumeApproval } from '@/app/api/llm/v1/chat/completions/lib/tool-loop';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import type { UsageAttribution } from '@/lib/billing/usage-attribution';
import {
  buildCloudAgentWorkflowInput,
  cloudAgentWorkflowBillingKey,
  CloudAgentWorkflowBillingUnavailableError,
  parseCloudAgentWorkflowInput,
  RESEARCH_CHECKPOINT_MAX_TOOL_CALL_ID_LENGTH,
  RESEARCH_CHECKPOINT_MAX_TOOL_CALL_IDS,
  rehydrateCloudAgentWorkflowRequest,
  type CloudAgentWorkflowInput,
  type SerializedFreeTrialReservation,
  type SerializedManagedUsageReservation,
} from './cloud-agent-workflow-input';
import {
  connectorToolPermissionsFromEntries,
  withWorkspaceToolRules,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import { MANAGED_TOOL_INVENTORY_MESSAGE_NAME } from '@/app/api/llm/v1/chat/completions/lib/managed-tool-inventory';
import { checkpointToolCallIds } from '@/app/api/llm/v1/chat/completions/lib/research-loop';
import { TEST_KILL_SWITCH_SUBJECT } from '@/app/api/llm/v1/chat/completions/lib/__fixtures__/kill-switch-subject';

const RUN_ID = '0190a000-0000-7000-8000-000000000001';

function makeProcessed(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'agi-work-request-1',
    managedUsage: {
      db: {} as ProcessedRequest['managedUsage'] extends infer T
        ? T extends { db: infer D }
          ? D
          : never
        : never,
      userId: 'user-1',
      idempotencyKey: 'agi.chat.web.request-1',
      requestHash: 'request-hash-1',
      leaseToken: '0190a000-0000-7000-8000-000000000002',
      estimatedCostCents: 12,
    },
    chatRequest: {
      model: 'fixture-model',
      messages: [{ role: 'user', content: 'inspect the repository' }],
      stream: true,
      work_mode: 'agiwork',
      web_search: true,
      web_fetch: true,
      code_execution: true,
    },
    conversationId: '0190a000-0000-7000-8000-000000000003',
    autoMemoryFacts: ['User prefers concise answers'],
    requestedModel: 'fixture-model',
    provider: 'openai',
    estimatedCostCents: 12,
    estimatedPromptTokens: 100,
    maxTokens: 4096,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'fixture-model',
    fallbackModels: [],
    subscriptionTier: 'max',
    resolvedTaskType: 'coding',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: true,
    indicResult: {
      isIndic: false,
      indicRatio: 0,
      indicCharCount: 0,
      totalCharCount: 10,
      dominantScript: null,
      scriptCounts: {
        devanagari: 0,
        bengali: 0,
        gurmukhi: 0,
        gujarati: 0,
        tamil: 0,
        telugu: 0,
        kannada: 0,
        malayalam: 0,
      },
    },
    llmRequest: {
      model: 'fixture-model',
      messages: [{ role: 'user', content: 'inspect the repository' }],
      max_tokens: 4096,
      stream: true,
    },
  };
}

const tools: WebMcpToolDef[] = [
  {
    qualifiedName: 'mcp__github__get_pull_request',
    serverId: 'github',
    toolName: 'get_pull_request',
    description: 'Read a pull request',
    origin: 'connector',
    inputSchema: { type: 'object', properties: { number: { type: 'number' } } },
  },
];

describe('cloud agent workflow input', () => {
  it('preserves a server retention pointer through serialization and rehydration', () => {
    const processed = makeProcessed();
    const reference = '0190a000-0000-4000-8000-000000000009';
    processed.llmRequest.messages.push({
      role: 'tool',
      content: 'retained result',
      tool_call_id: 'provider-local-id',
      __retainedToolResultReference: reference,
    });
    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed,
      mcpTools: tools,
      approvalMode: 'manual',
    });
    const restored = parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)));
    expect(restored.processed.llmRequest.messages.at(-1)?.__retainedToolResultReference).toBe(
      reference,
    );
    if (!processed.managedUsage) throw new Error('Managed billing fixture missing');
    expect(
      rehydrateCloudAgentWorkflowRequest(
        restored,
        processed.managedUsage.db,
      ).llmRequest.messages.at(-1)?.__retainedToolResultReference,
    ).toBe(reference);
  });
  it('carries the run’s Allow for this task grants across the invocation boundary', () => {
    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed: makeProcessed(),
      mcpTools: tools,
      approvalMode: 'manual',
      taskToolGrants: ['write_file'],
    });
    const restored = parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)));
    expect(restored.taskToolGrants).toEqual(['write_file']);
    expect(() =>
      parseCloudAgentWorkflowInput({
        ...JSON.parse(JSON.stringify(input)),
        taskToolGrants: Array.from({ length: 65 }, (_, index) => `tool_${index}`),
      }),
    ).toThrow();
  });

  it('round-trips the captured managed inventory slot and trusted context through the strict transport', () => {
    const processed = makeProcessed();
    processed.managedToolInventoryVersion = 2;
    const slot = createManagedToolInventoryMessage([], { variants: { 'chat.system': 2 } });
    processed.llmRequest.messages.unshift(slot);
    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed,
      mcpTools: tools,
      approvalMode: 'manual',
    });
    const restored = parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)));
    expect(restored.processed.managedToolInventoryVersion).toBe(2);
    expect(restored.processed.llmRequest.messages[0]).toEqual(slot);
    expect(processed.llmRequest.messages[0]).toEqual(slot);
  });

  it.each([999, '2'])('refuses an invalid trusted inventory context %s', (invalidVersion) => {
    const input = JSON.parse(
      JSON.stringify(
        buildCloudAgentWorkflowInput({
          runId: RUN_ID,
          userId: 'user-1',
          processed: makeProcessed(),
          mcpTools: tools,
          approvalMode: 'manual',
        }),
      ),
    );
    input.processed.managedToolInventoryVersion = invalidVersion;
    expect(() => parseCloudAgentWorkflowInput(input)).toThrow();
  });

  it.each([
    { role: 'system', name: 'caller-inventory', __managedToolInventoryVersion: 2 },
    {
      role: 'system',
      name: MANAGED_TOOL_INVENTORY_MESSAGE_NAME,
      __managedToolInventoryVersion: 999,
    },
    { role: 'system', name: MANAGED_TOOL_INVENTORY_MESSAGE_NAME },
    { role: 'user', name: MANAGED_TOOL_INVENTORY_MESSAGE_NAME, __managedToolInventoryVersion: 2 },
    { role: 'system', unrelatedField: true },
  ])('refuses invalid slot metadata without widening ordinary message fields', (invalidFields) => {
    const input = JSON.parse(
      JSON.stringify(
        buildCloudAgentWorkflowInput({
          runId: RUN_ID,
          userId: 'user-1',
          processed: makeProcessed(),
          mcpTools: tools,
          approvalMode: 'manual',
        }),
      ),
    );
    input.processed.llmRequest.messages.unshift({
      content: 'Invalid transport input.',
      ...invalidFields,
    });
    expect(() => parseCloudAgentWorkflowInput(input)).toThrow();
  });

  it('removes live database handles and round-trips trusted execution state', () => {
    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed: makeProcessed(),
      mcpTools: tools,
      approvalMode: 'manual',
    });

    expect(input.processed).not.toHaveProperty('managedUsage');
    expect(input.processed).not.toHaveProperty('freeTrial');
    expect(input.processed.autoMemoryFacts).toEqual(['User prefers concise answers']);
    expect(input.billing).toEqual({
      kind: 'managed',
      userId: 'user-1',
      idempotencyKey: 'agi.chat.web.request-1',
      requestHash: 'request-hash-1',
      leaseToken: '0190a000-0000-7000-8000-000000000002',
      estimatedCostCents: 12,
    });
    expect(parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)))).toEqual(input);
  });

  it('accepts every field the managed usage service puts on a reservation', () => {
    const processed = makeProcessed();
    const full: Required<SerializedManagedUsageReservation> = {
      kind: 'managed',
      userId: 'user-1',
      idempotencyKey: 'agi.chat.web.request-1',
      requestHash: 'request-hash-1',
      leaseToken: '0190a000-0000-7000-8000-000000000002',
      estimatedCostMicrousd: 120_000,
      estimatedCostCents: 12,
      provider: 'openai',
      model: 'fixture-model',
      quotaFeature: 'chat',
      routeId: 'openai/fixture-model',
      fundedByUsageCredits: true,
      attribution: {
        workload: 'research',
        projectId: 'project-1',
        sessionId: 'conversation-1',
        surface: 'mobile',
      } satisfies Required<UsageAttribution>,
      artifactSubjectKey: 'published:6f1c2a7e-0b1d-4c3e-9a8f-1234567890ab',
      unchargedDayMicrousd: 1_000,
      secondTry: true,
    };
    const { kind: _kind, ...reservation } = full;
    processed.managedUsage = { ...processed.managedUsage!, ...reservation };

    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed,
      mcpTools: tools,
      approvalMode: 'manual',
    });

    expect(input.billing).toEqual(full);
    expect(parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)))).toEqual(input);
  });

  it('accepts the server label the connector tool catalog puts on every connector tool', () => {
    const labelled: WebMcpToolDef[] = [{ ...tools[0]!, serverLabel: 'GitHub' }];

    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed: makeProcessed(),
      mcpTools: labelled,
      approvalMode: 'manual',
    });

    expect(input.mcpTools).toEqual(labelled);
    expect(parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)))).toEqual(input);
  });

  it('carries the saved connector verdicts so the durable loop enforces them too', () => {
    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed: makeProcessed(),
      mcpTools: tools,
      approvalMode: 'manual',
      connectorPermissions: connectorToolPermissionsFromEntries([
        { connectorId: 'github', toolName: 'delete_repository', level: 'deny' },
        { connectorId: 'github', toolName: 'get_pull_request', level: 'allow' },
      ]),
    });

    expect(input.connectorPermissions).toEqual([
      { connectorId: 'github', toolName: 'delete_repository', level: 'deny' },
      { connectorId: 'github', toolName: 'get_pull_request', level: 'allow' },
    ]);
    const restored = connectorToolPermissionsFromEntries(
      parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input))).connectorPermissions ?? [],
    );
    expect(restored.isConnectorToolDenied('github', 'delete_repository')).toBe(true);
    expect(restored.levelForConnectorTool('github', 'get_pull_request')).toBe('allow');
  });

  it('carries workspace tool rules across the durable boundary, the stricter verdict winning', () => {
    const effective = withWorkspaceToolRules(
      connectorToolPermissionsFromEntries([
        { connectorId: 'gmail', toolName: 'send_message', level: 'allow' },
        { connectorId: 'gmail', toolName: 'search_messages', level: 'allow' },
      ]),
      [
        { connectorId: 'gmail', toolName: '*write', level: 'ask' },
        { connectorId: 'slack', toolName: '*write', level: 'deny' },
      ],
    );
    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed: makeProcessed(),
      mcpTools: tools,
      approvalMode: 'manual',
      connectorPermissions: effective,
    });

    const restored = connectorToolPermissionsFromEntries(
      parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input))).connectorPermissions ?? [],
    );
    for (const [connectorId, toolName] of [
      ['gmail', 'send_message'],
      ['gmail', 'search_messages'],
      ['gmail', 'create_draft'],
      ['slack', 'post_message'],
    ] as const) {
      expect(restored.levelForConnectorTool(connectorId, toolName)).toBe(
        effective.levelForConnectorTool(connectorId, toolName),
      );
    }
    expect(restored.levelForConnectorTool('gmail', 'send_message')).toBe('ask');
    expect(restored.isConnectorToolDenied('slack', 'post_message')).toBe(true);
    expect(restored.entries.some((entry) => entry.level === 'deny')).toBe(true);
  });

  // AGI-126: a free-trial turn used to be refused here, which is what kept the
  // DEFAULT tier off the durable transport entirely.
  it('carries a free-trial reservation across the invocation boundary', () => {
    const processed = makeProcessed();
    delete processed.managedUsage;
    processed.freeTrial = {
      kind: 'free_trial',
      userId: 'user-1',
      requestId: 'agi-work-request-1',
      reservedMicrousd: 4_200,
    };

    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed,
      mcpTools: tools,
      approvalMode: 'manual',
    });

    expect(input.billing).toEqual({
      kind: 'free_trial',
      userId: 'user-1',
      requestId: 'agi-work-request-1',
      reservedMicrousd: 4_200,
    });
    expect(input.processed).not.toHaveProperty('freeTrial');
    expect(input.processed).not.toHaveProperty('managedUsage');
    expect(parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)))).toEqual(input);
  });

  it('rejects a workflow launch that carries no reservation at all', () => {
    const processed = makeProcessed();
    delete processed.managedUsage;

    expect(() =>
      buildCloudAgentWorkflowInput({
        runId: RUN_ID,
        userId: 'user-1',
        processed,
        mcpTools: [],
        approvalMode: 'auto',
      }),
    ).toThrow(CloudAgentWorkflowBillingUnavailableError);
  });

  it('refuses a reservation the workflow user does not own, on either tier', () => {
    const managed = makeProcessed();
    expect(() =>
      buildCloudAgentWorkflowInput({
        runId: RUN_ID,
        userId: 'attacker',
        processed: managed,
        mcpTools: [],
        approvalMode: 'auto',
      }),
    ).toThrow(/does not own the billing reservation/i);

    const free = makeProcessed();
    delete free.managedUsage;
    free.freeTrial = {
      kind: 'free_trial',
      userId: 'user-1',
      requestId: 'agi-work-request-1',
      reservedMicrousd: 10,
    };
    expect(() =>
      buildCloudAgentWorkflowInput({
        runId: RUN_ID,
        userId: 'attacker',
        processed: free,
        mcpTools: [],
        approvalMode: 'auto',
      }),
    ).toThrow(/does not own the billing reservation/i);
  });

  describe('rehydration decides which budget the tool loop enforces', () => {
    it('puts a managed reservation back on processed.managedUsage only', () => {
      const input = buildCloudAgentWorkflowInput({
        runId: RUN_ID,
        userId: 'user-1',
        processed: makeProcessed(),
        mcpTools: [],
        approvalMode: 'auto',
      });
      const db = {} as never;

      const rehydrated = rehydrateCloudAgentWorkflowRequest(input, db);

      expect(rehydrated.managedUsage).toMatchObject({
        db,
        userId: 'user-1',
        idempotencyKey: 'agi.chat.web.request-1',
      });
      expect(rehydrated.managedUsage).not.toHaveProperty('kind');
      expect(rehydrated.freeTrial).toBeUndefined();
      expect(cloudAgentWorkflowBillingKey(input.billing)).toBe('agi.chat.web.request-1');
    });

    // The metering proof for AGI-126. `tool-loop.ts` reads `processed.freeTrial`
    // to apply the free output-budget cap and `processed.managedUsage` to reserve
    // per provider step. Rehydrating a free reservation onto `managedUsage`, as
    // the unconditional `{ db, ...input.billing }` spread did, makes a durable
    // free turn skip the free cap entirely: durable AND unmetered.
    it('puts a free-trial reservation back on processed.freeTrial only', () => {
      const processed = makeProcessed();
      delete processed.managedUsage;
      processed.freeTrial = {
        kind: 'free_trial',
        userId: 'user-1',
        requestId: 'agi-work-request-1',
        reservedMicrousd: 4_200,
      };
      const input = buildCloudAgentWorkflowInput({
        runId: RUN_ID,
        userId: 'user-1',
        processed,
        mcpTools: [],
        approvalMode: 'auto',
      });

      const rehydrated = rehydrateCloudAgentWorkflowRequest(input, {} as never);

      expect(rehydrated.freeTrial).toEqual({
        kind: 'free_trial',
        userId: 'user-1',
        requestId: 'agi-work-request-1',
        reservedMicrousd: 4_200,
      });
      expect(rehydrated.managedUsage).toBeUndefined();
      expect(cloudAgentWorkflowBillingKey(input.billing)).toBe('agi-work-request-1');
    });
  });

  it.each([
    ['an ordinary tool-using chat turn', 'chat' as const],
    ['a plain OpenAI-compatible caller with no work mode', undefined],
  ])('admits %s now that durability is not AGI Work-only', (_label, workMode) => {
    const processed = makeProcessed();
    processed.chatRequest.work_mode = workMode;

    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed,
      mcpTools: [],
      approvalMode: 'auto',
    });

    expect(input.processed.chatRequest.work_mode).toBe(workMode);
  });

  it('accepts every field a full mcp tool, resume, and free-trial reservation carry', () => {
    const fullTool: Required<WebMcpToolDef> = {
      qualifiedName: 'mcp__github__get_pull_request',
      serverId: 'github',
      toolName: 'get_pull_request',
      description: 'Read a pull request',
      origin: 'connector',
      serverLabel: 'GitHub',
      inputSchema: { type: 'object', properties: { number: { type: 'number' } } },
      annotations: { readOnlyHint: true },
      googleUserData: true,
    };
    const fullResume: Required<ResumeApproval> = {
      approvals: [{ toolCallId: 'call-1', decision: 'approved' }],
      cloudComputerActions: { 'call-1': 'send' },
      cloudComputerSites: { 'call-1': 'https://forms.example.com' },
      shownContentHashes: { 'call-1': 'a'.repeat(64) },
      unreadMail: ['call-2'],
      inputResponses: [
        {
          toolCallId: 'call-2',
          inputResponses: { field: 'value' },
          requestState: 'pending',
          round: 1,
        },
      ],
      deviceResults: [{ toolCallId: 'call-3', content: 'file contents', isError: false }],
      callerResults: [{ tool_call_id: 'call-4', content: 'browser contents' }],
      callerObservations: [
        { text: 'Browser observation', images: [{ base64: 'fixture', mime_type: 'image/png' }] },
      ],
      guidance: 'Retry with the corrected input',
    };
    const fullContinuation: Required<NonNullable<CloudAgentWorkflowInput['continuation']>> = {
      eventSessionId: 'session-1',
      eventTurnId: 'turn-1',
      initialEventSequence: 9,
      initialCompletedSteps: 2,
      invocationContinuation: true,
      resume: fullResume,
      resumedFromPause: { guidance: 'Focus on pricing' },
    };
    const fullFreeTrial: Required<SerializedFreeTrialReservation> = {
      kind: 'free_trial',
      userId: 'user-1',
      requestId: 'agi-work-request-1',
      reservedMicrousd: 4_200,
      unmetered: true,
      eventBudget: { reservedMicrousd: 4_200 },
      promotion: {
        promotionId: 'promotion-1',
        credentialId: 'promotion-account',
        isolated: true,
        reservedMicrousd: 150_000,
      },
      fundingClass: 'early_access',
      disabledFeatures: ['search'],
      conversationId: 'conversation-1',
      surface: 'mobile',
      heldAtCap: true,
      secondTry: true,
    };
    const processed = makeProcessed();
    delete processed.managedUsage;
    processed.freeTrial = fullFreeTrial;

    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed,
      mcpTools: [fullTool],
      approvalMode: 'manual',
      continuation: fullContinuation,
      predecessorApproval: {
        checkpointId: '0190a000-0000-7000-8000-000000000004',
        leaseToken: '0190a000-0000-7000-8000-000000000005',
      },
    });

    expect(input.mcpTools).toEqual([fullTool]);
    expect(input.continuation).toEqual(fullContinuation);
    expect(input.billing).toEqual(fullFreeTrial);
    expect(parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)))).toEqual(input);
  });

  it('round-trips invocation and approval continuation cursors', () => {
    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed: makeProcessed(),
      mcpTools: tools,
      approvalMode: 'manual',
      continuation: {
        eventSessionId: 'session-1',
        eventTurnId: 'turn-1',
        initialEventSequence: 9,
        initialCompletedSteps: 2,
        invocationContinuation: true,
        resume: { approvals: [{ toolCallId: 'call-1', decision: 'approved' }] },
      },
      predecessorApproval: {
        checkpointId: '0190a000-0000-7000-8000-000000000004',
        leaseToken: '0190a000-0000-7000-8000-000000000005',
      },
    });

    expect(parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)))).toEqual(input);
  });

  it('keeps approval resumes visible while bounded invocation continuations stay quiet', () => {
    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed: makeProcessed(),
      mcpTools: tools,
      approvalMode: 'manual',
      continuation: {
        eventSessionId: 'session-1',
        eventTurnId: 'turn-1',
        initialEventSequence: 9,
        initialCompletedSteps: 2,
        invocationContinuation: false,
        resume: { approvals: [{ toolCallId: 'call-1', decision: 'approved' }] },
      },
    });

    expect(parseCloudAgentWorkflowInput(input).continuation?.invocationContinuation).toBe(false);
  });

  it('carries the prompt cache scope the request processor resolved', () => {
    const processed = makeProcessed();
    const promptCacheScope: Required<
      NonNullable<ProcessedRequest['llmRequest']['promptCacheScope']>
    > = {
      organizationId: '0190a000-0000-7000-8000-000000000006',
      userId: 'user-1',
      workspaceId: 'workspace-1',
      privacyClass: 'zero_retention',
      reuse: 'conversation',
      promptVersion: 'prompt-2026-09-01',
      recentSessions: { personal: 3, shared: 1 },
      repliesRecordEffort: true,
    };
    processed.llmRequest.usePromptCache = false;
    processed.llmRequest.promptCacheScope = promptCacheScope;

    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed,
      mcpTools: tools,
      approvalMode: 'manual',
    });

    expect(input.processed.llmRequest.promptCacheScope).toEqual(promptCacheScope);
    expect(parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)))).toEqual(input);
  });
});

describe('research checkpoint durable transport', () => {
  const baseCheckpoint = {
    stage: 'gathering' as const,
    round: 2,
    iteration: 3,
    startedAtMs: 1_000,
    nextEventSequence: 12,
    nextOperationOrdinal: 4,
    plan: [],
    sources: [],
    messages: [{ role: 'user' as const, content: 'research these pages' }],
    totalSearches: 1,
    totalFetches: 1,
    rewritesUsed: 0,
    newSourcesPerRound: [1],
    cutShortReason: null,
    lastTurnError: null,
    sensitiveSourceAvailable: false,
    untrustedContentInContext: true,
  };

  function researchInput(checkpoint: Record<string, unknown>): unknown {
    return JSON.parse(
      JSON.stringify({
        ...buildCloudAgentWorkflowInput({
          runId: RUN_ID,
          userId: 'user-1',
          processed: makeProcessed(),
          mcpTools: tools,
          approvalMode: 'manual',
        }),
        research: { connectorIds: [], fileSources: [], checkpoint },
      }),
    );
  }

  it('carries what became of the file search across the hand-off', () => {
    const input = researchInput(baseCheckpoint) as { research: Record<string, unknown> };
    input.research['fileOutcome'] = 'failed';

    expect(parseCloudAgentWorkflowInput(input).research?.fileOutcome).toBe('failed');
  });

  it('carries the tool call ids a research run has used across the hand-off', () => {
    const parsed = parseCloudAgentWorkflowInput(
      researchInput({ ...baseCheckpoint, toolCallIds: ['gemini-tool-1', 'gemini-tool-2'] }),
    );

    expect(parsed.research?.checkpoint?.toolCallIds).toEqual(['gemini-tool-1', 'gemini-tool-2']);
  });

  it('still accepts a checkpoint saved before it carried tool call ids', () => {
    const parsed = parseCloudAgentWorkflowInput(researchInput(baseCheckpoint));

    expect(parsed.research?.checkpoint?.toolCallIds).toBeUndefined();
  });

  it('accepts a checkpoint holding exactly as many tool call ids as the cap allows', () => {
    const toolCallIds = Array.from(
      { length: RESEARCH_CHECKPOINT_MAX_TOOL_CALL_IDS },
      (_, i) => `id-${i}`,
    );

    const parsed = parseCloudAgentWorkflowInput(researchInput({ ...baseCheckpoint, toolCallIds }));

    expect(parsed.research?.checkpoint?.toolCallIds).toEqual(toolCallIds);
  });

  it.each([
    ['at the cap', RESEARCH_CHECKPOINT_MAX_TOOL_CALL_IDS],
    ['above the cap', RESEARCH_CHECKPOINT_MAX_TOOL_CALL_IDS * 3],
  ])('accepts the tool call ids a run writes %s', (_label, count) => {
    const providerIds = Array.from({ length: count }, (_, i) => `gemini-tool-${i + 1}`);
    const runIds = [
      ...providerIds,
      ...Array.from({ length: count }, () => crypto.randomUUID()),
      'x'.repeat(RESEARCH_CHECKPOINT_MAX_TOOL_CALL_ID_LENGTH + 1),
    ];

    const toolCallIds = checkpointToolCallIds(runIds, new Set(['gemini-tool-1']));
    const parsed = parseCloudAgentWorkflowInput(researchInput({ ...baseCheckpoint, toolCallIds }));

    expect(parsed.research?.checkpoint?.toolCallIds).toEqual(
      providerIds.slice(1, RESEARCH_CHECKPOINT_MAX_TOOL_CALL_IDS + 1),
    );
  });

  it('keeps every id a run writes while they fit under the cap', () => {
    const runIds = ['gemini-tool-1', crypto.randomUUID(), 'gemini-tool-2'];

    expect(checkpointToolCallIds(runIds, new Set(['gemini-tool-2']))).toEqual(runIds.slice(0, 2));
  });

  it.each([
    ['a non-string id', [7]],
    ['an empty id', ['']],
    [
      'an id longer than the schema allows',
      ['x'.repeat(RESEARCH_CHECKPOINT_MAX_TOOL_CALL_ID_LENGTH + 1)],
    ],
    ['a list longer than a run can produce', Array.from({ length: 193 }, (_, i) => `id-${i}`)],
  ])('rejects a checkpoint whose tool call ids hold %s', (_label, toolCallIds) => {
    expect(() =>
      parseCloudAgentWorkflowInput(researchInput({ ...baseCheckpoint, toolCallIds })),
    ).toThrow();
  });
});

describe('context policy snapshot durable transport', () => {
  it.each(['managed', 'free_trial'] as const)('preserves the original snapshot on %s', (kind) => {
    const processed = makeProcessed();
    const snapshot = contextPolicySnapshotFixture();
    processed.contextPolicySnapshot = snapshot;
    if (kind === 'free_trial') {
      delete processed.managedUsage;
      processed.freeTrial = {
        kind: 'free_trial',
        userId: 'user-1',
        requestId: 'agi-work-request-1',
        reservedMicrousd: 10,
      };
    }
    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed,
      mcpTools: [],
      approvalMode: 'auto',
    });
    const transported = parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input)));
    const rehydrated = rehydrateCloudAgentWorkflowRequest(transported, {} as never);
    expect(rehydrated.contextPolicySnapshot).toEqual(snapshot);
    expect(processed.contextPolicySnapshot).toBe(snapshot);
    expect(transported.billing.kind).toBe(kind);
  });
});
