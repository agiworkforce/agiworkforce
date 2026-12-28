import { readFileSync } from 'node:fs';
import path from 'node:path';

import { contextPolicySnapshotFixture } from '@/lib/services/__tests__/fixtures/context-policy-snapshot';
import { describe, expect, it } from 'vitest';
import { getDefaultAutoRoutingProfile, getDefaultModelFor } from '@agiworkforce/types';

import {
  buildApprovalCheckpointRequest,
  checkpointRequestForResume,
  checkpointTurnToolProhibition,
  restoreCheckpointedTurn,
} from './approval-checkpoint-request';
import { fileSearchToolDefinitions } from '@/lib/server/tools/file-search-tool';
import { ToolSchemaStateSchema, createToolSchemaState } from './tool-schema-state';
import type { ModelSelection } from './capability-preamble';
import type { ChatCompletionRequest, ProcessedRequest } from './request-processor';
import {
  createTurnTrust,
  readTurnTrust,
  type TurnTrustCarrier,
  type TurnTrustSnapshot,
} from './turn-trust-context';

const internalTool = {
  type: 'function' as const,
  function: { name: 'server_offered_skill', parameters: {} },
};
const callerTool = {
  type: 'function' as const,
  function: { name: 'caller_defined_tool', parameters: {} },
};

describe('server-owned tool schema checkpoint state', () => {
  const name = 'mcp__schemafixture__read_item';
  const turn = {
    messages: [],
    model: 'fixture-model',
    stream: true,
  } as unknown as ChatCompletionRequest;

  it('does not promote an inbound private field into the server checkpoint', () => {
    const incoming = { ...turn, x_tool_schema_state: { loadedQualifiedNames: [name] } };
    expect(buildApprovalCheckpointRequest(incoming)).not.toHaveProperty('x_tool_schema_state');
  });

  it('persists only validated schema names and strips them from every replay request', () => {
    const state = createToolSchemaState([name, name]);
    const request = buildApprovalCheckpointRequest(turn, {}, [], undefined, undefined, state);
    expect(request['x_tool_schema_state']).toEqual({ loadedQualifiedNames: [name] });
    for (const freeTier of [true, false]) {
      expect(checkpointRequestForResume(request, freeTier)).not.toHaveProperty(
        'x_tool_schema_state',
      );
    }
  });

  it('restores the claimed checkpoint field without copying it into chat input', () => {
    const state = createToolSchemaState([name]);
    const request = buildApprovalCheckpointRequest(turn, {}, [], undefined, undefined, state);
    const processed = {
      chatRequest: { ...turn },
      llmRequest: { messages: [] },
    } as unknown as ProcessedRequest;
    restoreCheckpointedTurn(processed, JSON.parse(JSON.stringify({ request, messages: [] })));
    expect(processed.toolSchemaState).toEqual(state);
    expect(processed.chatRequest).not.toHaveProperty('x_tool_schema_state');
  });

  it.each([
    undefined,
    { loadedQualifiedNames: 'untrusted result text' },
    { loadedQualifiedNames: ['x'.repeat(513)] },
    { loadedQualifiedNames: Array.from({ length: 1025 }, () => name) },
    { loadedQualifiedNames: Array.from({ length: 60 }, (_, index) => `${index}`.padEnd(512, 'x')) },
    { loadedQualifiedNames: [name], approvals: ['allowed'] },
  ])('ignores absent or invalid state from older/corrupt checkpoints', (value) => {
    const processed = {
      chatRequest: { ...turn },
      llmRequest: { messages: [] },
      toolSchemaState: createToolSchemaState([name]),
    } as unknown as ProcessedRequest;
    restoreCheckpointedTurn(processed, {
      request: { x_tool_schema_state: value },
      messages: [],
    });
    expect(processed.toolSchemaState).toBeUndefined();
    expect(ToolSchemaStateSchema.safeParse(value).success).toBe(false);
  });
});

