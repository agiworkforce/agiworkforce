import type { StreamChunk } from '@agiworkforce/types';

import { billedCacheWriteTokens } from './cache-writes';
import type {
  GeminiGroundingChunk,
  GeminiGroundingSupport,
  GeminiStreamChunk,
  GeminiUrlContextMetadata,
} from './types';

const GEMINI_CITATION_BLOCK_INDEX = 0;
const GEMINI_TOOL_ID_PREFIX = 'gemini-tool-';
const GEMINI_URL_RETRIEVAL_STATUS_SUCCESS = 'URL_RETRIEVAL_STATUS_SUCCESS';
const URL_CITATION_KIND = 'url_citation';

interface GroundedCitation {
  url: string;
  title: string;
  startIndex?: number;
  endIndex?: number;
}

export interface GeminiGroundingCitationSpan {
  endIndex: number;
  positions: number[];
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

function charOffsetFromByteOffset(text: string, byteOffset: number): number {
  const bytes = utf8Encoder.encode(text);
  if (byteOffset >= bytes.length) return text.length;
  if (byteOffset <= 0) return 0;
  return utf8Decoder.decode(bytes.subarray(0, byteOffset)).length;
}

// Byte offsets are the hint and the literal segment text is the proof; a segment found nowhere in the answer is dropped.
function segmentEndOffset(answerText: string, segment: GeminiGroundingSupport['segment']): number {
  const literal = typeof segment?.text === 'string' ? segment.text : '';
  const declaredEnd = segment?.endIndex;
  if (!literal) {
    if (typeof declaredEnd !== 'number') return -1;
    const end = charOffsetFromByteOffset(answerText, declaredEnd);
    return end > 0 && end <= answerText.length ? end : -1;
  }
  const approximateStart = charOffsetFromByteOffset(answerText, segment?.startIndex ?? 0);
  if (answerText.startsWith(literal, approximateStart)) {
    return approximateStart + literal.length;
  }
  const found = answerText.indexOf(literal);
  return found === -1 ? -1 : found + literal.length;
}

function hostnameCitationTitle(url: string): string {
  try {
    const hostname = new URL(url).hostname.replace(/^www\./, '');
    return hostname || url;
  } catch {
    return url;
  }
}

function citationFromGroundingChunk(
  chunk: GeminiGroundingChunk | undefined,
): GroundedCitation | undefined {
  const uri = chunk?.web?.uri;
  if (!uri) return undefined;
  const title = chunk?.web?.title;
  return { url: uri, title: title || hostnameCitationTitle(uri) };
}

function citationsFromGrounding(
  groundingChunks: GeminiGroundingChunk[],
  groundingSupports: GeminiGroundingSupport[] | undefined,
): GroundedCitation[] {
  if (!groundingSupports || groundingSupports.length === 0) {
    return groundingChunks
      .map((chunk) => citationFromGroundingChunk(chunk))
      .filter((citation): citation is GroundedCitation => citation !== undefined);
  }
  const citations: GroundedCitation[] = [];
  for (const support of groundingSupports) {
    for (const chunkIndex of support.groundingChunkIndices ?? []) {
      const citation = citationFromGroundingChunk(groundingChunks[chunkIndex]);
      if (!citation) continue;
      citations.push({
        ...citation,
        ...(support.segment?.startIndex !== undefined
          ? { startIndex: support.segment.startIndex }
          : {}),
        ...(support.segment?.endIndex !== undefined ? { endIndex: support.segment.endIndex } : {}),
      });
    }
  }
  return citations;
}

function citationsFromUrlContext(
  metadata: GeminiUrlContextMetadata | undefined,
): GroundedCitation[] {
  const entries = metadata?.urlMetadata ?? [];
  const citations: GroundedCitation[] = [];
  for (const entry of entries) {
    if (entry.urlRetrievalStatus !== GEMINI_URL_RETRIEVAL_STATUS_SUCCESS || !entry.retrievedUrl) {
      continue;
    }
    citations.push({ url: entry.retrievedUrl, title: hostnameCitationTitle(entry.retrievedUrl) });
  }
  return citations;
}

function citationChunk(
  citation: GroundedCitation,
): Extract<StreamChunk, { type: 'citation-delta' }> {
  return {
    type: 'citation-delta',
    blockIndex: GEMINI_CITATION_BLOCK_INDEX,
    payload: {
      type: URL_CITATION_KIND,
      url: citation.url,
      title: citation.title,
      ...(citation.startIndex !== undefined ? { start_index: citation.startIndex } : {}),
      ...(citation.endIndex !== undefined ? { end_index: citation.endIndex } : {}),
    },
  };
}

function isGeminiStreamChunk(value: unknown): value is GeminiStreamChunk {
  if (typeof value !== 'object' || value === null) return false;
  const candidates = (value as { candidates?: unknown }).candidates;
  const promptFeedback = (value as { promptFeedback?: unknown }).promptFeedback;
  const usageMetadata = (value as { usageMetadata?: unknown }).usageMetadata;
  if (candidates !== undefined && !Array.isArray(candidates)) return false;
  if (
    promptFeedback !== undefined &&
    (typeof promptFeedback !== 'object' || promptFeedback === null)
  )
    return false;
  if (usageMetadata !== undefined && (typeof usageMetadata !== 'object' || usageMetadata === null))
    return false;
  return true;
}

// Recognised by identity in the translator below, which is the only consumer.
const PARSE_ERROR_SENTINEL = {
  candidates: [{ content: { role: 'model', parts: [] } }],
} as unknown as GeminiStreamChunk;

const STREAM_PARSE_ERROR_CODE = 'stream_parse_error';
const STREAM_PARSE_ERROR_MESSAGE = 'The response stream carried a frame that could not be read.';

// A tool call only decides the reason when the vendor closed the turn plainly.
// A turn cut off for safety or length is truncated, whatever it called first.
function mapFinishReason(
  reason: string | undefined,
  hasToolCall: boolean,
): 'end_turn' | 'max_tokens' | 'tool_use' | 'stop_sequence' | 'refusal' | 'error' | 'cancel' {
  switch (reason) {
    case undefined:
      return hasToolCall ? 'tool_use' : 'error';
    case 'STOP':
      return hasToolCall ? 'tool_use' : 'end_turn';
    case 'MAX_TOKENS':
      return 'max_tokens';
    case 'SAFETY':
    case 'RECITATION':
    case 'BLOCKLIST':
    case 'PROHIBITED_CONTENT':
    case 'SPII':
    case 'IMAGE_SAFETY':
      return 'refusal';
    default:
      return 'error';
  }
}

export async function* parseGeminiStream(
  body: ReadableStream<Uint8Array>,
): AsyncIterable<GeminiStreamChunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const holdCr = buffer.endsWith('\r') ? '\r' : '';
      if (holdCr) buffer = buffer.slice(0, -1);
      buffer = buffer.replace(/\r\n/g, '\n') + holdCr;

