import 'server-only';

export const runtime = 'nodejs';

import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireEnv } from '@shared/utils/env';
import { getClerkAuthUser } from '@/lib/api-auth';
import { buildAdultEligibilityGateResponse } from '@/lib/server/adult-eligibility-gate';
import { withErrorHandler } from '@/lib/error-handler';
import { withAdmittedRateLimitHeaders } from '@/lib/rate-limit-headers';
import { withRateLimit } from '@/lib/rate-limit';
import { requireCsrfToken } from '@/lib/csrf';
import { logger } from '@/lib/logger';
import { UPLOAD_REJECTED_MESSAGE, scanUploadBytes } from '@/lib/security/upload-scan';
import { handleCorsPreflightRequest, getCorsHeaders, getSecurityHeaders } from '@/lib/cors';
import {
  buildManagedComputeGateResponse,
  buildOrganizationPolicyGateResponse,
  buildSpendLimitGateResponse,
} from '@/lib/managed-compute-gate';
import { buildManagedRouteGateResponse } from '@/lib/server/managed-cloud-routing/route-gate';
import {
  TRANSCRIPTION_KEYWORDS_FIELD,
  TRANSCRIPTION_MAX_KEYWORDS,
  TRANSCRIPTION_MAX_KEYWORD_CHARS,
} from '@agiworkforce/cloud-contracts';
import { estimateTokens } from '@agiworkforce/routing';
import {
  managedCloudSurfaceRefusal,
  resolveAuthenticatedSurface,
} from '../../chat/completions/lib/request-surface';
import {
  getRoutingSlotModel,
  getVoiceLiveBackendModel,
  MICROUSD_PER_USD,
  resolveEffectiveModelPricingForInputTokens,
  type ModelMetadata,
  type PricedModel,
  isFlagshipModel,
} from '@agiworkforce/types';
import { formatBytes } from '@agiworkforce/utils/format';
import { providerApiUrl } from '@/lib/server/provider-endpoints';
// reserve_managed_usage_request_with_limits refuses any caller whose
// current_app_user_id() does not equal the userId it is passed, so the reservation has to
// run on a tenant-scoped handle. getUserScopedDb covers both a session cookie and a
// developer API key (inference:write) bearer.
import { getUserScopedDb } from '@/lib/server/rls-db';
import { developerProjectSpendRefusal } from '@/lib/developer-api/project-spend';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import {
  ManagedUsageRequestError,
  createManagedUsageErrorBody,
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  managedUsageAttemptKey,
  markManagedUsageClientDelivered,
  markManagedUsageProviderStarted,
  parseManagedUsageIdempotencyKey,
  PROJECT_SPEND_HELD_CODE,
  reserveManagedUsageRequest,
  type ManagedQuotaRecovery,
  type ManagedUsageRequestReservation,
} from '@/lib/services/managed-usage-request-service';
import { usageRefusalForAccount } from '@/lib/services/account-usage-refusal';
import {
  TRANSCRIPTION_OPERATION,
  assertTierUnitAllowance,
} from '@/lib/services/tier-unit-quota-service';
import { recordSettledProviderCost } from '@/lib/services/cogs-ledger-service';
import { settleAbandonedVoiceSessions } from '@/app/api/voice/live/sessions/lib/voice-session-reconcile';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import {
  freeVoiceAllowanceSeconds,
  freeVoiceAllowanceUsedError,
  grantFreeVoiceSeconds,
  settleFreeDictationSeconds,
  settleFreeVoiceSeconds,
} from '@/lib/voice/free-voice-allowance';
import { assertFreeVoiceAdmitted } from '@/lib/voice/free-voice-program';
import { measureAudioSeconds } from '@/lib/voice/audio-duration';
import {
  buildManagedComputeAccessGateResponse,
  evaluateManagedComputeSubscriptionAccess,
} from '@/lib/services/managed-compute-access';
import { sideCallProviderAllowed } from '@/lib/server/side-call-training-policy';
import { chosenMediaModel } from '@/lib/server/platform-services';
import { servedTranscriptionModel } from '@/lib/voice/transcription-models';
import { REGION_UNAVAILABLE_BODY, decideRegionAccess } from '@/lib/region-access';