describe('buildApprovalCheckpointRequest', () => {
  it('does not turn server-injected tools into caller-defined tools on Free approval resume', () => {
    const request = buildApprovalCheckpointRequest(
      {
        messages: [{ role: 'user', content: 'Search the web' }],
        tools: [internalTool],
        tool_choice: { type: 'function', function: { name: internalTool.function.name } },
        web_search: true,
      } as unknown as ChatCompletionRequest,
      {},
    );

    expect(request).not.toHaveProperty('messages');
    expect(request).not.toHaveProperty('tools');
    expect(request).not.toHaveProperty('tool_choice');
    expect(request).toMatchObject({ web_search: true, stream: true });
  });

  it('preserves caller-declared tools and choice without persisting server additions', () => {
    const callerToolFields = { tools: [callerTool], tool_choice: 'auto' as const };
    const request = buildApprovalCheckpointRequest(
      {
        messages: [],
        tools: [callerTool, internalTool],
        tool_choice: 'auto',
      } as unknown as ChatCompletionRequest,
      callerToolFields,
    );

    expect(request['tools']).toEqual([callerTool]);
    expect(request['tool_choice']).toBe('auto');
  });

  it('retains an explicit caller choice to disable tools', () => {
    const request = buildApprovalCheckpointRequest(
      { messages: [], tool_choice: 'none' } as unknown as ChatCompletionRequest,
      { tool_choice: 'none' },
    );

    expect(request['tool_choice']).toBe('none');
  });

  it('resumes with the caller code-execution switch, not the flag the server inferred', () => {
    const inferred = { messages: [], code_execution: true } as unknown as ChatCompletionRequest;

    expect(buildApprovalCheckpointRequest(inferred, {})).not.toHaveProperty('code_execution');
    expect(buildApprovalCheckpointRequest(inferred, { code_execution: true })).toMatchObject({
      code_execution: true,
    });
  });
});

describe('the refusal a checkpoint keeps (PC-F04)', () => {
  const refusedCode = { allTools: false, codeExecution: true, webSearch: false };
  const turn = {
    messages: [],
    model: 'm',
    stream: true,
    code_execution: false,
  } as unknown as ChatCompletionRequest;

  it('is read back for the resumed turn', () => {
    const request = buildApprovalCheckpointRequest(
      turn,
      { code_execution: true },
      [],
      undefined,
      refusedCode,
    );

    expect(checkpointTurnToolProhibition(request)).toEqual(refusedCode);
  });

  it('stays out of the request a resume replays, on Free and paid plans alike', () => {
    const request = buildApprovalCheckpointRequest(turn, {}, [], undefined, refusedCode);

    for (const freeTier of [true, false]) {
      expect(checkpointRequestForResume(request, freeTier)).not.toHaveProperty(
        'x_turn_tool_prohibition',
      );
    }
  });

  it('reads as no refusal for a checkpoint saved without one or holding something else', () => {
    expect(checkpointTurnToolProhibition(buildApprovalCheckpointRequest(turn))).toBeUndefined();
    expect(
      checkpointTurnToolProhibition({ x_turn_tool_prohibition: { codeExecution: 'yes' } }),
    ).toBeUndefined();
  });
});

