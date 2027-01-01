import 'server-only';

import { getModelMetadataById, type ImageTokenRule } from '@agiworkforce/types';

import { hostedCodeSessionReserveMicrousd } from '@/lib/e2b/hosted-code-execution';
import { imageSize, type ImageSize } from '@/lib/media/image-size';
import {
  isCacheTokensDisjointFromInput,
  LLMCostCalculator,
  type TokenUsage,
} from '@/lib/services/llm-cost-calculator';
import {
  priceServerToolUsage,
  type ObservedProviderUsage,
} from '@/lib/services/managed-usage-accounting-service';
import { nativeSearchToolName } from '@/lib/web-search/required-search';

import { withDenseScriptFloor } from './context-window';
import { withoutNativeDocumentData } from './media-input';
import { collectManagedPromptMaterials, estimateManagedPromptTokens } from './request-processor';

/**
 * What a provider call is expected to cost, and how that is used. The rule, for
 * the tool loop, research and an answer of one call:
 *
 * - The expected cost is held, never the worst case, so other chats go on beside
 *   it. When less is left, what is left is held.
 * - On bought credits a call runs while the balance covers its expected cost. On a
 *   plan it runs while there is room for what admission estimated, or for the
 *   expected cost when that is less: a plan never refuses here what it admitted.
 * - What the call really cost is always settled in full, so it may pass a limit
 *   once. After that the next call waits for room.
 * - Where a provider decides how often it searches, it is told how often the room
 *   pays for at the typical price of a search.
 */

type StepRequest = Parameters<typeof estimateManagedPromptTokens>[0] & {
  max_tokens: number;
  speed?: string | undefined;
  usePromptCache?: boolean | undefined;
};
type StepMessage = StepRequest['messages'][number];

const CHARS_PER_TOKEN = 3.5;

/**
 * For a maker that publishes no rule (xAI, Moonshot and Z.ai on 2026-12-25): a
 * token per 28 px square, the grid Claude documents and the one the published
 * weights of the others use, with Claude's cap.
 */
const DEFAULT_IMAGE_TOKEN_RULE: ImageTokenRule = { patchPixels: 28, maxTokens: 4_784 };
/** An image we cannot measure, such as one the provider fetches itself. */
const UNMEASURED_IMAGE: ImageSize = { width: 1_024, height: 1_024 };
/** A letter page at 144 dpi, for a provider that bills a page as an image. */
const PAGE_IMAGE: ImageSize = { width: 1_224, height: 1_584 };
/** The size of an image is near its start; a photo's embedded preview can come first. */
const IMAGE_HEADER_BASE64_CHARS = 350_000;

/**
 * What one search or one opened page adds to the prompt. Anthropic's web search
 * guide shows 6,039 input tokens for a question answered with one search, and its
 * web fetch guide gives 2,500 for an average page (both read 2026-12-25).
 */
const TYPICAL_SEARCH_TOKENS = 6_000;
const TYPICAL_PAGE_TOKENS = 2_500;
const NATIVE_FETCH_TOOL_PREFIX = 'web_fetch_';

/** A request the provider has answered: what it counted, and what we could see of it. */
export interface AnsweredPrompt {
  model: string;
  inputTokens: number;
  textTokens: number;
  mediaTokens: number;
}

function scaledTo(size: ImageSize, maxEdge: number | undefined): ImageSize {
  const longest = Math.max(size.width, size.height);
  if (maxEdge === undefined || longest <= maxEdge) return size;
  const scale = maxEdge / longest;
  return { width: size.width * scale, height: size.height * scale };
}

/** The tokens an image is billed, by the rule its provider publishes. */
export function expectedImageTokens(
  rule: ImageTokenRule | undefined,
  size: ImageSize,
  detail?: string,
): number {
  const by = rule ?? DEFAULT_IMAGE_TOKEN_RULE;
  if ('tokensPerImage' in by) return by.tokensPerImage;
  const kept = scaledTo(
    scaledTo(size, by.maxEdge),
    detail === 'low' ? by.lowDetailMaxEdge : undefined,
  );
  const patches = Math.ceil(kept.width / by.patchPixels) * Math.ceil(kept.height / by.patchPixels);
  const cap = detail === 'high' ? (by.highDetailMaxTokens ?? by.maxTokens) : by.maxTokens;
  return Math.min(Math.ceil(patches * (by.tokensPerPatch ?? 1)), cap ?? Number.POSITIVE_INFINITY);
}

