import { describe, expect, it } from 'vitest';

import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import {
  buildCloudAgentWorkflowInput,
  parseCloudAgentWorkflowInput,
  rehydrateCloudAgentWorkflowRequest,
} from '../cloud-agent-workflow-input';
import { workflowContinuation } from '../cloud-agent-workflow-continuation';

const RUN_ID = '0190a000-0000-7000-8000-000000000011';

type ManagedDb = NonNullable<ProcessedRequest['managedUsage']>['db'];

function processedTurn(): ProcessedRequest {
  return {
    chatSurface: 'web' as const,
    requestId: 'trust-request-1',
    managedUsage: {
      db: {} as ManagedDb,
      userId: 'user-1',
      idempotencyKey: 'agi.chat.web.trust-1',
      requestHash: 'request-hash-1',
      leaseToken: '0190a000-0000-7000-8000-000000000012',
      estimatedCostCents: 12,
    },
    chatRequest: {
      model: 'fixture-model',
      messages: [{ role: 'user', content: 'total the ledger' }],
      stream: true,
      work_mode: 'agiwork',
      code_execution: true,
    },
    conversationId: '0190a000-0000-7000-8000-000000000013',
    requestedModel: 'fixture-model',
    provider: 'openai',
    estimatedCostCents: 12,
    estimatedPromptTokens: 100,
    maxTokens: 4096,
    usedFallback: false,
    originalModel: 'fixture-model',
    fallbackModels: [],
    subscriptionTier: 'max',
    resolvedTaskType: 'analysis',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: {
      isIndic: false,
      indicRatio: 0,
      indicCharCount: 0,
      totalCharCount: 16,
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
      messages: [{ role: 'user', content: 'total the ledger' }],
      max_tokens: 4096,
      stream: true,
    },
  } as unknown as ProcessedRequest;
}

function continueFrom(
  serving: ProcessedRequest,
  turnTrust?: { untrusted: boolean; shownUrls: string[]; searchUrls?: string[] },
) {
  const input = buildCloudAgentWorkflowInput({
    runId: RUN_ID,
    userId: 'user-1',
    processed: processedTurn(),
    mcpTools: [],
    approvalMode: 'auto',
  });
  return workflowContinuation(
    parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input))),
    serving,
    {
      sessionId: 'session-1',
      turnId: 'turn-1',
      nextEventSequence: 7,
      completedSteps: 30,
      messages: [{ role: 'user', content: 'total the ledger' }],
      ...(turnTrust ? { turnTrust } : {}),
    },
  );
}

describe('turn trust across a wall-clock continuation', () => {
  it('a failover copy made before outside content arrived still continues as untrusted', () => {
    // `serving` is the spread copy a failover made; the loop marked the original.
    const serving = processedTurn();
    const snapshot = {
      untrusted: true,
      shownUrls: ['https://person.example/'],
      searchUrls: ['https://result.example/page'],
    };

    const next = continueFrom(serving, snapshot);
    const restored = rehydrateCloudAgentWorkflowRequest(
      parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(next))),
      {} as ManagedDb,
    );

    expect(restored.turnTrust).toEqual(snapshot);
    expect(restored.untrustedContextPresent).toBe(true);
  });

  it('a clean checkpoint does not mark the continuation untrusted', () => {
    const next = continueFrom(processedTurn(), { untrusted: false, shownUrls: [] });
    const restored = rehydrateCloudAgentWorkflowRequest(
      parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(next))),
      {} as ManagedDb,
    );

    expect(restored.turnTrust).toEqual({ untrusted: false, shownUrls: [] });
    expect(restored.untrustedContextPresent).not.toBe(true);
  });

  it('keeps who the operator switches are read for, so switchable tools are not refused (S-F57)', () => {
    const subject = {
      userId: 'user-1',
      workspaceId: null,
      role: null,
      plan: 'max',
      region: null,
      country: 'US',
      surface: 'web',
      clientVersion: '2.4.1',
    };
    const input = buildCloudAgentWorkflowInput({
      runId: RUN_ID,
      userId: 'user-1',
      processed: { ...processedTurn(), killSwitchSubject: subject },
      mcpTools: [],
      approvalMode: 'auto',
    });
    const restored = rehydrateCloudAgentWorkflowRequest(
      parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify(input))),
      {} as ManagedDb,
    );

    expect(restored.killSwitchSubject).toEqual(subject);
  });
});