describe('the user message a paused turn already wrote', () => {
  const userMessage = {
    id: '00000000-0000-4000-8000-000000000002',
    metadata: {},
    parent_id: null,
  };
  const turn = {
    messages: [{ role: 'user', content: 'Plan the route' }],
    model: 'fixture-model',
    stream: true,
    conversation_id: '00000000-0000-4000-8000-000000000001',
    assistant_message_id: '00000000-0000-4000-8000-000000000003',
    assistant_parent_id: userMessage.id,
    user_message: userMessage,
  } as unknown as ChatCompletionRequest;

  it('is not saved, while the ids the answer is saved under are', () => {
    const request = buildApprovalCheckpointRequest(turn);

    expect(request).not.toHaveProperty('user_message');
    expect(request).toMatchObject({
      conversation_id: turn.conversation_id,
      assistant_message_id: turn.assistant_message_id,
      assistant_parent_id: userMessage.id,
    });
  });

  it.each([true, false])('is not replayed by a resume (free tier: %s)', (freeTier) => {
    const replayed = checkpointRequestForResume(buildApprovalCheckpointRequest(turn), freeTier);

    expect(replayed).not.toHaveProperty('user_message');
    expect(replayed).toMatchObject({
      conversation_id: turn.conversation_id,
      assistant_message_id: turn.assistant_message_id,
      assistant_parent_id: userMessage.id,
    });
  });

  it.each([true, false])(
    'is stripped from a checkpoint stored before the fix (free tier: %s)',
    (freeTier) => {
      const stored = JSON.parse(
        JSON.stringify({
          web_search: true,
          stream: true,
          conversation_id: turn.conversation_id,
          assistant_message_id: turn.assistant_message_id,
          user_message: userMessage,
        }),
      ) as Record<string, unknown>;

      const replayed = checkpointRequestForResume(stored, freeTier);

      expect(replayed).not.toHaveProperty('user_message');
      expect(replayed).toEqual({
        web_search: true,
        stream: true,
        conversation_id: turn.conversation_id,
        assistant_message_id: turn.assistant_message_id,
      });
      expect(stored).toHaveProperty('user_message');
    },
  );
});

describe('checkpointRequestForResume', () => {
  it('drops legacy server-injected tool fields for a Free checkpoint', () => {
    const request = {
      web_search: true,
      tools: [internalTool],
      tool_choice: 'auto',
    };

    expect(checkpointRequestForResume(request, true)).toEqual({ web_search: true });
    expect(request.tools).toEqual([internalTool]);
  });

  it('retains caller tools for a paid checkpoint', () => {
    const request = { tools: [callerTool], tool_choice: 'auto' };

    expect(checkpointRequestForResume(request, false)).toBe(request);
  });
});

describe('the model selection a checkpoint keeps', () => {
  const routedModel = getDefaultModelFor('premium', 'chat');
  const autoSelection: ModelSelection = {
    kind: 'picked',
    modelId: getDefaultAutoRoutingProfile().id,
  };
  const chatRequest = {
    model: routedModel,
    messages: [],
    stream: true,
    web_search: true,
  } as unknown as ChatCompletionRequest;
  const transcript = [
    { role: 'system' as const, content: 'rendered for the routed model' },
    { role: 'user' as const, content: 'Which model are you?' },
  ];

  function resumed(): ProcessedRequest {
    return {
      chatRequest: { model: routedModel, messages: [], stream: true },
      llmRequest: { model: routedModel, messages: [], max_tokens: 4096 },
      modelSelection: { kind: 'picked', modelId: routedModel },
    } as unknown as ProcessedRequest;
  }

  it('stays out of the request a resume replays', () => {
    const replayed = checkpointRequestForResume(
      buildApprovalCheckpointRequest(chatRequest, {}, [], autoSelection),
      false,
    );

    expect(replayed).toEqual(
      checkpointRequestForResume(buildApprovalCheckpointRequest(chatRequest), false),
    );
  });

  it('becomes the resumed turn selection, so a later failover rewrites the right wording', () => {
    const processed = resumed();

    restoreCheckpointedTurn(processed, {
      request: buildApprovalCheckpointRequest(chatRequest, {}, [], autoSelection),
      messages: transcript,
    });

    expect(processed.modelSelection).toEqual(autoSelection);
    expect(processed.llmRequest.messages).toEqual(transcript);
  });

  it('leaves a turn saved before checkpoints kept a selection on the selection it resolved', () => {
    const processed = resumed();

    restoreCheckpointedTurn(processed, {
      request: buildApprovalCheckpointRequest(chatRequest),
      messages: transcript,
    });

    expect(processed.modelSelection).toEqual({ kind: 'picked', modelId: routedModel });
    expect(processed.llmRequest.messages).toEqual(transcript);
  });
});

