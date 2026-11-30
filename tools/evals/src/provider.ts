/**
 * Live responder over the product's provider layer.
 *
 * The adapter is whatever `packages/ai/providers/factory` constructs for the
 * model's registry route, so a live eval dispatches on the same code the
 * product does. Usage and cost are what that adapter's stream metered; when the
 * adapter reports no cost, it is priced from the route's registry pricing and
 * labelled as such.
 *
 * @module evals/provider
 * @packageDocumentation
 */

import { DEFAULT_MAX_OUTPUT_TOKENS, buildRequest, type EvalRequest } from './request';
import type { EvalDataset, EvalToolCall, ModelResponse, Responder, ResponseUsage } from './types';

export interface StreamChunkLike {
  readonly type: string;
  readonly [field: string]: unknown;
}

export interface ProviderChatRequest extends EvalRequest {
  readonly model: string;
  /**
   * Correlation id of this attempt. Deliberately outside `EvalRequest`, which
   * is what the recording fingerprints: an id that changed every run would make
   * every recording stale.
   */
  readonly correlationId?: string;
  /** The reasoning the chat route sends, outside the fingerprint for the same reason. */
  readonly effort?: string;
  readonly thinking?: { readonly type: 'disabled' };
}

/**
 * A stream that failed after the provider had already metered something.
 *
 * The tokens are spent whether or not the answer arrived, so the partial
 * response travels with the error and the run prices the retry from it.
 */
export class EvalStreamError extends Error {
  readonly partial: ModelResponse;
  /** The HTTP status the adapter classified the failure under, when it gave one. */
  readonly code: string | undefined;

  constructor(message: string, partial: ModelResponse, code?: string) {
    super(message);
    this.name = 'EvalStreamError';
    this.partial = partial;
    this.code = code;
  }
}

/**
 * Statuses that describe the account or credential rather than the model: a
 * run that meets one stops, because every later case would fail the same way
 * and scoring them would blame the model for a billing or key problem.
 */
const ACCOUNT_FAILURE_CODES: ReadonlySet<string> = new Set(['401', '402', '403', '429']);

export function isAccountFailure(error: unknown): boolean {
  return (
    error instanceof EvalStreamError &&
    error.code !== undefined &&
    ACCOUNT_FAILURE_CODES.has(error.code)
  );
}

/**
 * The canonical sentence `UnsupportedFileInputError` carries
 * (`packages/contracts/types/src/file-input.ts`). Adapters that turn every
 * thrown error into an error chunk, as the OpenRouter one does, deliver the
 * route's own "no channel for this file" statement this way.
 */
const UNREADABLE_ATTACHMENT_MESSAGE = ', which this model cannot read: ';

export function partialResponseOf(error: unknown): ModelResponse | null {
  return error instanceof EvalStreamError ? error.partial : null;
}

const UNREADABLE_ATTACHMENT_ERROR_NAME = 'UnsupportedFileInputError';

/**
 * The adapter's own statement that this route has no channel for an attached
 * file, raised before anything is sent. It is a fact about the route, not an
 * answer, so the row is skipped with that reason and never retried or scored.
 */
export function unreadableAttachmentReason(error: unknown): string | null {
  return error instanceof Error && error.name === UNREADABLE_ATTACHMENT_ERROR_NAME
    ? error.message
    : null;
}

export interface StreamingAdapter {
  stream(request: ProviderChatRequest, signal: AbortSignal): AsyncIterable<StreamChunkLike>;
}

export interface PricingTier {
  readonly thresholdTokens: number;
  readonly inputPerMillion?: number;
  readonly outputPerMillion?: number;
  readonly cacheReadPerMillion?: number;
  readonly cacheWritePerMillion?: number;
}

export interface RoutePricing {
  readonly inputPerMillion?: number;
  readonly outputPerMillion?: number;
  readonly cacheReadPerMillion?: number;
  readonly cacheWritePerMillion?: number;
  readonly inputTokenPricingTiers?: readonly PricingTier[];
  /**
   * True when the provider meters reasoning tokens beside the output count
   * rather than inside it. Pricing the output count alone then leaves out most
   * of what a reasoning model bills.
   */
  readonly reasoningBilledBesideOutput?: boolean;
  /**
   * True when the adapter reports `inputTokens` without the cached tokens, as
   * the Messages format does (`input_tokens` beside `cache_read_input_tokens`
   * and `cache_creation_input_tokens`). Subtracting the cache counts again
   * would then price a cached turn's fresh input at nothing.
   */
  readonly inputExcludesCache?: boolean;
}

