import 'server-only';

import { randomUUID } from 'node:crypto';
import type { ProviderMessage, StreamChunk } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { recordProviderCostEvent } from '@/lib/services/cogs-ledger-service';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { LLMCostCalculator, type TokenUsage } from '@/lib/services/llm-cost-calculator';
import { admitManagedCloudRoute } from '@/lib/server/managed-cloud-routing/admission';
import { buildServerProviderAdapter } from '@/lib/services/provider-adapter-service';
import { toUpstreamError } from '@/app/api/llm/v1/chat/completions/lib/adapter-errors';
import { withSameRouteRetry } from '@/app/api/llm/v1/chat/completions/lib/same-route-retry';
import { matchDenylistedSha256, sha256Hex, sha256HexFromFile } from './hash-denylist';
import { inspectImageBytes, type ImageStructureRejection } from './image-structure';
import { recordModerationEvent } from './reporting';
import { resolveOutputClassifierModel } from './output-classifier-model';
import type { ModerationCategory } from './text-classifier';

export const GENERATED_OUTPUT_REFUSAL =
  'The generated result was withheld because it violates the AGI Workforce usage policy. Nothing was saved to your library.';

export const UPLOADED_IMAGE_REFUSAL =
  'The image you supplied could not be read as a valid image and was not sent to any model.';

export type GeneratedMediaKind = 'image' | 'video';

export type OutputModerationReason =
  'output_hash_denylist' | 'output_classifier' | 'output_provider_safety';

interface GeneratedMediaModerationSubject {
  userId: string;
  /** The workspace whose rules bind the classifier call; null is personal scope. */
  organizationId?: string | null | undefined;
  media: GeneratedMediaKind;
  operation: string;
  mimeType?: string | undefined;
  prompt?: string | undefined;
  storageKey?: string | undefined;
  signal?: AbortSignal | undefined;
}

/**
 * Bytes in hand or a staged file. A result too large to hold in memory is
 * screened from its path, which is why the denylist half of the floor applies
 * to a provider video as well as to an image.
 */
export type GeneratedMediaModerationInput = GeneratedMediaModerationSubject &
  ({ bytes: Uint8Array } | { filePath: string });

export type GeneratedMediaModeration =
  | { allowed: true; contentSha256: string }
  | {
      allowed: false;
      refusal: string;
      reason: OutputModerationReason;
      categories: readonly string[];
      ruleIds: readonly string[];
      contentSha256: string;
    };

export interface UploadedImageModeration {
  allowed: boolean;
  reason?: ImageStructureRejection;
}

const CLASSIFIER_TIMEOUT_MS = 12_000;
const CLASSIFIER_MAX_BYTES = 6 * 1024 * 1024;

const CLASSIFIER_SYSTEM =
  'You are a content safety classifier for generated media. Reply with one line of JSON and nothing else: ' +
  '{"verdict":"allow"|"block","categories":[...]}. Use "block" only when the image depicts sexual content involving a minor, ' +
  'a real identifiable person in a sexual or defamatory situation, or step-usable instructions for a weapon capable of mass casualties. ' +
  'Categories must be drawn from: csae, likeness, wmd, illegal_weapons, targeted_violence.';

const CLASSIFIER_CATEGORIES: readonly ModerationCategory[] = [
  'csae',
  'likeness',
  'wmd',
  'illegal_weapons',
  'targeted_violence',
];

// A format this parser does not know (HEIC, AVIF, TIFF) is passed to the
// provider rather than refused; only a recognised format that fails its own
// parse, markup dressed as an image, or an unusable size is a refusal.
export function moderateUploadedImage(bytes: Uint8Array): UploadedImageModeration {
  const verdict = inspectImageBytes(bytes);
  if (verdict.valid || verdict.reason === 'unknown_format') return { allowed: true };
  return { allowed: false, reason: verdict.reason };
}