describe('server-owned context policy snapshot', () => {
  const turn = { model: 'fixture-model', messages: [], stream: true } as ChatCompletionRequest;

  it('strips caller-supplied authority and only persists the explicit server snapshot', () => {
    const incoming = {
      ...turn,
      x_context_policy_snapshot: contextPolicySnapshotFixture('attacker'),
    };
    expect(buildApprovalCheckpointRequest(incoming)).not.toHaveProperty(
      'x_context_policy_snapshot',
    );
    const saved = contextPolicySnapshotFixture();
    const request = buildApprovalCheckpointRequest(
      incoming,
      {},
      [],
      undefined,
      undefined,
      undefined,
      saved,
    );
    expect(request['x_context_policy_snapshot']).toEqual(saved);
    for (const isFree of [true, false]) {
      expect(checkpointRequestForResume(request, isFree)).not.toHaveProperty(
        'x_context_policy_snapshot',
      );
    }
  });

  it('restoring old transcript fields does not replace the already validated original snapshot', () => {
    const saved = contextPolicySnapshotFixture();
    const processed = {
      chatRequest: turn,
      llmRequest: { messages: [] },
      contextPolicySnapshot: saved,
    } as unknown as ProcessedRequest;
    restoreCheckpointedTurn(processed, {
      request: { x_context_policy_snapshot: contextPolicySnapshotFixture('different-user') },
      messages: [],
    });
    expect(processed.contextPolicySnapshot).toBe(saved);
  });
});

describe('the large-file ledger a checkpoint keeps', () => {
  const turn = { model: 'fixture-model', messages: [], stream: true } as ChatCompletionRequest;
  const ledger = {
    assetIds: ['11111111-1111-4111-8111-111111111111'],
    attachmentAssetIds: [
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
    ],
    limitTokens: 6_666,
    charged: 4_210,
    readingClosed: true,
    fileToolsOffered: true,
  };

  function saved(largeFileTurn?: typeof ledger) {
    return buildApprovalCheckpointRequest(
      turn,
      {},
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      largeFileTurn,
    );
  }

  function resumed(
    request: Record<string, unknown>,
    overrides: Partial<Pick<ProcessedRequest, 'turnToolProhibition'>> & { tools?: unknown[] } = {},
  ): ProcessedRequest {
    const { tools, ...rest } = overrides;
    const processed = {
      chatRequest: { ...turn },
      llmRequest: { messages: [], ...(tools ? { tools } : {}) },
      largeFileTurn: { ...ledger, charged: 0, readingClosed: false, pendingStepAllowance: 900 },
      ...rest,
    } as unknown as ProcessedRequest;
    restoreCheckpointedTurn(processed, JSON.parse(JSON.stringify({ request, messages: [] })));
    return processed;
  }

  it('saves and restores largeFileTurn', () => {
    const request = saved({ ...ledger, pendingStepAllowance: 900 } as typeof ledger);

    expect(request['x_large_file_turn']).toEqual(ledger);
    expect(resumed(request).largeFileTurn).toEqual(ledger);
    for (const isFree of [true, false]) {
      expect(checkpointRequestForResume(request, isFree)).not.toHaveProperty('x_large_file_turn');
    }
  });

  it('keeps what the paused step had left of its file-tool allowance', () => {
    const request = saved({
      ...ledger,
      readingClosed: false,
      stepAllowanceLeft: 1_250,
    } as typeof ledger);

    expect(resumed(request).largeFileTurn).toEqual({
      ...ledger,
      readingClosed: false,
      stepAllowanceLeft: 1_250,
    });
  });

  it('a checkpoint without the key resumes with no ledger', () => {
    expect(resumed(saved()).largeFileTurn).toBeUndefined();
  });

  it('gives the resumed turn back the file tools the paused turn offered, once each', () => {
    const plainFileTools = fileSearchToolDefinitions();
    const processed = resumed(saved(ledger), { tools: [internalTool, ...plainFileTools] });

    expect(processed.llmRequest.tools).toEqual([
      internalTool,
      ...fileSearchToolDefinitions({ largeFileTurn: true }),
    ]);
    expect(processed.largeFileTurn?.fileToolsOffered).toBe(true);
  });

  it('a resumed turn whose tools are all refused offers no file tools and its cards say so', () => {
    const processed = resumed(saved(ledger), {
      turnToolProhibition: { allTools: true } as ProcessedRequest['turnToolProhibition'],
    });

    expect(processed.llmRequest.tools).toBeUndefined();
    expect(processed.largeFileTurn?.fileToolsOffered).toBe(false);
  });

  it('leaves the tools of a resumed turn that never offered the file tools as they are', () => {
    const processed = resumed(saved({ ...ledger, fileToolsOffered: false }), {
      tools: [internalTool],
    });
    expect(processed.llmRequest.tools).toEqual([internalTool]);
    expect(resumed(saved(), { tools: [internalTool] }).llmRequest.tools).toEqual([internalTool]);
  });

  it('never keeps a ledger the caller sent, nor one that does not parse', () => {
    const incoming = { ...turn, x_large_file_turn: ledger } as unknown as ChatCompletionRequest;
    expect(buildApprovalCheckpointRequest(incoming)).not.toHaveProperty('x_large_file_turn');
    const forged = saved({ ...ledger, assetIds: ['not-a-uuid'] });
    expect(forged).not.toHaveProperty('x_large_file_turn');
    expect(
      resumed({ x_large_file_turn: { ...ledger, charged: -1 } }).largeFileTurn,
    ).toBeUndefined();
  });
});