function audioTypeFromHead(head: Uint8Array): string | null {
  if (head.length < 4) return null;
  if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) return 'audio/mpeg';
  if (head[0] === 0xff && (head[1]! & 0xe0) === 0xe0) return 'audio/mpeg';
  if (
    head.length >= 12 &&
    head[0] === 0x52 &&
    head[1] === 0x49 &&
    head[2] === 0x46 &&
    head[3] === 0x46 &&
    head[8] === 0x57 &&
    head[9] === 0x41 &&
    head[10] === 0x56 &&
    head[11] === 0x45
  )
    return 'audio/wav';
  if (head[0] === 0x4f && head[1] === 0x67 && head[2] === 0x67 && head[3] === 0x53)
    return 'audio/ogg';
  if (
    head.length >= 8 &&
    head[4] === 0x66 &&
    head[5] === 0x74 &&
    head[6] === 0x79 &&
    head[7] === 0x70
  )
    return 'audio/mp4';
  if (head[0] === 0x66 && head[1] === 0x4c && head[2] === 0x61 && head[3] === 0x43)
    return 'audio/flac';
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3)
    return 'audio/webm';
  return null;
}

// OpenAI publishes ~$0.006 per audio minute for the transcription model against its $6/1M
// audio-input rate, i.e. ~1,000 audio tokens per minute. Spoken English near
// 150 wpm lands around 4 transcript tokens per second. Used only to bound the pre-flight
// reservation and to settle when the provider omits a usage block.
const INPUT_TOKENS_PER_AUDIO_SECOND = 17;
const OUTPUT_TOKENS_PER_AUDIO_SECOND = 4;

// Lowest plausible byte rates, so bytes / rate is an upper bound on duration rather than a guess.
const UNCOMPRESSED_AUDIO_BYTES_PER_SECOND = 8_000;
const COMPRESSED_AUDIO_BYTES_PER_SECOND = 2_000;
// The free allowance is a grant of minutes, so a recording is charged its decoded length
// (`measureAudioSeconds`). A format that is not read there, or a file that does not parse,
// is counted at 6 kb/s, the lowest Opus rate (RFC 6716, section 2.1.1), so no encoding
// of the accepted formats holds more audio than the bytes are charged for.
const FREE_ALLOWANCE_COMPRESSED_BYTES_PER_SECOND = 750;
const UNCOMPRESSED_AUDIO_TYPES = new Set(['audio/wav', 'audio/wave', 'audio/x-wav', 'audio/flac']);

const MIME_PARAMETER_SEPARATOR = ';';

// MediaRecorder reports its container with the codec parameter attached, so every real
// browser recording arrives as `audio/webm;codecs=opus` rather than the bare essence the
// allowlist and the byte-rate table are keyed by.
export function audioMimeEssence(value: string): string {
  return value.split(MIME_PARAMETER_SEPARATOR)[0]?.trim().toLowerCase() ?? '';
}

function isUncompressedAudioHead(head: Uint8Array): boolean {
  const riffWave =
    head.length >= 12 &&
    head[0] === 0x52 &&
    head[1] === 0x49 &&
    head[2] === 0x46 &&
    head[3] === 0x46 &&
    head[8] === 0x57 &&
    head[9] === 0x41 &&
    head[10] === 0x56 &&
    head[11] === 0x45;
  const flac =
    head.length >= 4 &&
    head[0] === 0x66 &&
    head[1] === 0x4c &&
    head[2] === 0x61 &&
    head[3] === 0x43;
  return riffWave || flac;
}

// The declared MIME type is caller-controlled; the uncompressed (cheaper-per-byte) rate is
// only granted when the magic bytes agree, so a compressed file cannot under-count minutes.
export function estimateAudioSeconds(
  byteSize: number,
  mimeType: string,
  head?: Uint8Array,
  compressedBytesPerSecond: number = COMPRESSED_AUDIO_BYTES_PER_SECOND,
): number {
  const uncompressed =
    UNCOMPRESSED_AUDIO_TYPES.has(mimeType) && (head === undefined || isUncompressedAudioHead(head));
  const bytesPerSecond = uncompressed
    ? UNCOMPRESSED_AUDIO_BYTES_PER_SECOND
    : compressedBytesPerSecond;
  return Math.max(1, Math.ceil(byteSize / bytesPerSecond));
}

const MICROUSD_PER_LEDGER_CENT = 10_000;
const SECONDS_PER_MINUTE = 60;

export function estimateTranscriptionCostMicrousd(
  model: PricedModel,
  inputTokens: number,
  outputTokens: number,
  pricedAt: Date = new Date(),
): number {
  const pricing = resolveEffectiveModelPricingForInputTokens(model, pricedAt, inputTokens);
  const costDollars =
    (pricing.inputCost * inputTokens + pricing.outputCost * outputTokens) / 1_000_000;
  return costDollars > 0 ? Math.max(1, Math.ceil(costDollars * MICROUSD_PER_USD)) : 0;
}

export function estimateTranscriptionCostCents(
  model: PricedModel,
  inputTokens: number,
  outputTokens: number,
  pricedAt: Date = new Date(),
): number {
  return Math.ceil(
    estimateTranscriptionCostMicrousd(model, inputTokens, outputTokens, pricedAt) /
      MICROUSD_PER_LEDGER_CENT,
  );
}

