import 'server-only';

import { parseRetryAfter, withReconnect } from '@agiworkforce/provider-runtime';
import { googleRetryDelaySeconds } from '@agiworkforce/providers-google';
import { callWithSameRouteRetry } from '@/app/api/llm/v1/chat/completions/lib/same-route-retry';
import { logger } from '@/lib/logger';
import { providerApiUrl } from '@/lib/server/provider-endpoints';

// Below the embeddings route ceiling, so a provider that stops answering fails
// as the typed error both callers already branch on rather than as a dead wait.
const EMBEDDING_REQUEST_TIMEOUT_MS = 30_000;

// What an upstream that never answered looks like to a caller reading `status`.
const GATEWAY_TIMEOUT = 504;

interface GoogleEmbeddingResponse {
  embeddings?: Array<{ values?: number[] }>;
}

export class GoogleEmbeddingError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    /** The wait the provider named, where it did. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'GoogleEmbeddingError';
  }
}

interface GoogleEmbeddingInput {
  apiKey: string;
  providerModelId: string;
  inputs: readonly string[];
  dimensions?: number;
}

/** A refusal that passes, or a dropped connection, is asked again within the one deadline. */
export async function embedTextsWithGoogle(input: GoogleEmbeddingInput): Promise<number[][]> {
  const deadline = AbortSignal.timeout(EMBEDDING_REQUEST_TIMEOUT_MS);
  return callWithSameRouteRetry(() => requestEmbeddings(input, deadline));
}

async function requestEmbeddings(
  input: GoogleEmbeddingInput,
  deadline: AbortSignal,
): Promise<number[][]> {
  let response: Response;
  try {
    response = await withReconnect()(
      providerApiUrl('google', `models/${input.providerModelId}:batchEmbedContents`),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': input.apiKey },
        signal: deadline,
        body: JSON.stringify({
          requests: input.inputs.map((text) => ({
            model: `models/${input.providerModelId}`,
            content: { parts: [{ text }] },
            ...(input.dimensions !== undefined ? { outputDimensionality: input.dimensions } : {}),
          })),
        }),
      },
    );
  } catch (cause) {
    const timedOut =
      cause instanceof Error && (cause.name === 'TimeoutError' || cause.name === 'AbortError');
    if (!timedOut) throw cause;
    logger.error(
      { timeoutMs: EMBEDDING_REQUEST_TIMEOUT_MS, model: input.providerModelId },
      'Embedding provider did not answer within the deadline',
    );
    throw new GoogleEmbeddingError(
      'The embedding provider did not answer within the deadline.',
      GATEWAY_TIMEOUT,
    );
  }

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    logger.error(
      { status: response.status, body: body.slice(0, 500), model: input.providerModelId },
      'Embedding provider call failed',
    );
    throw new GoogleEmbeddingError(
      'The embedding provider rejected the request.',
      response.status,
      parseRetryAfter(response.headers) ?? googleRetryDelaySeconds(body),
    );
  }

  const payload = (await response.json()) as GoogleEmbeddingResponse;
  const vectors = payload.embeddings?.map((entry) => entry.values ?? []) ?? [];
  if (
    vectors.length !== input.inputs.length ||
    vectors.some(
      (vector) =>
        vector.length === 0 ||
        (input.dimensions !== undefined && vector.length !== input.dimensions),
    )
  ) {
    throw new GoogleEmbeddingError(
      'The embedding provider returned an incomplete result set.',
      null,
    );
  }
  return vectors;
}