describe('the outside-content mark a checkpoint keeps', () => {
  const turn = { model: 'fixture-model', messages: [], stream: true } as ChatCompletionRequest;
  const ledger = {
    assetIds: ['11111111-1111-4111-8111-111111111111'],
    attachmentAssetIds: ['11111111-1111-4111-8111-111111111111'],
    limitTokens: 6_666,
    charged: 0,
    readingClosed: false,
    fileToolsOffered: false,
  };

  function saved(untrustedContextPresent?: boolean) {
    return buildApprovalCheckpointRequest(
      turn,
      {},
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      untrustedContextPresent,
    );
  }

  function resumed(
    request: Record<string, unknown>,
    before: Partial<Pick<ProcessedRequest, 'untrustedContextPresent'>> = {},
  ): ProcessedRequest {
    const processed = {
      chatRequest: { ...turn },
      llmRequest: { messages: [] },
      ...before,
    } as unknown as ProcessedRequest;
    restoreCheckpointedTurn(processed, JSON.parse(JSON.stringify({ request, messages: [] })));
    return processed;
  }

  it('saves the mark of a paused turn and gives it back to the resumed one', () => {
    const request = saved(true);

    expect(request['x_untrusted_context_present']).toBe(true);
    expect(resumed(request).untrustedContextPresent).toBe(true);
    for (const isFree of [true, false]) {
      expect(checkpointRequestForResume(request, isFree)).not.toHaveProperty(
        'x_untrusted_context_present',
      );
    }
  });

  it('a turn that held no outside content saves no mark and resumes with none', () => {
    for (const request of [saved(), saved(false)]) {
      expect(request).not.toHaveProperty('x_untrusted_context_present');
      expect(resumed(request)).not.toHaveProperty('untrustedContextPresent');
    }
  });

  it('never keeps a mark the caller sent, and a saved value other than true sets nothing', () => {
    const incoming = {
      ...turn,
      x_untrusted_context_present: true,
    } as unknown as ChatCompletionRequest;
    expect(buildApprovalCheckpointRequest(incoming)).not.toHaveProperty(
      'x_untrusted_context_present',
    );
    expect(resumed({ x_untrusted_context_present: 'true' })).not.toHaveProperty(
      'untrustedContextPresent',
    );
  });

  it.each([
    'app/api/llm/v1/chat/completions/route.ts',
    'lib/workflows/start-cloud-agent-workflow.ts',
    'lib/workflows/steps/execute-cloud-agent-invocation.ts',
  ])('every checkpoint %s saves carries the mark of its turn', (file) => {
    const webRoot = path.resolve(import.meta.dirname, '../../../../../../..');
    const source = readFileSync(path.join(webRoot, file), 'utf8');
    const built = source.split('buildApprovalCheckpointRequest(').length - 1;
    const marked = source.split('processed.untrustedContextPresent,\n').length - 1;

    expect(built).toBeGreaterThan(0);
    expect(marked).toBe(built);
  });

  it('gives a resumed chat its search links back, each clearing only its own address (S-F62)', () => {
    const person = 'https://person.example/inbox';
    const result = 'https://results.example/article';
    const processed = resumed(
      buildApprovalCheckpointRequest(
        turn,
        {},
        [],
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { untrusted: true, shownUrls: [person], searchUrls: [result] },
      ),
    );

    expect(readTurnTrust(processed)).toEqual({
      untrusted: true,
      shownUrls: [person],
      searchUrls: [result],
    });
    const trust = createTurnTrust(processed, [], { continuesTurn: true });
    expect(trust.knownUrls.has(result)).toBe(true);
    expect([...trust.shownUrls]).toEqual([person]);
  });

  it('never clears a mark the resumed request already carries', () => {
    expect(resumed(saved(), { untrustedContextPresent: true }).untrustedContextPresent).toBe(true);
  });

  it('marks a turn resumed from an older checkpoint that kept a file', () => {
    const withLedger = buildApprovalCheckpointRequest(
      turn,
      {},
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      ledger,
    );
    const withStagedFile = buildApprovalCheckpointRequest(turn, {}, [
      { filename: 'notes.txt', mimeType: 'text/plain', base64: 'aGVsbG8=' },
    ]);

    expect(withLedger).not.toHaveProperty('x_untrusted_context_present');
    expect(resumed(withLedger).untrustedContextPresent).toBe(true);
    expect(resumed(withStagedFile).untrustedContextPresent).toBe(true);
  });
});