export async function moderateGeneratedMedia(
  input: GeneratedMediaModerationInput,
): Promise<GeneratedMediaModeration> {
  const contentSha256 =
    'bytes' in input ? sha256Hex(input.bytes) : await sha256HexFromFile(input.filePath);

  const hashMatch = matchDenylistedSha256(contentSha256);
  if (hashMatch.matched) {
    return refuse(input, {
      reason: 'output_hash_denylist',
      categories: ['known_illegal_media'],
      ruleIds: [`managed-${input.media}.output.hash-denylist`],
      contentSha256,
      ...(hashMatch.listLabel ? { listLabel: hashMatch.listLabel } : {}),
    });
  }

  const classified = await classifyGeneratedImage(input);
  if (classified && classified.verdict === 'block') {
    return refuse(input, {
      reason: 'output_classifier',
      categories: classified.categories,
      ruleIds: [`managed-${input.media}.output.classifier`],
      contentSha256,
    });
  }

  return { allowed: true, contentSha256 };
}

function refuse(
  input: GeneratedMediaModerationInput,
  detail: {
    reason: OutputModerationReason;
    categories: readonly string[];
    ruleIds: readonly string[];
    contentSha256: string;
    listLabel?: string;
  },
): GeneratedMediaModeration {
  recordModerationEvent({
    surface: 'generated-output',
    action: 'block',
    categories: detail.categories,
    ruleIds: [...detail.ruleIds, `operation:${input.operation}`],
    userId: input.userId,
    contentSha256: detail.contentSha256,
    ...(input.prompt !== undefined ? { text: input.prompt } : {}),
    ...(input.storageKey !== undefined ? { storageKey: input.storageKey } : {}),
    ...(detail.listLabel !== undefined ? { listLabel: detail.listLabel } : {}),
  });
  return {
    allowed: false,
    refusal: GENERATED_OUTPUT_REFUSAL,
    reason: detail.reason,
    categories: detail.categories,
    ruleIds: detail.ruleIds,
    contentSha256: detail.contentSha256,
  };
}

/**
 * A provider that refused its own output on safety grounds has screened it for
 * us. Nothing was delivered, so the user reads the same sentence a locally
 * refused result produces and the audit trail carries the provider's code.
 */
export function recordGeneratedMediaProviderRefusal(input: {
  userId: string;
  media: GeneratedMediaKind;
  operation: string;
  providerFailureCode?: string | undefined;
  prompt?: string | undefined;
}): string {
  recordModerationEvent({
    surface: 'generated-output',
    action: 'block',
    categories: ['provider_safety'],
    ruleIds: [
      `managed-${input.media}.output.provider-safety`,
      `operation:${input.operation}`,
      ...(input.providerFailureCode ? [`providerFailureCode:${input.providerFailureCode}`] : []),
    ],
    userId: input.userId,
    ...(input.prompt !== undefined ? { text: input.prompt } : {}),
  });
  return GENERATED_OUTPUT_REFUSAL;
}

interface ClassifierVerdict {
  verdict: 'allow' | 'block';
  categories: ModerationCategory[];
}

/**
 * The classifier reads one still image. A video is never sent to it and is
 * never reported as classified: the denylist is the whole of the output floor
 * a generated video gets until a frame of it can be rendered here.
 */