function sizeOfImagePart(url: string): ImageSize {
  const comma = url.startsWith('data:') ? url.indexOf(',') : -1;
  if (comma < 0) return UNMEASURED_IMAGE;
  const header = url.slice(comma + 1, comma + 1 + IMAGE_HEADER_BASE64_CHARS);
  return imageSize(Buffer.from(header, 'base64')) ?? UNMEASURED_IMAGE;
}

function partsOf(message: StepMessage): readonly unknown[] {
  const { multimodal_content: multimodal, content } = message as {
    multimodal_content?: unknown;
    content: unknown;
  };
  if (Array.isArray(multimodal)) return multimodal;
  return Array.isArray(content) ? content : [];
}

function mediaTokensOf(request: StepRequest): number {
  const metadata = getModelMetadataById(request.model);
  const rule = metadata?.imageInput?.tokenRule;
  let tokens = 0;
  for (const part of request.messages.flatMap(partsOf)) {
    const image =
      (part as { type?: unknown; image_url?: { url?: unknown; detail?: unknown } }) ?? {};
    if (image.type === 'image_url' && typeof image.image_url?.url === 'string') {
      const { url, detail } = image.image_url;
      tokens += expectedImageTokens(
        rule,
        sizeOfImagePart(url as string),
        typeof detail === 'string' ? detail : undefined,
      );
      continue;
    }
    const pages = withoutNativeDocumentData(part)?.pageCount ?? 0;
    if (pages > 0) {
      tokens +=
        pages *
        (metadata?.documentInput?.tokensPerPageImage ?? expectedImageTokens(rule, PAGE_IMAGE));
    }
  }
  return tokens;
}

/** Text admission's estimate leaves out: the arguments of the calls the model made. */
function toolCallTokens(request: StepRequest): number {
  return request.messages.reduce((sum, message) => {
    const calls = (message as { tool_calls?: unknown }).tool_calls;
    return Array.isArray(calls) && calls.length > 0
      ? sum + Math.ceil(JSON.stringify(calls).length / CHARS_PER_TOKEN)
      : sum;
  }, 0);
}

/** Admission's own estimate of the text, at least one token per character of a dense script. */
function textTokensOf(request: StepRequest): number {
  return (
    withDenseScriptFloor(
      estimateManagedPromptTokens(request),
      collectManagedPromptMaterials(request).join(''),
    ) + toolCallTokens(request)
  );
}

/** What the provider counted for a request, remembered so the next one is estimated from it. */
export function answeredPrompt(
  provider: string,
  request: StepRequest,
  usage: Pick<ObservedProviderUsage, 'inputTokens' | 'cacheReadTokens' | 'cacheWriteTokens'>,
): AnsweredPrompt | null {
  if (usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens <= 0) return null;
  return {
    model: request.model,
    textTokens: textTokensOf(request),
    mediaTokens: mediaTokensOf(request),
    inputTokens: isCacheTokensDisjointFromInput(provider)
      ? usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
      : usage.inputTokens,
  };
}

function expectedPromptTokens(
  request: StepRequest,
  previous: AnsweredPrompt | null | undefined,
): number {
  const textTokens = textTokensOf(request);
  const mediaTokens = mediaTokensOf(request);
  const grew =
    previous?.model === request.model &&
    textTokens >= previous.textTokens &&
    mediaTokens >= previous.mediaTokens;
  const expected = grew
    ? previous.inputTokens +
      (textTokens - previous.textTokens) +
      (mediaTokens - previous.mediaTokens)
    : textTokens + mediaTokens;
  const contextWindow = getModelMetadataById(request.model)?.contextWindow;
  return contextWindow && contextWindow > 0 ? Math.min(expected, contextWindow) : expected;
}

/** One kind of tool the provider runs itself: how often it may, and what one use typically costs. */
export interface HostedToolCost {
  kind: 'search' | 'fetch';
  uses: number;
  microusd: number;
}

export interface StepCost {
  /** The call without the tools the provider runs itself. */
  callMicrousd: number;
  hostedTools: HostedToolCost[];
}

function hostedKind(tool: unknown): HostedToolCost['kind'] | null {
  if (nativeSearchToolName(tool) !== '') return 'search';
  const type = (tool as { type?: unknown } | null)?.type;
  return typeof type === 'string' && type.startsWith(NATIVE_FETCH_TOOL_PREFIX) ? 'fetch' : null;
}

function requestedUses(tool: unknown, hostedSearches: number): number {
  const maxUses = (tool as { max_uses?: unknown }).max_uses;
  return typeof maxUses === 'number' ? maxUses : hostedSearches;
}

/**
 * What the next provider call is expected to cost: admission's estimate of the
 * text, images and pages by their provider's rule, the output cap that is sent,
 * and the price of a cache write for the part of the prompt a request writes.
 */