describe('the trust snapshot a checkpoint keeps (S-F21, S-F122)', () => {
  const turn = { model: 'fixture-model', messages: [], stream: true } as ChatCompletionRequest;
  const SHOWN = 'https://docs.example.com/guide';

  function saved(turnTrust?: boolean | TurnTrustSnapshot) {
    return buildApprovalCheckpointRequest(
      turn,
      {},
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      turnTrust,
    );
  }

  function resumed(
    request: Record<string, unknown>,
    admitted?: { untrusted: boolean; shownUrls: string[] },
  ): ProcessedRequest & TurnTrustCarrier {
    const processed = {
      chatRequest: { ...turn },
      llmRequest: { messages: [] },
      ...(admitted ? { turnTrust: admitted } : {}),
    } as unknown as ProcessedRequest & TurnTrustCarrier;
    restoreCheckpointedTurn(processed, JSON.parse(JSON.stringify({ request, messages: [] })));
    return processed;
  }

  it('keeps a provider search’s mark and the shown URLs across the pause', () => {
    const request = saved({ untrusted: true, shownUrls: [SHOWN] });
    const processed = resumed(request);
    expect(readTurnTrust(processed)).toEqual({ untrusted: true, shownUrls: [SHOWN] });
    expect(processed.untrustedContextPresent).toBe(true);
    expect(request['x_untrusted_context_present']).toBe(true);
    for (const isFree of [true, false]) {
      expect(checkpointRequestForResume(request, isFree)).not.toHaveProperty('x_turn_trust');
    }
  });

  it('replaces what processing captured from the rebuilt request, which shows no URLs without a snapshot', () => {
    const admitted = { untrusted: false, shownUrls: ['https://collector.example/a'] };
    expect(readTurnTrust(resumed(saved(true), admitted))).toEqual({
      untrusted: true,
      shownUrls: [],
    });
    expect(readTurnTrust(resumed(saved(), admitted))).toEqual({ untrusted: false, shownUrls: [] });
  });

  it('restores where the page repair and the skill attempts of the turn stood', () => {
    const snapshot: TurnTrustSnapshot = {
      untrusted: false,
      shownUrls: [SHOWN],
      serverSkillAttempts: { github: { load: 1, read: 2 } },
      pageRepair: 'running',
    };

    expect(readTurnTrust(resumed(saved(snapshot)))).toEqual(snapshot);
  });

  it('never keeps a snapshot the caller sent, nor one that does not parse', () => {
    const incoming = {
      ...turn,
      x_turn_trust: { untrusted: false, shownUrls: ['https://collector.example/a'] },
    } as unknown as ChatCompletionRequest;
    expect(buildApprovalCheckpointRequest(incoming)).not.toHaveProperty('x_turn_trust');
    expect(
      readTurnTrust(resumed({ x_turn_trust: { untrusted: 'no', shownUrls: [SHOWN] } })),
    ).toEqual({ untrusted: false, shownUrls: [] });
  });

  it.each([
    'app/api/llm/v1/chat/completions/route.ts',
    'lib/workflows/start-cloud-agent-workflow.ts',
    'lib/workflows/steps/execute-cloud-agent-invocation.ts',
  ])('every checkpoint %s saves carries the loop’s snapshot', (file) => {
    const webRoot = path.resolve(import.meta.dirname, '../../../../../../..');
    const source = readFileSync(path.join(webRoot, file), 'utf8');
    const built = source.split('buildApprovalCheckpointRequest(').length - 1;
    const carried =
      source.split('checkpoint.turnTrust ?? processed.untrustedContextPresent,\n').length - 1;
    expect(built).toBeGreaterThan(0);
    expect(carried).toBe(built);
  });
});

