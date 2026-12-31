import { describe, expect, it } from 'vitest';

import { translateGeminiStream } from '../stream';
import type { GeminiStreamChunk } from '../types';

async function usageOf(
  usageMetadata: GeminiStreamChunk['usageMetadata'],
  groundingMetadata?: { webSearchQueries: string[] },
) {
  async function* turn(): AsyncIterable<GeminiStreamChunk> {
    yield {
      candidates: [
        { content: { parts: [{ text: 'Read.' }] }, finishReason: 'STOP', groundingMetadata },
      ],
      usageMetadata,
    } as GeminiStreamChunk;
  }
  for await (const chunk of translateGeminiStream(turn())) {
    if (chunk.type === 'usage') return chunk;
  }
  throw new Error('The stream reported no usage');
}

describe('prompt tokens Gemini counts for its own tools', () => {
  it('adds them to the input, since the prompt count leaves them out', async () => {
    // The url context example of https://aistudio.google.com/docs/url-context, read 2026-12-31.
    expect(
      await usageOf({
        promptTokenCount: 27,
        candidatesTokenCount: 45,
        toolUsePromptTokenCount: 10_309,
        thoughtsTokenCount: 31,
        totalTokenCount: 10_412,
      }),
    ).toMatchObject({ inputTokens: 10_336, outputTokens: 45, reasoningTokens: 31 });
  });

  it('leaves out what Google Search retrieved, which Google does not charge as input', async () => {
    expect(
      await usageOf(
        { promptTokenCount: 27, candidatesTokenCount: 45, toolUsePromptTokenCount: 10_309 },
        { webSearchQueries: ['solar rebate'] },
      ),
    ).toMatchObject({ inputTokens: 27, webSearchRequests: 1 });
  });

  it('leaves a turn without tools as it was', async () => {
    expect(await usageOf({ promptTokenCount: 27, candidatesTokenCount: 45 })).toEqual({
      type: 'usage',
      inputTokens: 27,
      outputTokens: 45,
    });
  });
});
