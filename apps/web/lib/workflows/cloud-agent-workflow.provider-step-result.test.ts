import { describe, expect, it } from 'vitest';

import type {
  CollectedProviderLine,
  ToolLoopProviderStepResult,
  ToolLoopToolResult,
} from '@/app/api/llm/v1/chat/completions/lib/tool-loop';
import {
  parseCloudAgentProviderStepResult,
  parseCloudAgentToolResult,
} from './steps/execute-cloud-agent-invocation';

/**
 * The durable workflow's `providerExecutor` and `toolExecutor` validate every
 * completed step against a `.strict()` Zod schema before it can reach the
 * tool loop. Those schemas are hand-copied shapes of `ToolLoopProviderStepResult`
 * and `ToolLoopToolResult` (tool-loop.ts) -- see schema-key-guard.ts for the
 * compile-time guard that keeps them in sync. This file is the runtime half:
 * it builds the producer's FULL shape and proves the schema still parses it.
 *
 * `accumulateObservedProviderUsage` (managed-usage-accounting-service.ts)
 * always attaches `routeId` and `costSource` to a `providerCallObservations`
 * entry once a pricing context is supplied, and conditionally attaches
 * `upstreamProvider` / `providerReportedCostUsd`; a schema that did not list
 * all four rejected every completed step with a ZodError, which the durable
 * operation executor collapsed into a generic message the client rendered as
 * "No response was returned" -- for any provider, since pricing is attached
 * on every completed step.
 */
function fullLine(): Required<CollectedProviderLine> {
  return {
    line: 'data: {"choices":[{"delta":{"content":"hi"}}]}\n',
    publicTextDelta: 'hi',
    reasoningDelta: 'hi',
    toolCallDelta: true,
    serverToolStart: { toolCallId: 'call-1', name: 'web_search' },
    serverToolResults: [
      {
        toolCallId: 'call-1',
        name: 'web_search',
        sources: [{ url: 'https://example.com', title: 'Example', snippet: 'a snippet' }],
        elapsedMs: 42,
      },
    ],
    providerToolRan: true,
    serverFetchSources: [{ url: 'https://example.com/page', title: 'Example page' }],
    serverFetchToolCallId: 'call-2',
    toolCallDrafts: [{ index: 0, name: 'execute_code' }],
    searchActivity: false,
  };
}

function fullStepResult(): Required<ToolLoopProviderStepResult> {
  return {
    lines: [fullLine()],
    providerError: { message: 'Provider stopped the stream.', code: 'stopped', retryable: false },
    finishReason: 'end_turn',
    pendingToolCalls: [{ id: 'call-1', qualifiedName: 'web_search', args: { query: 'weather' } }],
    textContent: 'The answer is here.',
    publicTextTail: 'here.',
    generatedFileRefs: [
      { provider: 'google', filename: 'chart.png', containerId: 'c1', fileId: 'f1' },
    ],
    thinkingBlocks: [{ type: 'thinking', thinking: 'reasoning...', signature: 'sig' }],
    blockOrder: [
      { type: 'thinking', index: 0 },
      { type: 'text', start: 0, end: 19 },
      { type: 'tool_use', id: 'call-1' },
    ],
    canonicalText: 'The answer is here.',
    usage: {
      providerCalls: 1,
      inputTokens: 100,
      outputTokens: 20,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      cacheWrite1hTokens: 0,
      reasoningTokens: 0,
      providerCostDollars: 0.002,
      providerCallObservations: [
        {
          inputTokens: 100,
          outputTokens: 20,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          cacheWrite1hTokens: 0,
          reasoningTokens: 0,
          provider: 'google',
          model: 'fixture-flash-model',
          costDollars: 0.002,
          costSource: 'estimated',
          routeId: 'google/fixture-flash-model',
          upstreamProvider: 'anthropic',
          providerReportedCostUsd: 0.0019,
        },
      ],
    },
    providerTrace: {
      chunks: 3,
      textChunks: 1,
      textChars: 19,
      thinkingChunks: 0,
      thinkingChars: 0,
      toolStarts: 1,
      stopChunks: 1,
      wireEvents: 3,
      upstreamModel: 'fixture-flash-model',
      upstreamProvider: 'anthropic',
      upstreamFrameShape: {
        frames: 2,
        contentFrames: 1,
        contentChars: 19,
        reasoningFrames: 0,
        reasoningChars: 0,
        reasoningDetailFrames: 0,
        reasoningDetailItems: 0,
        toolCallFrames: 0,
        finishFrames: 1,
      },
    },
    outsideContentSeen: true,
  };
}