/** The price of a recording on a model its provider bills by the audio minute. */
export function audioMinuteCostMicrousd(usdPerMinute: number, seconds: number): number {
  if (!(usdPerMinute > 0) || !(seconds > 0)) return 0;
  return Math.max(1, Math.ceil((seconds / SECONDS_PER_MINUTE) * usdPerMinute * MICROUSD_PER_USD));
}

type TranscriptionPricedModel = PricedModel & Pick<ModelMetadata, 'audioPerMinuteCost'>;

/**
 * The words a caller expects to hear, or null when the field is not usable.
 * A word with an angle bracket is left out: the provider's keyword list refuses
 * the whole request over one, and it is not something a person says.
 */
export function readTranscriptionKeywords(formData: Pick<FormData, 'getAll'>): string[] | null {
  const entries = formData.getAll(TRANSCRIPTION_KEYWORDS_FIELD);
  if (entries.length > TRANSCRIPTION_MAX_KEYWORDS) return null;
  const keywords: string[] = [];
  for (const entry of entries) {
    if (typeof entry !== 'string') return null;
    const keyword = entry.replace(/\s+/gu, ' ').trim();
    if (keyword.length > TRANSCRIPTION_MAX_KEYWORD_CHARS) return null;
    if (keyword === '' || /[<>]/u.test(keyword) || keywords.includes(keyword)) continue;
    keywords.push(keyword);
  }
  return keywords;
}

/** Adds the words under the field the model documents; returns the prompt text it is billed for. */
export function appendTranscriptionKeywords(
  form: Pick<FormData, 'append'>,
  model: Pick<ModelMetadata, 'transcriptionKeywordsField'>,
  keywords: readonly string[],
): string {
  if (keywords.length === 0) return '';
  if (model.transcriptionKeywordsField === 'keywords') {
    for (const keyword of keywords) form.append('keywords[]', keyword);
    return '';
  }
  if (model.transcriptionKeywordsField !== 'prompt') return '';
  const prompt = keywords.join(', ');
  form.append('prompt', prompt);
  return prompt;
}

