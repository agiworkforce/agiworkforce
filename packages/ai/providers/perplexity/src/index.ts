/**
 * @agiworkforce/providers-perplexity
 *
 * Perplexity provider adapter implementing `ProviderAdapter` from
 * `@agiworkforce/types`. Perplexity ships an OpenAI-compatible Chat Completions
 * endpoint at `https://api.perplexity.ai`. Its models are search-augmented:
 * the response includes a `citations` array of source URLs (or richer
 * `search_results`) appended to the final stream chunk.
 *
 * Stream extension: any non-empty `citations` array on a final chunk is
 * surfaced as a synthetic trailing `text-delta` block formatted as a
 * markdown-link list, so existing chat UIs render sources without needing
 * to learn a new shape. A future revision can promote citations to a
 * dedicated `citations` chunk type once the chat layer adds first-class
 * source rendering.
 *
 * @packageDocumentation
 */

import OpenAI from 'openai';
import type {
  AuthMethod,
  ChatRequest,
  ModelInfo,
  ProviderAdapter,
  ProviderAdapterConfig,
  ProviderCatalogContext,
  StreamChunk,
} from '@agiworkforce/types';
import { detectOpenAICompletionsCompat } from '@agiworkforce/provider-protocol';
import {
  classifyError,
  toStreamErrorClassification,
  endableRequest,
  withStreamIdleWatchdog,
  PROVIDER_SDK_MAX_RETRIES,
  withReconnect,
} from '@agiworkforce/provider-runtime';
import {
  translateChatRequest,
  translateOpenAIStream,
  type OpenAIChatCompletionChunk,
} from '@agiworkforce/providers-openai';

import { PERPLEXITY_MODEL_CATALOG } from './catalog';

const PERPLEXITY_DEFAULT_BASE_URL = 'https://api.perplexity.ai';

const PERPLEXITY_AUTH_METHODS: readonly AuthMethod[] = [
  {
    kind: 'api-key',
    envVar: 'PERPLEXITY_API_KEY',
    required: true,
    label: 'Perplexity API Key',
  },
];

export interface PerplexityAdapterConfig extends ProviderAdapterConfig {
  skipDiscovery?: boolean;
  includeCitations?: boolean;
}

interface PerplexityChunk extends OpenAIChatCompletionChunk {
  citations?: string[];
  search_results?: Array<{ title?: string; url: string }>;
}

function formatCitations(chunk: PerplexityChunk): string | null {
  const lines: string[] = [];
  if (Array.isArray(chunk.search_results) && chunk.search_results.length > 0) {
    chunk.search_results.forEach((sr, i) => {
      const title = sr.title?.trim();
      lines.push(`${i + 1}. ${title ? `[${title}](${sr.url})` : sr.url}`);
    });
  } else if (Array.isArray(chunk.citations) && chunk.citations.length > 0) {
    chunk.citations.forEach((url, i) => {
      lines.push(`${i + 1}. ${url}`);
    });
  }
  return lines.length > 0 ? `\n\n**Sources:**\n${lines.join('\n')}` : null;
}

async function* withCitationFooter(
  chunks: AsyncIterable<PerplexityChunk>,
  enabled: boolean,
): AsyncIterable<OpenAIChatCompletionChunk> {
  let citationFooter: string | null = null;
  for await (const chunk of chunks) {
    if (enabled) {
      const formatted = formatCitations(chunk);
      if (formatted) citationFooter = formatted;
    }
    const finishReason = chunk.choices?.[0]?.finish_reason;
    const firstChoice = chunk.choices?.[0];
    if (finishReason && citationFooter && firstChoice) {
      yield {
        ...chunk,
        choices: [
          {
            ...firstChoice,
            finish_reason: null,
            delta: { content: citationFooter },
          },
        ],
      } as OpenAIChatCompletionChunk;
      citationFooter = null;
    }
    yield chunk;
  }
}

export function createPerplexityAdapter(config: PerplexityAdapterConfig = {}): ProviderAdapter {
  const sdk = new OpenAI({
    maxRetries: PROVIDER_SDK_MAX_RETRIES,
    ...(config.apiKey ? { apiKey: config.apiKey } : {}),
    baseURL: config.baseUrl ?? PERPLEXITY_DEFAULT_BASE_URL,
    fetch: withReconnect(config.fetch),
  });
  const includeCitations = config.includeCitations ?? true;

  return {
    id: 'perplexity',
    label: 'Perplexity',
    auth: PERPLEXITY_AUTH_METHODS,
    config,

    async catalog(_ctx?: ProviderCatalogContext): Promise<ModelInfo[]> {
      void _ctx;
      return [...PERPLEXITY_MODEL_CATALOG];
    },

    async *stream(req: ChatRequest, signal: AbortSignal): AsyncIterable<StreamChunk> {
      const detected = detectOpenAICompletionsCompat({
        provider: 'perplexity',
        baseUrl: config.baseUrl ?? PERPLEXITY_DEFAULT_BASE_URL,
        id: req.model,
      });

      try {
        const params = translateChatRequest(req, {
          compat: detected.defaults,
          provider: 'perplexity',
        });

        const request = endableRequest(signal);
        const sdkStream = await sdk.chat.completions.create(
          params as unknown as Parameters<typeof sdk.chat.completions.create>[0],
          { signal: request.signal },
        );
        const decorated = withCitationFooter(
          sdkStream as unknown as AsyncIterable<PerplexityChunk>,
          includeCitations,
        );
        const watched = withStreamIdleWatchdog(translateOpenAIStream(decorated), { request });
        for await (const chunk of watched) {
          yield chunk;
        }
      } catch (err) {
        const classified = classifyError(err);
        yield {
          type: 'error',
          message: classified.message,
          ...(classified.status !== undefined ? { code: String(classified.status) } : {}),
          retryable: classified.retryable,
          ...(classified.retryAfterSeconds !== undefined
            ? { retryAfterSeconds: classified.retryAfterSeconds }
            : {}),
          classification: toStreamErrorClassification(classified),
        };
        yield { type: 'stop', reason: 'error' };
      }
    },
  };
}

export { PERPLEXITY_MODEL_CATALOG } from './catalog';