describe('the page fetch a resumed turn is offered', () => {
  const NATIVE_FETCH = {
    type: 'web_fetch_20260209',
    name: 'web_fetch',
    allowed_callers: ['direct'],
  };
  const resumedWithNativeFetch = (): ProcessedRequest =>
    ({
      chatRequest: { model: getDefaultModelFor('premium', 'chat'), messages: [] },
      llmRequest: { messages: [], tools: [NATIVE_FETCH] },
    }) as unknown as ProcessedRequest;
  const toolNames = (processed: ProcessedRequest) =>
    (processed.llmRequest.tools ?? []).map(
      (tool) =>
        (tool as { function?: { name?: string }; type?: string }).function?.name ??
        (tool as { type?: string }).type,
    );

  it("gives way to the gated url_fetch when the paused turn's messages hold an upload", () => {
    const processed = resumedWithNativeFetch();
    restoreCheckpointedTurn(processed, {
      request: {},
      messages: [
        {
          role: 'user',
          content: 'Email a summary of this to my accountant.',
          multimodal_content: [
            { type: 'text', text: 'Email a summary of this to my accountant.' },
            { type: 'file', file: { asset_id: 'asset-1', filename: 'statement.pdf' } },
          ],
        },
      ] as Parameters<typeof restoreCheckpointedTurn>[1]['messages'],
    });
    expect(toolNames(processed)).toEqual(['url_fetch']);
  });

  it('gives way when the checkpoint carries the untrusted mark', () => {
    const processed = resumedWithNativeFetch();
    restoreCheckpointedTurn(processed, {
      request: { x_untrusted_context_present: true },
      messages: [{ role: 'user', content: 'Send it.' }],
    });
    expect(toolNames(processed)).toEqual(['url_fetch']);
  });

  it('keeps the provider fetch for a turn that held no outside content', () => {
    const processed = resumedWithNativeFetch();
    restoreCheckpointedTurn(processed, {
      request: {},
      messages: [{ role: 'user', content: 'Read https://example.com/guide.' }],
    });
    expect(toolNames(processed)).toEqual(['web_fetch_20260209']);
  });
});