function providerErrorCode(body: string): string | null {
  try {
    const code = (JSON.parse(body) as { error?: { code?: unknown } } | null)?.error?.code;
    return typeof code === 'string' && /^[a-z0-9_]{1,64}$/u.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** What a recording of at most this length can cost, whichever unit its model is billed in. */
export function reserveTranscriptionCostMicrousd(
  model: TranscriptionPricedModel,
  estimatedSeconds: number,
  promptTokens = 0,
): number {
  if (model.audioPerMinuteCost !== undefined) {
    return audioMinuteCostMicrousd(model.audioPerMinuteCost, estimatedSeconds);
  }
  return estimateTranscriptionCostMicrousd(
    model,
    estimatedSeconds * INPUT_TOKENS_PER_AUDIO_SECOND + promptTokens,
    estimatedSeconds * OUTPUT_TOKENS_PER_AUDIO_SECOND,
  );
}

interface SettledTokens {
  inputTokens: number;
  outputTokens: number;
  source: 'provider_tokens' | 'provider_duration' | 'estimated_duration';
}

function isPositiveNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function settleTranscriptionTokens(
  payload: unknown,
  estimatedSeconds: number,
  promptTokens = 0,
): SettledTokens {
  const usage =
    payload && typeof payload === 'object'
      ? ((payload as { usage?: unknown }).usage as Record<string, unknown> | undefined)
      : undefined;

  if (usage && isPositiveNumber(usage['input_tokens'])) {
    return {
      inputTokens: Math.ceil(usage['input_tokens']),
      outputTokens: isNonNegativeNumber(usage['output_tokens'])
        ? Math.ceil(usage['output_tokens'])
        : 0,
      source: 'provider_tokens',
    };
  }

  if (usage && isPositiveNumber(usage['seconds'])) {
    const seconds = Math.max(1, Math.ceil(usage['seconds']));
    return {
      inputTokens: seconds * INPUT_TOKENS_PER_AUDIO_SECOND + promptTokens,
      outputTokens: seconds * OUTPUT_TOKENS_PER_AUDIO_SECOND,
      source: 'provider_duration',
    };
  }

  return {
    inputTokens: estimatedSeconds * INPUT_TOKENS_PER_AUDIO_SECOND + promptTokens,
    outputTokens: estimatedSeconds * OUTPUT_TOKENS_PER_AUDIO_SECOND,
    source: 'estimated_duration',
  };
}

interface SettledTranscription {
  costMicrousd: number;
  source: SettledTokens['source'] | 'measured_duration';
  usage: { inputTokens: number; outputTokens: number } | { billedAudioSeconds: number };
}

/**
 * What the call cost. A model billed by the audio minute settles on the length
 * the provider reports, then on the length the recording decodes to, and only
 * then on the size-derived bound; a token count never prices one.
 */
export function settleTranscription(
  model: TranscriptionPricedModel,
  payload: unknown,
  audio: { estimatedSeconds: number; measuredSeconds: number | null; promptTokens?: number },
): SettledTranscription {
  if (model.audioPerMinuteCost === undefined) {
    const { source, ...tokens } = settleTranscriptionTokens(
      payload,
      audio.estimatedSeconds,
      audio.promptTokens,
    );
    return {
      costMicrousd: estimateTranscriptionCostMicrousd(
        model,
        tokens.inputTokens,
        tokens.outputTokens,
      ),
      source,
      usage: tokens,
    };
  }
  const reported = (payload as { usage?: { seconds?: unknown } } | null | undefined)?.usage
    ?.seconds;
  const [seconds, source] = isPositiveNumber(reported)
    ? ([reported, 'provider_duration'] as const)
    : audio.measuredSeconds !== null
      ? ([audio.measuredSeconds, 'measured_duration'] as const)
      : ([audio.estimatedSeconds, 'estimated_duration'] as const);
  return {
    costMicrousd: audioMinuteCostMicrousd(model.audioPerMinuteCost, seconds),
    source,
    usage: { billedAudioSeconds: seconds },
  };
}

/**
 * Seconds a free dictation is charged: its byte-floor length, or the provider-reported
 * duration when longer. Token-billed models report no duration and their audio-token
 * rate is undocumented, so they settle on the byte floor.
 */
function freeDictationAudioSeconds(
  audioBytes: Uint8Array,
  mimeEssence: string,
  headBytes: Uint8Array,
): number {
  const measured = measureAudioSeconds(audioBytes);
  return measured === null
    ? estimateAudioSeconds(
        audioBytes.length,
        mimeEssence,
        headBytes,
        FREE_ALLOWANCE_COMPRESSED_BYTES_PER_SECOND,
      )
    : Math.max(1, Math.ceil(measured));
}

function freeDictationBilledSeconds(
  payload: unknown,
  settled: Pick<SettledTranscription, 'source'>,
  floorSeconds: number,
): number {
  if (settled.source !== 'provider_duration') return floorSeconds;
  const usage =
    payload && typeof payload === 'object'
      ? ((payload as { usage?: unknown }).usage as Record<string, unknown> | undefined)
      : undefined;
  const reported = usage?.['seconds'];
  return isPositiveNumber(reported) ? Math.max(floorSeconds, Math.ceil(reported)) : floorSeconds;
}

function managedUsageErrorResponse(
  request: NextRequest,
  error: ManagedUsageRequestError,
  recovery?: ManagedQuotaRecovery | null,
): NextResponse {
  return NextResponse.json(
    createManagedUsageErrorBody(
      error,
      error.status === 402 || error.status === 429 ? 'insufficient_quota' : 'invalid_request_error',
      recovery,
    ),
    {
      status: error.status,
      headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
    },
  );
}

/**
 * Fixed copy per status rather than the upstream body, which can carry a
 * request id, an account or organization identifier, or a quota message meant
 * for the key's owner. The image and video routes map failures the same way.
 */
function describeTranscriptionFailure(status: number): string {
  if (status === 400) return 'That audio could not be transcribed. Try a different recording.';
  if (status === 401 || status === 403) {
    return 'Transcription is unavailable for this account right now.';
  }
  if (status === 413) return 'That recording is too large to transcribe.';
  if (status === 415) return 'That audio format is not supported.';
  if (status === 429) return 'Transcription is busy right now. Try again in a moment.';
  if (status >= 500) return 'The transcription provider is unavailable. Try again shortly.';
  return 'Transcription failed.';
}

const FREE_ALLOWANCE_GRANT_KEY = 'recording';

export type TranscriptionAdmission = (request: NextRequest, userId: string) => Promise<void>;

async function handleTranscriptions(request: NextRequest, admit?: TranscriptionAdmission) {
  const preflightResponse = handleCorsPreflightRequest(request);
  if (preflightResponse) return preflightResponse;

  const region = decideRegionAccess(request.headers, process.env);
  if (region.blocked) {
    return NextResponse.json(REGION_UNAVAILABLE_BODY, {
      status: 451,
      headers: {
        'x-agi-region-block': region.place,
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
      },
    });
  }

  const csrfError = await requireCsrfToken(request);
  if (csrfError) {
    return csrfError as NextResponse;
  }

  const rateLimitResponse = await withRateLimit(request, 'audio-transcription');
  if (rateLimitResponse) return rateLimitResponse;

  const auth = await getClerkAuthUser(request, { apiKeyScope: 'inference:write' });
  const { userId, apiKeyId } = auth;
  await admit?.(request, userId);

  const ageGateResponse = await buildAdultEligibilityGateResponse({
    userId,
    request,
    gate: 'audio-transcription',
    headers: { ...getCorsHeaders(request), ...getSecurityHeaders() },
  });
  if (ageGateResponse) return ageGateResponse;

  if (apiKeyId) {
    const spendRefusal = await developerProjectSpendRefusal(
      { userId, apiKeyId },
      { ...getCorsHeaders(request), ...getSecurityHeaders() },
    );
    if (spendRefusal) return spendRefusal;
  }

  const managedGateResponse = buildManagedComputeGateResponse(
    request,
    {
      provider: 'openai',
      model: 'audio-transcription',
      feature: 'audio_transcription',
    },
    {
      ...getCorsHeaders(request),
      ...getSecurityHeaders(),
    },
  );
  if (managedGateResponse) return managedGateResponse;

  const surface = resolveAuthenticatedSurface(request, {
    token: request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '',
    surfaceClass: auth.surfaceClass,
    boundSurface: auth.boundSurface,
  });
  const policyGateResponse = await buildOrganizationPolicyGateResponse(
    userId,
    request,
    {
      provider: 'openai',
      model: 'audio-transcription',
      feature: 'audio_transcription',
      surface,
    },
    {
      ...getCorsHeaders(request),
      ...getSecurityHeaders(),
    },
  );
  if (policyGateResponse) return policyGateResponse;

  // The workspace budget, checked before any credit is reserved so a turn
  // that a spend cap will refuse never spends anything first.
  const spendGateResponse = await buildSpendLimitGateResponse(userId);
  if (spendGateResponse) return spendGateResponse;

  let formData: FormData;
  try {
    formData = (await request.formData()) as unknown as FormData;
  } catch (err) {
    logger.error({ err }, 'Failed to parse transcription form data');
    return NextResponse.json(
      {
        error: {
          message: 'Invalid multipart form data',
          type: 'invalid_request_error',
        },
      },
      {
        status: 400,
        headers: {
          ...getCorsHeaders(request),
          ...getSecurityHeaders(),
        },
      },
    );
  }

  const file = formData.get('file');
  if (!file || typeof file === 'string') {
    return NextResponse.json(
      {
        error: {
          message: 'Missing audio file',
          type: 'invalid_request_error',
        },
      },
      {
        status: 400,
        headers: {
          ...getCorsHeaders(request),
          ...getSecurityHeaders(),
        },
      },
    );
  }

  const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
  const ALLOWED_AUDIO_TYPES = new Set([
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/m4a',
    'audio/x-m4a',
    'audio/wav',
    'audio/wave',
    'audio/x-wav',
    'audio/webm',
    'audio/ogg',
    'audio/flac',
  ]);
  if (file.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      {
        error: {
          message: `The recording is too large. The limit is ${formatBytes(MAX_AUDIO_BYTES, 0)}.`,
          type: 'invalid_request_error',
        },
      },
      {
        status: 413,
        headers: {
          ...getCorsHeaders(request),
          ...getSecurityHeaders(),
        },
      },
    );
  }
  // OpenAI's Node library sends a file stream with no type of its own.
  const declaredType = audioMimeEssence(file.type);
  const typeUndeclared = !declaredType || declaredType === 'application/octet-stream';
  if (!typeUndeclared && !ALLOWED_AUDIO_TYPES.has(declaredType)) {
    return NextResponse.json(
      {
        error: {
          message: `Unsupported audio MIME type: ${file.type}`,
          type: 'invalid_request_error',
        },
      },
      {
        status: 415,
        headers: {
          ...getCorsHeaders(request),
          ...getSecurityHeaders(),
        },
      },
    );
  }
  const audioBytes = new Uint8Array(await file.arrayBuffer());
  const headBytes = audioBytes.subarray(0, 12);
  const uploadName = 'name' in file && typeof file.name === 'string' ? file.name : undefined;
  const sniffedType = audioTypeFromHead(headBytes);
  if (!sniffedType) {
    return NextResponse.json(
      {
        error: {
          message: 'Audio file content does not match a supported audio format',
          type: 'invalid_request_error',
        },
      },
      {
        status: 415,
        headers: {
          ...getCorsHeaders(request),
          ...getSecurityHeaders(),
        },
      },
    );
  }
  const mimeEssence = typeUndeclared ? sniffedType : declaredType;
  // The bytes go to the transcription provider and are dropped: nothing stores
  // or serves them, so an AV round trip would only cost dictation latency.
  const scan = await scanUploadBytes(audioBytes, mimeEssence, {
    leadsObject: true,
    filename: uploadName,
    externalScan: false,
  });
  if (!scan.ok) {
    logger.warn(
      { findings: scan.findings },
      '[transcriptions] refused audio that failed content inspection',
    );
    return NextResponse.json(
      {
        error: {
          message: UPLOAD_REJECTED_MESSAGE,
          type: 'invalid_request_error',
        },
      },
      {
        status: 400,
        headers: {
          ...getCorsHeaders(request),
          ...getSecurityHeaders(),
        },
      },
    );
  }

  const slotModelId = getRoutingSlotModel('voice_transcription');
  const defaultModel =
    servedTranscriptionModel(await chosenMediaModel('transcription')) ??
    servedTranscriptionModel(slotModelId);
  if (!defaultModel) {
    throw new Error('The canonical voice_transcription slot is not a live OpenAI STT model');
  }
  if (!(await sideCallProviderAllowed(null, userId, defaultModel.provider))) {
    return NextResponse.json(
      {
        error: {
          message:
            "The transcription provider may train on what you send, and your privacy setting doesn't allow that.",
          type: 'invalid_request_error',
          code: 'model_may_train',
        },
      },
      { status: 403, headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
    );
  }

  const modelValue = formData.get('model');
  // The apps have no speech model menu and send the slot's own id, so from them it names nothing.
  const namesNothing = surface !== 'api' && modelValue === slotModelId;
  const selectedModel =
    (typeof modelValue === 'string' && !namesNothing
      ? servedTranscriptionModel(modelValue)
      : null) ?? defaultModel;
  const model = selectedModel.apiModelId ?? selectedModel.id;

  // Checked on the RESOLVED catalog model, not on `model` above, which is the
  // provider-facing id. The policy is written against catalog ids.
  const modelPolicyResponse = await buildManagedRouteGateResponse(
    userId,
    request,
    { provider: String(selectedModel.provider), modelId: selectedModel.id },
    { ...getCorsHeaders(request), ...getSecurityHeaders() },
  );
  if (modelPolicyResponse) return modelPolicyResponse;

  const forwardForm = new FormData();
  forwardForm.append(
    'file',
    typeUndeclared ? new File([audioBytes], uploadName ?? 'audio', { type: mimeEssence }) : file,
  );
  forwardForm.append('model', model);

  const language = formData.get('language');
  if (typeof language === 'string' && language.trim()) {
    // Sent under the one name the model takes; the two may not go together.
    if (selectedModel.transcriptionLanguageField === 'languages') {
      forwardForm.append('languages[]', language.trim());
    } else {
      forwardForm.append('language', language);
    }
  }

  const keywords = readTranscriptionKeywords(formData);
  if (keywords === null) {
    return NextResponse.json(
      {
        error: {
          message: `Send at most ${TRANSCRIPTION_MAX_KEYWORDS} keywords of ${TRANSCRIPTION_MAX_KEYWORD_CHARS} characters or fewer.`,
          type: 'invalid_request_error',
          param: 'keywords',
        },
      },
      { status: 400, headers: { ...getCorsHeaders(request), ...getSecurityHeaders() } },
    );
  }
  const keywordsPrompt = appendTranscriptionKeywords(forwardForm, selectedModel, keywords);
  const promptTokens = estimateTokens(keywordsPrompt, selectedModel.id);

  const estimatedSeconds = estimateAudioSeconds(file.size, mimeEssence, headBytes);
  const estimatedCostMicrousd = reserveTranscriptionCostMicrousd(
    selectedModel,
    estimatedSeconds,
    promptTokens,
  );

  const scoped = await getUserScopedDb(request, { apiKeyScope: 'inference:write' });
  if (scoped.userId !== userId) {
    return managedUsageErrorResponse(
      request,
      new ManagedUsageRequestError('Managed usage tenant mismatch.', 403, 'tenant_mismatch'),
    );
  }

  let reservation: ManagedUsageRequestReservation | null = null;
  let freeAllowanceSessionId: string | null = null;
  let freeAllowanceAudioSeconds = 0;
  try {
    const idempotencyHeader = request.headers.get('Idempotency-Key');
    const idempotencyKey =
      idempotencyHeader === null
        ? `agi.transcription.${randomUUID()}`
        : parseManagedUsageIdempotencyKey(idempotencyHeader);
    const entitlement = await resolveEntitlementBundle(scoped.db, userId);
    const subscriptionAccess = await evaluateManagedComputeSubscriptionAccess(
      scoped.db,
      userId,
      entitlement.subscription,
    );
    if (!subscriptionAccess.allowed) {
      const gateResponse = buildManagedComputeAccessGateResponse(subscriptionAccess, {
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
      });
      if (gateResponse) return gateResponse;
    }
    if (surface === 'api') {
      const planRefusal = managedCloudSurfaceRefusal(entitlement.plan, surface, {
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
      });
      if (planRefusal) return planRefusal;
    }
    const freeAllowanceSeconds = freeVoiceAllowanceSeconds(entitlement.plan);
    if (freeAllowanceSeconds === null) {
      await assertTierUnitAllowance({
        db: scoped.db,
        userId,
        planTier: entitlement.plan,
        unit: 'voice_minutes',
        requestedUnits: estimatedSeconds / 60,
      });
      const requestHash = fingerprintManagedUsageRequest({
        model: selectedModel.id,
        language: typeof language === 'string' ? language : null,
        ...(keywords.length > 0 ? { keywords } : {}),
        byteSize: file.size,
        mimeType: mimeEssence,
      });
      reservation = await reserveManagedUsageRequest({
        db: scoped.db,
        userId,
        idempotencyKey:
          apiKeyId && idempotencyHeader !== null
            ? await managedUsageAttemptKey(userId, idempotencyKey, requestHash)
            : idempotencyKey,
        requestHash,
        provider: selectedModel.provider,
        model: selectedModel.id,
        estimatedCostMicrousd,
        planTier: entitlement.plan,
        isFlagship: isFlagshipModel(selectedModel.id),
        reservedUsage: {
          operation: TRANSCRIPTION_OPERATION,
          estimatedAudioSeconds: estimatedSeconds,
        },
        ...(apiKeyId ? { apiKeyId } : {}),
      });
    } else {
      const allowancePlan = entitlement.plan;
      freeAllowanceAudioSeconds = freeDictationAudioSeconds(audioBytes, mimeEssence, headBytes);
      await settleAbandonedVoiceSessions({
        db: scoped.db,
        userId,
        backendModelFor: async () => getVoiceLiveBackendModel(allowancePlan),
      }).catch((error: unknown) => {
        logger.warn(
          { event: 'voice_session_expiry_failed', error, userId },
          'Expired voice sessions could not be settled before the allowance was read',
        );
      });
      await assertFreeVoiceAdmitted(scoped.db, {
        userId,
        provider: String(selectedModel.provider),
      });
      const grant = await grantFreeVoiceSeconds({
        db: scoped.db,
        userId,
        sessionId: idempotencyKey,
        use: 'dictation',
        grantKey: FREE_ALLOWANCE_GRANT_KEY,
        seconds: freeAllowanceAudioSeconds,
        limitSeconds: freeAllowanceSeconds,
      });
      if (!grant.granted) {
        throw grant.reason === 'session_settled'
          ? new ManagedUsageRequestError(
              'This recording was already transcribed. Record again to transcribe a new one.',
              409,
              'idempotency_replay',
            )
          : freeVoiceAllowanceUsedError(grant.resetsAt);
      }
      if (!grant.fresh) {
        throw new ManagedUsageRequestError(
          'This recording is already being transcribed.',
          409,
          'idempotency_in_progress',
        );
      }
      freeAllowanceSessionId = idempotencyKey;
    }
  } catch (error) {
    if (error instanceof ManagedUsageRequestError) {
      if (apiKeyId && error.code === PROJECT_SPEND_HELD_CODE) {
        const spendRefusal = await developerProjectSpendRefusal(
          { userId, apiKeyId },
          { ...getCorsHeaders(request), ...getSecurityHeaders() },
        );
        if (spendRefusal) return spendRefusal;
      }
      const refusal = await usageRefusalForAccount(error, { db: scoped.db, userId, surface });
      return managedUsageErrorResponse(request, refusal.error, refusal.recovery);
    }
    logger.error(
      { event: 'transcription_reservation_failed', error, userId, model: selectedModel.id },
      'Transcription reservation failed before any provider spend',
    );
    return managedUsageErrorResponse(
      request,
      new ManagedUsageRequestError(
        'Managed usage billing is temporarily unavailable.',
        503,
        'billing_unavailable',
      ),
    );
  }

  async function releaseReservation(reason: string): Promise<void> {
    try {
      if (reservation === null) {
        if (freeAllowanceSessionId !== null) {
          await settleFreeVoiceSeconds({
            db: scoped.db,
            userId,
            sessionId: freeAllowanceSessionId,
            usedSeconds: 0,
          });
        }
        return;
      }
      await finalizeManagedUsageRequest({
        ...reservation,
        outcome: 'failed',
        actualCostMicrousd: 0,
        usage: {
          operation: TRANSCRIPTION_OPERATION,
          provider: selectedModel.provider,
          model: selectedModel.id,
          reason,
        },
      });
    } catch (settlementError) {
      logger.error(
        {
          event: 'transcription_refund_settlement_unrecorded',
          error: settlementError,
          userId,
          idempotencyKey: reservation?.idempotencyKey ?? freeAllowanceSessionId,
        },
        'Transcription failure settlement could not be persisted',
      );
    }
  }

  let response: Response;
  let responseText: string;
  try {
    if (reservation !== null) await markManagedUsageProviderStarted(reservation);
    response = await fetch(providerApiUrl('openai', 'audio/transcriptions'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${requireEnv('OPENAI_API_KEY')}`,
      },
      body: forwardForm,
      signal: AbortSignal.timeout(60_000),
    });
    responseText = await response.text();
  } catch (error) {
    await releaseReservation('provider_unreachable');
    throw error;
  }

  if (!response.ok) {
    // Never the body: it can quote the audio's words or the keywords sent with it.
    logger.warn(
      {
        status: response.status,
        bodyBytes: responseText.length,
        providerErrorCode: providerErrorCode(responseText),
      },
      'Transcription proxy failed',
    );
    await releaseReservation('provider_failed');
    return NextResponse.json(
      {
        error: {
          message: describeTranscriptionFailure(response.status),
          type: 'api_error',
        },
      },
      {
        status: response.status,
        headers: {
          ...getCorsHeaders(request),
          ...getSecurityHeaders(),
        },
      },
    );
  }

  let json: unknown;
  let parsedJson = true;
  try {
    json = JSON.parse(responseText);
  } catch {
    parsedJson = false;
  }

  const settled = settleTranscription(selectedModel, parsedJson ? json : undefined, {
    estimatedSeconds,
    promptTokens,
    measuredSeconds:
      selectedModel.audioPerMinuteCost === undefined ? null : measureAudioSeconds(audioBytes),
  });
  const actualCostMicrousd = settled.costMicrousd;
  const transcriptionUsage = {
    operation: TRANSCRIPTION_OPERATION,
    provider: selectedModel.provider,
    model: selectedModel.id,
    estimatedAudioSeconds: estimatedSeconds,
    ...settled.usage,
    usageSource: settled.source,
  };
  if (reservation !== null) {
    await finalizeManagedUsageRequest({
      ...reservation,
      outcome: 'completed',
      actualCostMicrousd,
      usage: transcriptionUsage,
    });
  } else if (freeAllowanceSessionId !== null) {
    await settleFreeDictationSeconds({
      db: scoped.db,
      userId,
      sessionId: freeAllowanceSessionId,
      usedSeconds: freeDictationBilledSeconds(
        parsedJson ? json : undefined,
        settled,
        freeAllowanceAudioSeconds,
      ),
    });
    await recordSettledProviderCost({
      db: scoped.db,
      userId,
      provider: String(selectedModel.provider),
      model: selectedModel.id,
      actualCostCents: ledgerCentsFromMicrousd(actualCostMicrousd),
      providerEstimatedCostMicrousd: actualCostMicrousd,
      customerCanonicalMicrousd: 0,
      sourceRef: `free_voice_allowance:${userId}:${freeAllowanceSessionId}`,
      taskOutcome: 'delivered',
      taskRef: freeAllowanceSessionId,
      usage: { ...transcriptionUsage, funding: 'free_voice_allowance' },
    });
  }

  logger.info(
    {
      userId,
      provider: selectedModel.provider,
      model: selectedModel.id,
      estimatedCostMicrousd,
      actualCostMicrousd,
      usageSource: settled.source,
      fundedByFreeAllowance: reservation === null,
    },
    'Transcription settled',
  );

  if (reservation !== null) {
    const delivered = reservation;
    try {
      await markManagedUsageClientDelivered(delivered);
    } catch (error) {
      logger.warn(
        { error, userId, idempotencyKey: delivered.idempotencyKey },
        'Transcription delivery marker could not be persisted',
      );
    }
  }

  if (!parsedJson) {
    return new NextResponse(responseText, {
      status: 200,
      headers: {
        'Content-Type': response.headers.get('content-type') ?? 'text/plain',
        ...getCorsHeaders(request),
        ...getSecurityHeaders(),
      },
    });
  }

  return NextResponse.json(json, {
    headers: {
      ...getCorsHeaders(request),
      ...getSecurityHeaders(),
    },
  });
}

export function transcriptionsHandler(admit?: TranscriptionAdmission) {
  return withAdmittedRateLimitHeaders(
    withErrorHandler((request: NextRequest) => handleTranscriptions(request, admit)),
  );
}

export const POST = transcriptionsHandler();

export function OPTIONS(request: NextRequest) {
  return (
    handleCorsPreflightRequest(request) ??
    new NextResponse(null, { status: 204, headers: getSecurityHeaders() })
  );
}