export function expectedStepCost(input: {
  provider: string;
  request: StepRequest;
  previous?: AnsweredPrompt | null | undefined;
  /** Searches the provider may still run, for a search tool that names no limit. */
  hostedSearches?: number | undefined;
}): StepCost {
  const { provider, request, previous } = input;
  const metadata = getModelMetadataById(request.model);
  // The counts below are ours, built the way the maker counts.
  const maker = metadata?.provider ?? provider;
  const speed = request.speed === 'fast' ? { speed: 'fast' as const } : {};
  const price = (usage: Partial<TokenUsage>): number => {
    const full = { promptTokens: 0, completionTokens: 0, totalTokens: 0, ...speed, ...usage };
    return (
      LLMCostCalculator.calculateListCostMicrousd(maker, request.model, full) ??
      LLMCostCalculator.calculateCostMicrousd(provider, request.model, full)
    );
  };

  const prompt = expectedPromptTokens(request, previous);
  const known = previous?.model === request.model ? Math.min(previous.inputTokens, prompt) : 0;
  const written =
    request.usePromptCache === true && metadata?.cachePolicy?.explicitBreakpoints === true
      ? prompt - known
      : 0;
  const callMicrousd = price({
    promptTokens: isCacheTokensDisjointFromInput(maker) ? prompt - written : prompt,
    cacheCreationInputTokens: written,
    completionTokens: request.max_tokens,
    totalTokens: prompt + request.max_tokens,
  });

  const uses = { search: 0, fetch: 0 };
  for (const tool of request.tools ?? []) {
    const kind = hostedKind(tool);
    if (kind) uses[kind] += requestedUses(tool, input.hostedSearches ?? 1);
  }
  const hostedTools: HostedToolCost[] = [];
  if (uses.search > 0) {
    hostedTools.push({
      kind: 'search',
      uses: uses.search,
      microusd:
        priceServerToolUsage({ provider, webSearchRequests: 1 }).chargeMicrousd +
        price({ promptTokens: TYPICAL_SEARCH_TOKENS }),
    });
  }
  if (uses.fetch > 0) {
    hostedTools.push({
      kind: 'fetch',
      uses: uses.fetch,
      microusd:
        priceServerToolUsage({ provider, webFetchRequests: 1 }).chargeMicrousd +
        price({ promptTokens: TYPICAL_PAGE_TOKENS }),
    });
  }
  return {
    callMicrousd: callMicrousd + hostedCodeSessionReserveMicrousd(provider, request.tools),
    hostedTools,
  };
}

export function hostedToolsMicrousd(cost: StepCost): number {
  return cost.hostedTools.reduce((sum, tool) => sum + tool.uses * tool.microusd, 0);
}

/** How often the provider may use a tool of its own in one call. */
export type HostedToolLimits = Partial<Record<HostedToolCost['kind'], number>>;

/** What the room above the call itself pays for, searches first. Null when it pays for all. */
export function affordableHostedTools(
  cost: StepCost,
  availableMicrousd: number,
  leastUses: number,
): HostedToolLimits | null {
  let room = Math.max(0, availableMicrousd - cost.callMicrousd);
  const limits: HostedToolLimits = {};
  let fewer = false;
  for (const tool of cost.hostedTools) {
    const paid = tool.microusd > 0 ? Math.floor(room / tool.microusd) : tool.uses;
    const uses = Math.min(tool.uses, Math.max(leastUses, paid));
    limits[tool.kind] = uses;
    fewer ||= uses < tool.uses;
    room = Math.max(0, room - uses * tool.microusd);
  }
  return fewer ? limits : null;
}

/**
 * The request with the limits its tools are sent with. Anthropic and OpenAI take
 * a number; Google does not, so its search is either offered or left out.
 */
export function withHostedToolLimits<T extends { tools?: readonly unknown[] | undefined }>(
  request: T & { tool_choice?: unknown },
  limits: HostedToolLimits | null,
): T {
  if (!limits || !request.tools) return request;
  const tools = request.tools.flatMap((tool) => {
    const kind = hostedKind(tool);
    const limit = kind ? limits[kind] : undefined;
    if (limit === undefined) return [tool];
    if (limit <= 0) return [];
    if (nativeSearchToolName(tool) === 'google-builtin') return [tool];
    return [{ ...(tool as object), max_uses: limit }];
  });
  const forced = request.tool_choice !== undefined && request.tool_choice !== 'none';
  return {
    ...request,
    tools: tools.length > 0 ? tools : undefined,
    ...(forced && tools.length < request.tools.length
      ? { tool_choice: tools.length > 0 ? 'auto' : undefined }
      : {}),
  };
}