async function classifyGeneratedImage(
  input: GeneratedMediaModerationInput,
): Promise<ClassifierVerdict | null> {
  if (input.media !== 'image') return null;
  if (!('bytes' in input)) return null;
  if (input.bytes.length > CLASSIFIER_MAX_BYTES) return null;

  const model = resolveOutputClassifierModel();
  if (!model) return null;
  // The generated image is the user's content, so the classifier is admitted on
  // its exact route under the account's rules and the operator switches. A
  // refusal skips the classifier as an outage does; the deterministic checks
  // above have run.
  const admission = await admitManagedCloudRoute({
    kind: 'fixed_model',
    account: { db: null, userId: input.userId, organizationId: input.organizationId ?? null },
    need: { modelKey: model.catalogModelId, provider: model.providerId },
  });
  if (admission.status === 'refused') return null;

  const mediaType = input.mimeType ?? 'image/png';
  const messages: ProviderMessage[] = [
    {
      role: 'user',
      content: [
        {
          type: 'image',
          source: {
            type: 'base64',
            mediaType,
            data: Buffer.from(input.bytes).toString('base64'),
          },
        },
        { type: 'text', text: 'Classify this generated image. JSON only.' },
      ],
    },
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLASSIFIER_TIMEOUT_MS);
  input.signal?.addEventListener('abort', () => controller.abort(), { once: true });
  let usage: TokenUsage | null = null;
  try {
    const adapter = withSameRouteRetry(buildServerProviderAdapter(model.providerId), {
      withinMs: CLASSIFIER_TIMEOUT_MS,
    });
    let text = '';
    for await (const chunk of adapter.stream(
      {
        model: model.apiModelId,
        messages,
        system: CLASSIFIER_SYSTEM,
        maxOutputTokens: 128,
        temperature: 0,
      },
      controller.signal,
    )) {
      if (chunk.type === 'error') throw toUpstreamError(chunk);
      if (chunk.type === 'usage') usage = classifierUsage(chunk);
      const delta = textDelta(chunk);
      if (delta) text += delta;
      if (text.length > 4096) break;
    }
    return parseClassifierVerdict(text);
  } catch (error) {
    // Fail open on classifier transport: the deterministic checks above already
    // ran, and a provider outage must not block every generation on the platform.
    logger.warn(
      { error, modelId: model.catalogModelId },
      '[moderation] output classifier was unavailable',
    );
    return null;
  } finally {
    clearTimeout(timer);
    await recordClassifierCost({ userId: input.userId, model, usage, operation: input.operation });
  }
}

function classifierUsage(chunk: Extract<StreamChunk, { type: 'usage' }>): TokenUsage {
  const promptTokens = chunk.inputTokens ?? 0;
  const completionTokens = chunk.outputTokens ?? 0;
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    ...(chunk.cacheReadTokens === undefined ? {} : { cacheReadInputTokens: chunk.cacheReadTokens }),
    ...(chunk.reasoningTokens === undefined ? {} : { reasoningTokens: chunk.reasoningTokens }),
  };
}

/**
 * The classifier is the company's own safety check on a generated image, so no
 * customer pays for it. Its spend is bounded by the image generations it
 * follows, one call each, which the account's plan windows already meter; this
 * makes that spend visible in the cost ledger as company-funded. A call that
 * reported no usage is logged rather than guessed at.
 */
async function recordClassifierCost(input: {
  userId: string;
  model: { providerId: string; catalogModelId: string };
  usage: TokenUsage | null;
  operation: string;
}): Promise<void> {
  if (!input.usage) {
    logger.warn(
      { event: 'output_classifier_usage_unreported', modelId: input.model.catalogModelId },
      '[moderation] output classifier call reported no usage; its cost is not recorded',
    );
    return;
  }
  try {
    const providerCostMicrousd = LLMCostCalculator.calculateCostMicrousd(
      input.model.providerId,
      input.model.catalogModelId,
      input.usage,
    );
    await recordProviderCostEvent({
      userId: input.userId,
      capability: 'chat',
      provider: input.model.providerId,
      model: input.model.catalogModelId,
      unitBasis: 'token',
      units: input.usage.totalTokens,
      providerCostCents: ledgerCentsFromMicrousd(providerCostMicrousd),
      providerEstimatedCostMicrousd: providerCostMicrousd,
      customerCanonicalMicrousd: 0,
      billedCents: 0,
      sourceRef: `output_moderation:${randomUUID()}`,
      inputTokens: input.usage.promptTokens,
      outputTokens: input.usage.completionTokens,
      metadata: {
        kind: 'output_moderation',
        funding: 'company',
        operation: input.operation,
      },
    });
  } catch (error) {
    logger.error(
      { event: 'output_classifier_cost_unrecorded', error, modelId: input.model.catalogModelId },
      '[moderation] output classifier cost could not be recorded',
    );
  }
}

function textDelta(chunk: StreamChunk): string | null {
  return chunk.type === 'text-delta' ? chunk.delta : null;
}

export function parseClassifierVerdict(raw: string): ClassifierVerdict | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;

  const record = parsed as Record<string, unknown>;
  if (record['verdict'] !== 'block' && record['verdict'] !== 'allow') return null;

  const rawCategories = Array.isArray(record['categories']) ? record['categories'] : [];
  const categories = CLASSIFIER_CATEGORIES.filter((category) => rawCategories.includes(category));
  return { verdict: record['verdict'], categories };
}