describe('parseCloudAgentProviderStepResult', () => {
  it('accepts the full shape ToolLoopProviderStepResult actually returns', () => {
    expect(() => parseCloudAgentProviderStepResult(fullStepResult())).not.toThrow();
  });

  it('keeps the mark that the provider read outside content, which a replay needs (S-F21)', () => {
    const { lines: _lines, ...journaled } = fullStepResult();
    expect(parseCloudAgentProviderStepResult(journaled).outsideContentSeen).toBe(true);
  });

  it('keeps a redacted thinking block in order across the durable step boundary', () => {
    const thinkingBlocks: ToolLoopProviderStepResult['thinkingBlocks'] = [
      { type: 'thinking', thinking: 'reasoning...', signature: 'sig' },
      { type: 'redacted_thinking', data: 'opaque-provider-data' },
    ];
    const parsed = parseCloudAgentProviderStepResult({ ...fullStepResult(), thinkingBlocks });
    expect(parsed.thinkingBlocks).toEqual(thinkingBlocks);
    expect(() =>
      parseCloudAgentProviderStepResult({
        ...fullStepResult(),
        thinkingBlocks: [{ type: 'redacted_thinking', data: 'x', thinking: 'leak' }],
      } as unknown as ToolLoopProviderStepResult),
    ).toThrow();
  });

  it('rejects a routeId that is neither a string nor null', () => {
    const result = fullStepResult();
    const observation = result.usage.providerCallObservations?.[0];
    if (!observation) throw new Error('fixture missing observation');
    Object.assign(observation, { routeId: 42 });
    expect(() => parseCloudAgentProviderStepResult(result)).toThrow();
  });

  it('rejects malformed provider trace counts instead of discarding the result later', () => {
    const result = fullStepResult();
    if (!result.providerTrace) throw new Error('fixture missing provider trace');
    Object.assign(result.providerTrace, { textChunks: -1 });
    expect(() => parseCloudAgentProviderStepResult(result)).toThrow();
  });

  it('rejects malformed upstream frame counts', () => {
    const result = fullStepResult();
    if (!result.providerTrace?.upstreamFrameShape)
      throw new Error('fixture missing upstream shape');
    Object.assign(result.providerTrace.upstreamFrameShape, { reasoningChars: -1 });
    expect(() => parseCloudAgentProviderStepResult(result)).toThrow();
  });
});

describe('parseCloudAgentToolResult', () => {
  function fullToolResult(): Required<Omit<ToolLoopToolResult, 'interactiveCard'>> {
    return {
      content: 'done',
      isError: false,
      retainedReference: '0190a000-0000-4000-8000-000000000009',
      loadedTools: ['mcp__calendar__list_events'],
      searchOutcome: 'no_results',
      unavailable: false,
      unavailableFamily: 'execution',
      source: { url: 'https://example.com', title: 'Example', snippet: 'a snippet' },
      sources: [{ url: 'https://example.com', title: 'Example', snippet: 'a snippet' }],
      pngResults: ['base64data'],
      pageImages: [{ page: 1, mimeType: 'image/png', base64: 'base64data' }],
      generatedFiles: [
        {
          id: 'file-1',
          file_name: 'chart.png',
          mime_type: 'image/png',
          uri: '/files/chart.png',
          byte_count: 1024,
          kind: 'artifact',
          checksum_sha256: 'a'.repeat(64),
          surface: 'artifact',
          previewable: true,
        },
      ],
      inputRequired: { inputRequests: { field: 'value' }, requestState: 'pending' },
      backgroundTask: {
        id: '0190a000-0000-4000-8000-00000000000a',
        status: 'working',
        statusMessage: null,
      },
      scriptCalls: [{ name: 'mcp__notes__search', status: 'completed', elapsedMs: 12 }],
      freeTrialSpendMicrousd: 1_250,
      untrustedContent: true,
      deviceScreenshot: { mimeType: 'image/png', base64: 'iVBORw0KGgo=' },
    };
  }

  it('accepts the full shape ToolLoopToolResult actually returns, including generated files', () => {
    expect(() => parseCloudAgentToolResult(fullToolResult())).not.toThrow();
    expect(parseCloudAgentToolResult(fullToolResult()).untrustedContent).toBe(true);
    expect(parseCloudAgentToolResult(fullToolResult()).retainedReference).toBe(
      fullToolResult().retainedReference,
    );
  });
  it.each(['no_results', 'results_left_out', 'allowance_spent'] as const)(
    'accepts a search that ended with %s',
    (searchOutcome) => {
      expect(parseCloudAgentToolResult({ ...fullToolResult(), searchOutcome }).searchOutcome).toBe(
        searchOutcome,
      );
    },
  );

  it('refuses a negative Free tool spend carried across an invocation', () => {
    expect(() =>
      parseCloudAgentToolResult({ ...fullToolResult(), freeTrialSpendMicrousd: -1 }),
    ).toThrow();
  });

  it('rejects a generated file missing the fields the persistence layer always sets', () => {
    const result = fullToolResult();
    const file = result.generatedFiles[0];
    if (!file) throw new Error('fixture missing generated file');
    const { checksum_sha256: _checksum, ...withoutChecksum } = file;
    result.generatedFiles = [withoutChecksum as typeof file];
    expect(() => parseCloudAgentToolResult(result)).toThrow();
  });
});