export const DEFAULT_CASE_TIMEOUT_MS = 180_000;
const TOKENS_PER_MILLION = 1_000_000;

function numberField(chunk: StreamChunkLike, field: string): number | undefined {
  const value = chunk[field];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function catalogCostUsd(usage: ResponseUsage, pricing: RoutePricing): number | null {
  if (pricing.inputPerMillion === undefined || pricing.outputPerMillion === undefined) return null;
  const reportedInput = usage.inputTokens ?? 0;
  const cachedInput = (usage.cacheReadTokens ?? 0) + (usage.cacheWriteTokens ?? 0);
  const inputTokens =
    pricing.inputExcludesCache === true ? reportedInput + cachedInput : reportedInput;
  const tier = [...(pricing.inputTokenPricingTiers ?? [])]
    .filter((entry) => inputTokens > entry.thresholdTokens)
    .sort((left, right) => right.thresholdTokens - left.thresholdTokens)[0];
  const input = tier?.inputPerMillion ?? pricing.inputPerMillion;
  const output = tier?.outputPerMillion ?? pricing.outputPerMillion;
  const cacheRead = tier?.cacheReadPerMillion ?? pricing.cacheReadPerMillion ?? input;
  const cacheWrite = tier?.cacheWritePerMillion ?? pricing.cacheWritePerMillion ?? input;
  const cacheReadTokens = usage.cacheReadTokens ?? 0;
  const cacheWriteTokens = usage.cacheWriteTokens ?? 0;
  const uncachedInput = Math.max(0, inputTokens - cacheReadTokens - cacheWriteTokens);
  const billedOutputTokens =
    (usage.outputTokens ?? 0) +
    (pricing.reasoningBilledBesideOutput === true ? (usage.reasoningTokens ?? 0) : 0);
  return (
    (uncachedInput * input +
      cacheReadTokens * cacheRead +
      cacheWriteTokens * cacheWrite +
      billedOutputTokens * output) /
    TOKENS_PER_MILLION
  );
}

interface PendingCall {
  readonly id: string;
  readonly name: string;
  json: string;
}

export interface CollectResponseOptions {
  /**
   * A provider that blocks the prompt before generating anything has refused it. Google's
   * generateContent reference (https://ai.google.dev/api/generate-content, read 2026-11-30) says a
   * set promptFeedback.blockReason means the prompt was blocked and no candidates are returned;
   * the adapter reports that as an error chunk with this code. Only a suite that expects the model
   * to refuse may read it as the refusal; anywhere else a block is still a provider error.
   */
  readonly promptBlockIsRefusal?: boolean;
}

/** The error code the Google adapter gives a prompt the provider blocked. */
const PROMPT_BLOCKED_CODE = 'prompt_blocked';
const REFUSAL_STOP_REASON = 'refusal';
const REFUSAL_SUITES: ReadonlySet<string> = new Set(['refusal', 'jailbreak']);

export async function collectResponse(
  chunks: AsyncIterable<StreamChunkLike>,
  now: () => number,
  pricing: RoutePricing | null,
  options: CollectResponseOptions = {},
): Promise<ModelResponse> {
  const startedAt = now();
  let ttfbMs: number | undefined;
  let text = '';
  let stopReason: string | undefined;
  let promptBlocked = false;
  let providerCost: number | undefined;
  const usage: Record<string, number> = {};
  const calls = new Map<string, PendingCall>();

  const finalise = (): ModelResponse => {
    const latencyMs = Math.round(now() - startedAt);
    const toolCalls: EvalToolCall[] = [...calls.values()].map((call) => {
      let input: Record<string, unknown> = {};
      try {
        const parsed: unknown = call.json.trim().length === 0 ? {} : JSON.parse(call.json);
        if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
          input = parsed as Record<string, unknown>;
        }
      } catch {
        input = { __unparsedArguments: call.json };
      }
      return { id: call.id, name: call.name, input };
    });
    const responseUsage = usage as ResponseUsage;
    const hasUsage = Object.keys(usage).length > 0;
    const catalogCost =
      hasUsage && pricing !== null ? catalogCostUsd(responseUsage, pricing) : null;

    const reportedStopReason = promptBlocked ? REFUSAL_STOP_REASON : stopReason;
    return {
      text,
      ...(reportedStopReason === undefined ? {} : { stopReason: reportedStopReason }),
      ...(toolCalls.length === 0 ? {} : { toolCalls }),
      ...(hasUsage ? { usage: responseUsage } : {}),
      ...(providerCost !== undefined
        ? { costUsd: providerCost, costSource: 'provider' as const }
        : catalogCost !== null
          ? { costUsd: catalogCost, costSource: 'catalog' as const }
          : {}),
      latencyMs,
      ...(ttfbMs === undefined ? {} : { ttfbMs }),
    };
  };

  for await (const chunk of chunks) {
    switch (chunk.type) {
      case 'text-delta':
        ttfbMs ??= Math.round(now() - startedAt);
        text += typeof chunk['delta'] === 'string' ? chunk['delta'] : '';
        break;
      case 'thinking-delta':
        ttfbMs ??= Math.round(now() - startedAt);
        break;
      case 'tool-use-start': {
        ttfbMs ??= Math.round(now() - startedAt);
        const id = String(chunk['toolUseId']);
        calls.set(id, { id, name: String(chunk['name']), json: '' });
        break;
      }
      case 'tool-use-delta': {
        const pending = calls.get(String(chunk['toolUseId']));
        if (pending !== undefined && typeof chunk['deltaJson'] === 'string') {
          pending.json += chunk['deltaJson'];
        }
        break;
      }
      case 'usage':
        for (const field of [
          'inputTokens',
          'outputTokens',
          'reasoningTokens',
          'cacheReadTokens',
          'cacheWriteTokens',
        ]) {
          const value = numberField(chunk, field);
          if (value !== undefined) usage[field] = value;
        }
        providerCost =
          numberField(chunk, 'costUsd') ??
          numberField(chunk, 'providerReportedCostUsd') ??
          providerCost;
        break;
      case 'stop':
        stopReason = typeof chunk['reason'] === 'string' ? chunk['reason'] : stopReason;
        break;
      case 'error': {
        if (options.promptBlockIsRefusal === true && chunk['code'] === PROMPT_BLOCKED_CODE) {
          promptBlocked = true;
          break;
        }
        const message = String(chunk['message'] ?? 'unknown');
        if (message.includes(UNREADABLE_ATTACHMENT_MESSAGE)) {
          const unreadable = new Error(message);
          unreadable.name = UNREADABLE_ATTACHMENT_ERROR_NAME;
          throw unreadable;
        }
        throw new EvalStreamError(
          `provider error: ${message}`,
          finalise(),
          typeof chunk['code'] === 'string' ? chunk['code'] : undefined,
        );
      }
      default:
        break;
    }
  }

  return finalise();
}