      let frameEnd: number;
      while ((frameEnd = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, frameEnd);
        buffer = buffer.slice(frameEnd + 2);
        const dataLines = frame
          .split('\n')
          .filter((l) => l.startsWith('data:'))
          .map((l) => l.slice(5).trimStart());
        const data = dataLines.join('\n').trim();
        if (!data) continue;
        let parsed: unknown;
        try {
          parsed = JSON.parse(data);
        } catch {
          yield PARSE_ERROR_SENTINEL;
          continue;
        }
        if (!isGeminiStreamChunk(parsed)) {
          yield PARSE_ERROR_SENTINEL;
          continue;
        }
        yield parsed;
      }
    }
    const trailing = buffer.trim();
    if (trailing) {
      const trimmed = trailing.startsWith('data:') ? trailing.slice(5).trimStart() : trailing;
      let parsed: unknown;
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        yield PARSE_ERROR_SENTINEL;
        return;
      }
      if (isGeminiStreamChunk(parsed)) {
        yield parsed;
      } else {
        yield PARSE_ERROR_SENTINEL;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

/** `model` is the model asked for; without it no billed cache write can be worked out. */
export async function* translateGeminiStream(
  chunks: AsyncIterable<GeminiStreamChunk>,
  model?: string,
): AsyncIterable<StreamChunk> {
  let toolCounter = 0;
  let lastFinish: string | undefined;
  let blockReason: string | undefined;
  let turnHadToolCall = false;
  let lastUsage: GeminiStreamChunk['usageMetadata'] | undefined;
  const emittedCitationUrls = new Set<string>();
  const groundedPositionByUrl = new Map<string, number>();
  const groundedResults: Array<{
    type: 'web_search_result';
    url: string;
    title: string;
    position: number;
  }> = [];
  const citationSpans = new Map<string, GeminiGroundingCitationSpan>();
  // Grounding metadata can repeat across a stream's chunks; a query is one search.
  const groundingQueries = new Set<string>();
  let answerText = '';
  let parseFailed = false;

  for await (const chunk of chunks) {
    if (chunk === PARSE_ERROR_SENTINEL) {
      parseFailed = true;
      continue;
    }
    if (chunk.usageMetadata) {
      lastUsage = chunk.usageMetadata;
    }
    if (chunk.promptFeedback?.blockReason) {
      blockReason = chunk.promptFeedback.blockReason;
      yield {
        type: 'error',
        message: `Prompt blocked: ${chunk.promptFeedback.blockReason}`,
        code: 'prompt_blocked',
      };
    }

    const candidate = chunk.candidates?.[0];
    if (!candidate) continue;

    const parts = candidate.content?.parts ?? [];
    const chunkHasToolCall = parts.some((part) => !!part.functionCall);
    turnHadToolCall ||= chunkHasToolCall;
    for (const part of parts) {
      if (part.thought && part.text) {
        yield {
          type: 'thinking-delta',
          delta: part.text,
          ...(part.thoughtSignature ? { signature: part.thoughtSignature } : {}),
        };
        continue;
      }
      if (part.text) {
        answerText += part.text;
        yield { type: 'text-delta', delta: part.text };
        continue;
      }
      if (part.functionCall) {
        const vendorId = part.functionCall.id;
        const id =
          typeof vendorId === 'string' && vendorId.length > 0
            ? vendorId
            : `${GEMINI_TOOL_ID_PREFIX}${++toolCounter}`;
        yield { type: 'tool-use-start', toolUseId: id, name: part.functionCall.name };
        yield {
          type: 'tool-use-delta',
          toolUseId: id,
          deltaJson: JSON.stringify(part.functionCall.args ?? {}),
        };
        yield { type: 'tool-use-end', toolUseId: id };
      }
    }

    for (const query of candidate.groundingMetadata?.webSearchQueries ?? []) {
      if (typeof query === 'string' && query.trim().length > 0) groundingQueries.add(query.trim());
    }
    const groundingChunks = candidate.groundingMetadata?.groundingChunks;
    if (Array.isArray(groundingChunks) && groundingChunks.length > 0) {
      const positionOfChunk: Array<number | undefined> = [];
      let grew = false;
      groundingChunks.forEach((groundingChunk, index) => {
        const web = groundingChunk?.web;
        if (!web?.uri) return;
        const known = groundedPositionByUrl.get(web.uri);
        if (known !== undefined) {
          positionOfChunk[index] = known;
          const existing = groundedResults[known - 1];
          if (existing && !existing.title && web.title) existing.title = web.title;
          return;
        }
        const position = groundedResults.length + 1;
        groundedPositionByUrl.set(web.uri, position);
        groundedResults.push({
          type: 'web_search_result',
          url: web.uri,
          title: web.title || '',
          position,
        });
        positionOfChunk[index] = position;
        grew = true;
      });

      for (const support of candidate.groundingMetadata?.groundingSupports ?? []) {
        const positions = [
          ...new Set(
            (support.groundingChunkIndices ?? [])
              .map((index) => positionOfChunk[index])
              .filter((position): position is number => position !== undefined),
          ),
        ].sort((a, b) => a - b);
        if (positions.length === 0) continue;
        const endIndex = segmentEndOffset(answerText, support.segment);
        if (endIndex < 0) continue;
        const key = `${endIndex}:${positions.join(',')}`;
        if (citationSpans.has(key)) continue;
        citationSpans.set(key, { endIndex, positions });
        grew = true;
      }

      if (grew && groundedResults.length > 0) {
        yield {
          type: 'server-tool-result',
          toolUseId: 'gemini-grounding-1',
          payload: {
            type: 'gemini_grounding_result',
            results: groundedResults.map((result) => ({ ...result })),
            ...(citationSpans.size > 0 ? { citationSpans: [...citationSpans.values()] } : {}),
          },
        };
      }
    }

    const groundedCitations = Array.isArray(groundingChunks)
      ? citationsFromGrounding(groundingChunks, candidate.groundingMetadata?.groundingSupports)
      : [];
    const urlContextCitations = citationsFromUrlContext(candidate.urlContextMetadata);
    for (const citation of [...groundedCitations, ...urlContextCitations]) {
      if (emittedCitationUrls.has(citation.url)) continue;
      emittedCitationUrls.add(citation.url);
      yield citationChunk(citation);
    }

    if (candidate.finishReason) {
      lastFinish = candidate.finishReason;
    }
  }

  if (parseFailed) {
    yield {
      type: 'error',
      message: STREAM_PARSE_ERROR_MESSAGE,
      code: STREAM_PARSE_ERROR_CODE,
      retryable: true,
    };
  }

  if (lastUsage) {
    const cacheWriteTokens =
      model === undefined
        ? undefined
        : billedCacheWriteTokens({
            model,
            promptTokens: lastUsage.promptTokenCount,
            cachedTokens: lastUsage.cachedContentTokenCount,
            now: Date.now(),
          });
    // Google bills what its tools add to the prompt as input, such as a page it
    // read or the result of code it ran, except what Google Search retrieved
    // (https://aistudio.google.com/docs/pricing, read 2026-12-31). It reports one
    // count for all tools, so a turn that searched leaves that count out.
    const searched = groundingQueries.size > 0 || groundedResults.length > 0;
    const billedToolTokens = searched ? 0 : (lastUsage.toolUsePromptTokenCount ?? 0);
    const usageChunk: StreamChunk = {
      type: 'usage',
      ...(lastUsage.promptTokenCount !== undefined
        ? { inputTokens: lastUsage.promptTokenCount + billedToolTokens }
        : {}),
      ...(lastUsage.candidatesTokenCount !== undefined
        ? { outputTokens: lastUsage.candidatesTokenCount }
        : {}),
      ...(lastUsage.cachedContentTokenCount !== undefined
        ? { cacheReadTokens: lastUsage.cachedContentTokenCount }
        : {}),
      ...(cacheWriteTokens !== undefined ? { cacheWriteTokens } : {}),
      ...(lastUsage.thoughtsTokenCount !== undefined
        ? { reasoningTokens: lastUsage.thoughtsTokenCount }
        : {}),
      ...(groundingQueries.size > 0 ? { webSearchRequests: groundingQueries.size } : {}),
    };
    yield usageChunk;
  }

  const effectiveFinish = lastFinish ?? blockReason;
  yield {
    type: 'stop',
    reason: parseFailed ? 'error' : mapFinishReason(effectiveFinish, turnHadToolCall),
    ...(effectiveFinish !== undefined ? { providerFinishReason: effectiveFinish } : {}),
  };
}