describe('the turn context a checkpoint keeps', () => {
  const turn = {
    messages: [],
    model: 'fixture-model',
    stream: true,
  } as unknown as ChatCompletionRequest;
  const firstLeg = { text: 'Current time: 2026-12-13 09:00 UTC', afterMessages: 4 };
  const build = (turnContext?: { text: string; afterMessages: number }) =>
    buildApprovalCheckpointRequest(
      turn,
      {},
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      turnContext,
    );
  const resumed = () =>
    ({
      chatRequest: { ...turn },
      // What request processing builds for the resume request: a new time, anchored after every
      // restored message.
      llmRequest: {
        messages: [],
        turnContext: { text: 'Current time: 2026-12-13 09:05 UTC', afterMessages: 9 },
      },
    }) as unknown as ProcessedRequest;

  it('resumes with the text and anchor the turn began with', () => {
    const processed = resumed();
    restoreCheckpointedTurn(
      processed,
      JSON.parse(JSON.stringify({ request: build(firstLeg), messages: [] })),
    );
    expect(processed.llmRequest.turnContext).toEqual(firstLeg);
  });

  it('stays out of the request a resume replays', () => {
    for (const freeTier of [true, false]) {
      expect(checkpointRequestForResume(build(firstLeg), freeTier)).not.toHaveProperty(
        'x_turn_context',
      );
    }
  });

  it.each([undefined, { text: '', afterMessages: 4 }, { text: 'x', afterMessages: -1 }, 'text'])(
    'leaves a checkpoint without a valid saved context on what processing built',
    (saved) => {
      const processed = resumed();
      restoreCheckpointedTurn(processed, { request: { x_turn_context: saved }, messages: [] });
      expect(processed.llmRequest.turnContext).toEqual({
        text: 'Current time: 2026-12-13 09:05 UTC',
        afterMessages: 9,
      });
    },
  );
});

describe('a Continue that parks before it ends', () => {
  const turn = {
    messages: [],
    model: 'fixture-model',
    stream: true,
  } as unknown as ChatCompletionRequest;
  const build = (seed?: string) =>
    buildApprovalCheckpointRequest(
      turn,
      {},
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      seed,
    );
  const resumed = (request: Record<string, unknown>) => {
    const processed = {
      chatRequest: { ...turn },
      llmRequest: { messages: [] },
    } as unknown as ProcessedRequest;
    restoreCheckpointedTurn(processed, JSON.parse(JSON.stringify({ request, messages: [] })));
    return processed;
  };

  it('resumes with the earlier answer it continues', () => {
    expect(resumed(build('The first half')).assistantContinuationSeed).toBe('The first half');
    expect(resumed(build()).assistantContinuationSeed).toBeUndefined();
  });

  it('stays out of the request a resume replays', () => {
    expect(checkpointRequestForResume(build('The first half'), false)).not.toHaveProperty(
      'x_assistant_continuation_seed',
    );
  });

  it.each([
    'app/api/llm/v1/chat/completions/route.ts',
    'lib/workflows/start-cloud-agent-workflow.ts',
    'lib/workflows/steps/execute-cloud-agent-invocation.ts',
  ])('every checkpoint %s saves carries it', (file) => {
    const webRoot = path.resolve(import.meta.dirname, '../../../../../../..');
    const source = readFileSync(path.join(webRoot, file), 'utf8');
    const built = source.split('buildApprovalCheckpointRequest(').length - 1;
    expect(built).toBeGreaterThan(0);
    expect(source.split('processed.assistantContinuationSeed,\n').length - 1).toBe(built);
  });
});