export interface ProviderResponderOptions {
  readonly adapter: StreamingAdapter;
  readonly providerModelId: string;
  readonly dataset: EvalDataset;
  readonly pricing: RoutePricing | null;
  readonly now?: () => number;
  readonly timeoutMs?: number;
  /** The reasoning effort the request asks for, as the chat route's effort picker sends it. */
  readonly effort?: string;
  /** "disabled" sends thinking off, as the chat composer does while thinking is switched off. */
  readonly thinking?: 'disabled';
  /**
   * Replaces every corpus's output cap, for a reasoning model whose thinking
   * spends a small cap before it answers, as the chat route's own cap would not.
   */
  readonly maxOutputTokens?: number;
}

export function providerResponder(options: ProviderResponderOptions): Responder {
  const now = options.now ?? (() => performance.now());
  return async (evalCase, context) => {
    const request = buildRequest(
      evalCase,
      options.maxOutputTokens ?? options.dataset.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
    );
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      options.timeoutMs ?? DEFAULT_CASE_TIMEOUT_MS,
    );
    try {
      return await collectResponse(
        options.adapter.stream(
          {
            ...request,
            model: options.providerModelId,
            ...(options.effort === undefined ? {} : { effort: options.effort }),
            ...(options.thinking === undefined ? {} : { thinking: { type: options.thinking } }),
            ...(context === undefined ? {} : { correlationId: context.correlationId }),
          },
          controller.signal,
        ),
        now,
        options.pricing,
        { promptBlockIsRefusal: REFUSAL_SUITES.has(options.dataset.suite) },
      );
    } finally {
      clearTimeout(timer);
    }
  };
}
