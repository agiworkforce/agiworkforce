import { Alert } from 'react-native';
import { API_URL, TIMEOUTS } from '@/lib/constants';
import { openWebContentPage } from '@/src/platform/webContentPage';
import { combineAbortSignals } from '@/lib/abortSignal';
import { clearAuthSession, getAuthHeaders, getAuthToken, refreshAuthSession } from './authSession';
import { STEP_UP_PATH, guardedFetch } from '@/lib/egressGuard';
import {
  invalidateCloudAccount,
  assertCloudAccountEpochCurrent,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';
import { clearLocalCloudAccountState } from '@/src/features/auth/services/cloudAccountTeardown';
import { clearAnswerDrafts } from '@/src/features/chat/components/answerDraftStore';
import {
  createUploadTask,
  getInfoAsync,
  FileSystemUploadType,
  type UploadTask,
} from 'expo-file-system/legacy';
import {
  ADULT_ELIGIBILITY_PATH,
  TERMS_ACCEPTANCE_PATH,
  MANAGED_CLOUD_ACCOUNT_DELETION_CANCEL_SCHEDULE_PATH,
  MANAGED_CLOUD_ACCOUNT_DELETION_PATH,
  MANAGED_CLOUD_CHAT_ATTACHMENT_COMPLETE_PATH,
  MANAGED_CLOUD_CHAT_ATTACHMENT_PRESIGN_PATH,
  MANAGED_CLOUD_DATA_EXPORT_PATH,
  ManagedCloudChatAttachmentCompleteResponseSchema,
  ManagedCloudChatAttachmentPresignResponseSchema,
  ManagedCloudResumableUploadError,
  chatAttachmentSizeRefusal,
  resolveChatAttachmentMimeType,
  managedUploadRequestOptions,
  shouldUploadInParts,
  type ManagedCloudChatAttachment,
} from '@agiworkforce/cloud-contracts';
import { readPasskeyRequired } from '@agiworkforce/cloud-contracts/account-security';
import { BILLING_PLAN_CAPABILITY_TIERS, isBillingPlanTier } from '@agiworkforce/types';
import { announcePasskeyRequired } from '@/src/features/auth/services/accountSecurityEvents';

import {
  ApiHttpError,
  ApiPaywallError,
  CloudCredentialUnavailableError,
  httpErrorFrom,
  parseJsonBody,
  rateLimitErrorFrom,
} from './apiErrors';
import { platformRequestHeaders } from '../src/platform/platformHeaders';
import { uploadChatAttachmentInParts } from '../src/features/chat/upload/partedChatUpload';
import { currentAttachmentLimits } from '../src/features/chat/upload/attachmentLimits';

export { ApiFreeCapacityError, ApiHttpError, ApiPaywallError } from './apiErrors';
export type { ApiPaywallRecoveryAction } from './apiErrors';

let _refreshing: Promise<boolean> | null = null;
let _refreshFailures = 0;
let _refreshBackoffUntil = 0;
let _accountGeneration = 0;
const _activeAccountUploads = new Set<UploadTask>();
const MAX_REFRESH_FAILURES = 3;
const SIGNED_IN_ACCOUNT_CONTROL_PATHS: ReadonlySet<string> = new Set([
  TERMS_ACCEPTANCE_PATH,
  ADULT_ELIGIBILITY_PATH,
  MANAGED_CLOUD_ACCOUNT_DELETION_PATH,
  MANAGED_CLOUD_ACCOUNT_DELETION_CANCEL_SCHEDULE_PATH,
  STEP_UP_PATH,
  MANAGED_CLOUD_DATA_EXPORT_PATH,
]);
const REFRESH_TIMEOUT_MS = 10_000;
const AUTH_HEADERS_TIMEOUT_MS = 10_000;
const PASSKEY_REQUIRED_CODE = 'PASSKEY_REQUIRED';
const PASSKEY_REQUIRED_MESSAGE =
  "Verify it's you with one of your passkeys or security keys to keep using this account.";

class StaleApiAccountOperationError extends Error {
  constructor() {
    super('Cloud account changed while this API request was in flight');
    this.name = 'StaleApiAccountOperationError';
  }
}

// A session token that cannot be read in time (Clerk waiting on a network that
// is gone) fails the request like a missing credential, so a Cloud action ends
// with an answer instead of waiting for the network to come back.
function authHeadersInTime(): Promise<Record<string, string>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new CloudCredentialUnavailableError()),
      AUTH_HEADERS_TIMEOUT_MS,
    );
    getAuthHeaders().then(
      (headers) => {
        clearTimeout(timer);
        resolve(headers);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function assertApiAccountGeneration(generation: number): void {
  if (generation !== _accountGeneration) {
    throw new StaleApiAccountOperationError();
  }
}

export function resetApiAccountState(): void {
  _accountGeneration += 1;
  for (const upload of _activeAccountUploads) {
    void upload.cancelAsync().catch((error) => {
      if (__DEV__) console.warn('[api] Failed to cancel stale account upload:', error);
    });
  }
  _activeAccountUploads.clear();
  _refreshing = null;
  _refreshFailures = 0;
  _refreshBackoffUntil = 0;
  clearAnswerDrafts();
}

async function tryRefreshToken(): Promise<boolean> {
  if (_refreshing) return _refreshing;

  if (_refreshFailures >= MAX_REFRESH_FAILURES && Date.now() < _refreshBackoffUntil) {
    return false;
  }

  const generation = _accountGeneration;
  const operation = (async () => {
    let refreshTimeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const refreshPromise = refreshAuthSession();
      const timeoutPromise = new Promise<never>((_, reject) => {
        refreshTimeoutId = setTimeout(
          () => reject(new Error('Token refresh timed out')),
          REFRESH_TIMEOUT_MS,
        );
      });
      const refreshed = await Promise.race([refreshPromise, timeoutPromise]);
      if (generation !== _accountGeneration) return false;
      if (refreshed) {
        _refreshFailures = 0;
        _refreshBackoffUntil = 0;
        return true;
      }
      _refreshFailures++;
      _refreshBackoffUntil = Date.now() + Math.min(2 ** _refreshFailures * 1000, 60_000);
      return false;
    } catch {
      if (generation !== _accountGeneration) return false;
      _refreshFailures++;
      _refreshBackoffUntil = Date.now() + Math.min(2 ** _refreshFailures * 1000, 60_000);
      return false;
    } finally {
      if (refreshTimeoutId !== undefined) clearTimeout(refreshTimeoutId);
      if (generation === _accountGeneration) {
        _refreshing = null;
      }
    }
  })();

  _refreshing = operation;
  return operation;
}

async function refusedForPasskey(response: Response): Promise<boolean> {
  try {
    return readPasskeyRequired(await response.clone().json());
  } catch {
    return false;
  }
}

interface AccountUnavailableRefusal {
  message: string;
  recoveryPath: string | null;
}

async function readAccountUnavailable(
  response: Response,
): Promise<AccountUnavailableRefusal | null> {
  return accountUnavailableFrom(
    await response
      .clone()
      .json()
      .catch(() => null),
  );
}

function accountUnavailableFrom(parsed: unknown): AccountUnavailableRefusal | null {
  const body = parsed as {
    error?: { code?: unknown; message?: unknown; details?: unknown };
  } | null;
  const error = body?.error;
  const code = typeof error?.code === 'string' ? error.code.toUpperCase() : null;
  if (code !== 'ACCOUNT_UNAVAILABLE' || typeof error?.message !== 'string') return null;
  const recoveryPath = (error.details as { recoveryPath?: unknown } | undefined)?.recoveryPath;
  return {
    message: error.message,
    recoveryPath:
      typeof recoveryPath === 'string' && recoveryPath.startsWith('/') ? recoveryPath : null,
  };
}

function handleAccountUnavailable(refusal: AccountUnavailableRefusal): void {
  invalidateCloudAccount();
  clearLocalCloudAccountState();
  clearAuthSession().catch((err) => {
    console.warn('[API] Sign-out cleanup failed (non-blocking):', err);
  });
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { forgetRememberedAccount } =
    require('@/src/features/auth/services/rememberedAccount') as typeof import('@/src/features/auth/services/rememberedAccount');
  /* eslint-enable @typescript-eslint/no-require-imports */
  void forgetRememberedAccount();
  const { recoveryPath } = refusal;
  Alert.alert('Account unavailable', refusal.message, [
    { text: 'Close', style: 'cancel' },
    ...(recoveryPath
      ? [
          {
            text: 'Open on the web',
            style: 'default' as const,
            onPress: () => {
              void openWebContentPage(recoveryPath);
            },
          },
        ]
      : []),
  ]);
}

export function streamAuthRefusal(status: number, text: string): Error | null {
  if (status !== 403) return null;
  const body = parseJsonBody(text);
  if (readPasskeyRequired(body)) {
    announcePasskeyRequired();
    return new ApiHttpError(PASSKEY_REQUIRED_MESSAGE, 403, PASSKEY_REQUIRED_CODE);
  }
  const refusal = accountUnavailableFrom(body);
  if (refusal) {
    handleAccountUnavailable(refusal);
    return new Error(`HTTP 403: ${refusal.message}`);
  }
  return null;
}

export async function recoverStreamSession(account: CloudAccountEpoch): Promise<boolean> {
  assertCloudAccountEpochCurrent(account);
  const accountGeneration = _accountGeneration;
  const refreshed = await tryRefreshToken();
  assertCloudAccountEpochCurrent(account);
  assertApiAccountGeneration(accountGeneration);
  return refreshed;
}

interface RequestOptions {
  accountEpoch?: CloudAccountEpoch | null;
  timeout?: number;
  signal?: AbortSignal;
  /**
   * Override the base URL for this request. Use {@link GATEWAY_URL} for routes
   * that exist only on the Express api-gateway (STB-8); omit for the Next.js
   * app, which is the default.
   */
  baseUrl?: string;
  headers?: Record<string, string>;
  /**
   * Only controls 401 recovery. Caller-owned credentials return the refusal to
   * the caller without refreshing or retiring the ambient session. Other auth
   * refusals and all transport/account guards retain their normal behavior.
   */
  auth401Recovery?: 'ambient' | 'caller-owned';
  /** A content report the user chose to send; lets that one POST through in Local mode. */
  consentedReport?: boolean;
  /** Set only by the withdrawal helpers that stop standing Cloud work. */
  withdrawalControl?: boolean;
  _skipAuthRetry?: boolean;
}

function planUpgradeFeatureForPath(
  path: string,
): 'image_generation' | 'video_generation' | 'paid_capability' {
  const pathname = path.split(/[?#]/, 1)[0] ?? path;
  if (pathname === '/api/media/video' || pathname.startsWith('/api/media/video/')) {
    return 'video_generation';
  }
  if (pathname === '/api/media/image' || pathname.startsWith('/api/media/image/')) {
    return 'image_generation';
  }
  return 'paid_capability';
}

function minimumTierForPlanUpgradeFeature(
  feature: ReturnType<typeof planUpgradeFeatureForPath>,
): string {
  if (feature === 'image_generation' || feature === 'video_generation') {
    return BILLING_PLAN_CAPABILITY_TIERS[feature][0] ?? 'basic';
  }
  return 'basic';
}

interface SentRequest {
  response: Response;
  release: () => void;
}

async function sendRequest(
  path: string,
  init: RequestInit,
  options: RequestOptions,
  accountGeneration: number,
): Promise<SentRequest> {
  assertApiAccountGeneration(accountGeneration);
  if (options.accountEpoch !== undefined) assertCloudAccountEpochCurrent(options.accountEpoch);
  const authHeaders = await authHeadersInTime();
  const headers = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...platformRequestHeaders(),
    ...authHeaders,
  };
  assertApiAccountGeneration(accountGeneration);
  if (options.accountEpoch !== undefined) assertCloudAccountEpochCurrent(options.accountEpoch);
  if (
    path === TERMS_ACCEPTANCE_PATH &&
    options.baseUrl === undefined &&
    !authHeaders.Authorization
  ) {
    throw new CloudCredentialUnavailableError();
  }
  const requestHeaders: Record<string, string> = {
    ...headers,
    ...(options.headers ?? {}),
    ...(init.headers as Record<string, string>),
  };
  const controller = new AbortController();
  const timeout = options.timeout ?? TIMEOUTS.DEFAULT;

  const timeoutId = setTimeout(() => controller.abort(), timeout);
  const release = () => clearTimeout(timeoutId);

  const callerSignals = [options.signal, init.signal].filter((signal): signal is AbortSignal =>
    Boolean(signal),
  );

  try {
    const response = await guardedFetch(
      `${options.baseUrl ?? API_URL}${path}`,
      {
        ...init,
        headers: requestHeaders,
        signal:
          callerSignals.length > 0
            ? combineAbortSignals([...callerSignals, controller.signal])
            : controller.signal,
      },
      {
        authControl: SIGNED_IN_ACCOUNT_CONTROL_PATHS.has(path) && options.baseUrl === undefined,
        consentedReport: options.consentedReport === true && options.baseUrl === undefined,
        withdrawalControl: options.withdrawalControl === true && options.baseUrl === undefined,
      },
    );
    assertApiAccountGeneration(accountGeneration);
    if (options.accountEpoch !== undefined) assertCloudAccountEpochCurrent(options.accountEpoch);

    if (response.status === 401) {
      if (options.auth401Recovery === 'caller-owned') return { response, release };
      if (!options._skipAuthRetry) {
        const refreshed = await tryRefreshToken();
        assertApiAccountGeneration(accountGeneration);
        if (options.accountEpoch !== undefined)
          assertCloudAccountEpochCurrent(options.accountEpoch);
        if (refreshed) {
          release();
          return sendRequest(path, init, { ...options, _skipAuthRetry: true }, accountGeneration);
        }
      }
      release();
      throw new CloudCredentialUnavailableError();
    }

    if (response.status === 403) {
      const passkeyRequired = await refusedForPasskey(response);
      assertApiAccountGeneration(accountGeneration);
      if (options.accountEpoch !== undefined) assertCloudAccountEpochCurrent(options.accountEpoch);
      if (passkeyRequired) {
        release();
        announcePasskeyRequired();
        throw new ApiHttpError(PASSKEY_REQUIRED_MESSAGE, 403, PASSKEY_REQUIRED_CODE);
      }

      const refusal = await readAccountUnavailable(response);
      assertApiAccountGeneration(accountGeneration);
      if (options.accountEpoch !== undefined) assertCloudAccountEpochCurrent(options.accountEpoch);
      if (refusal) {
        release();
        handleAccountUnavailable(refusal);
        throw new Error(`HTTP 403: ${refusal.message}`);
      }
    }

    return { response, release };
  } catch (error) {
    release();
    throw error;
  }
}

const BODYLESS_STATUSES = new Set([204, 205, 304]);

export async function apiFetch(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {},
): Promise<Response> {
  const accountGeneration = _accountGeneration;
  const { response, release } = await sendRequest(path, init, options, accountGeneration);
  try {
    const body = BODYLESS_STATUSES.has(response.status) ? '' : await response.text();
    assertApiAccountGeneration(accountGeneration);
    if (options.accountEpoch !== undefined) assertCloudAccountEpochCurrent(options.accountEpoch);
    return new Response(body.length > 0 ? body : null, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } finally {
    release();
  }
}

export interface ApiBinaryResponse {
  ok: boolean;
  status: number;
  contentType: string | null;
  bytes: ArrayBuffer;
}

export async function apiFetchBinary(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {},
): Promise<ApiBinaryResponse> {
  const accountGeneration = _accountGeneration;
  const { response, release } = await sendRequest(path, init, options, accountGeneration);
  try {
    const bytes = BODYLESS_STATUSES.has(response.status)
      ? new ArrayBuffer(0)
      : await response.arrayBuffer();
    assertApiAccountGeneration(accountGeneration);
    if (options.accountEpoch !== undefined) assertCloudAccountEpochCurrent(options.accountEpoch);
    return {
      ok: response.ok,
      status: response.status,
      contentType: response.headers.get('content-type'),
      bytes,
    };
  } finally {
    release();
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {},
): Promise<T> {
  const accountGeneration = _accountGeneration;
  const { response, release } = await sendRequest(path, init, options, accountGeneration);

  try {
    if (response.status === 429) {
      const bodyText = await response.text();
      assertApiAccountGeneration(accountGeneration);
      if (options.accountEpoch !== undefined) assertCloudAccountEpochCurrent(options.accountEpoch);
      const parsed = parseJsonBody(bodyText);

      const rateLimitError = rateLimitErrorFrom(parsed);
      if (rateLimitError) throw rateLimitError;

      throw httpErrorFrom(429, bodyText);
    }

    if (!response.ok) {
      const body = await response.text();
      assertApiAccountGeneration(accountGeneration);
      if (options.accountEpoch !== undefined) assertCloudAccountEpochCurrent(options.accountEpoch);

      if (response.status === 403) {
        try {
          const parsed = JSON.parse(body) as {
            error?: {
              code?: unknown;
              message?: unknown;
              required_plans?: unknown;
            };
          };
          const code = typeof parsed.error?.code === 'string' ? parsed.error.code : null;
          if (
            code === 'plan_upgrade_required' ||
            code === 'subscription_required' ||
            code === 'subscription_inactive'
          ) {
            const feature = planUpgradeFeatureForPath(path);
            const requiredTier = Array.isArray(parsed.error?.required_plans)
              ? parsed.error.required_plans.find(
                  (candidate): candidate is string =>
                    typeof candidate === 'string' && isBillingPlanTier(candidate),
                )
              : undefined;
            throw new ApiPaywallError(
              feature,
              requiredTier ?? minimumTierForPlanUpgradeFeature(feature),
              typeof parsed.error?.message === 'string' ? parsed.error.message : '',
              code,
            );
          }
        } catch (parseErr) {
          if (parseErr instanceof ApiPaywallError) throw parseErr;
        }
      }

      if (__DEV__) {
        const safeBody = body.length > 500 ? body.slice(0, 500) + '...(truncated)' : body;
        console.warn(`[api] ${init.method ?? 'GET'} ${path} -> HTTP ${response.status}:`, safeBody);
      }
      throw httpErrorFrom(response.status, body);
    }

    const result = (await response.json()) as T;
    assertApiAccountGeneration(accountGeneration);
    if (options.accountEpoch !== undefined) assertCloudAccountEpochCurrent(options.accountEpoch);
    return result;
  } finally {
    release();
  }
}

function parsedUploadErrorBody(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

async function uploadErrorMessage(
  response: Response,
  fileName: string,
): Promise<{ message: string; body: Record<string, unknown> | null }> {
  const text = await response.text().catch(() => '');
  const body = parsedUploadErrorBody(text);
  if (body) {
    const candidate = body['error'] ?? body['message'];
    if (typeof candidate === 'string' && candidate.trim()) return { message: candidate, body };
    const nested = (body['error'] as { message?: unknown } | undefined)?.message;
    if (typeof nested === 'string' && nested.trim()) return { message: nested, body };
  }
  if (__DEV__ && text) {
    console.warn(`[api] upload step -> HTTP ${response.status}:`, text.slice(0, 500));
  }
  return {
    message:
      response.status >= 500
        ? `Uploading "${fileName}" failed because the server hit a problem. Please try again.`
        : `Uploading "${fileName}" failed (HTTP ${response.status}). Please try again.`,
    body,
  };
}

async function uploadRefusal(response: Response, fileName: string): Promise<ApiHttpError> {
  const { message, body } = await uploadErrorMessage(response, fileName);
  return new ApiHttpError(message, response.status, null, body ? { body } : {});
}

export interface UploadFileInput {
  name: string;
  type: string;
  uri: string;
  base64?: string;
}

export interface UploadProgressOptions extends RequestOptions {
  onProgress?: (sentBytes: number, totalBytes: number) => void;
  conversationId?: string;
  temporary?: boolean;
}

export interface UploadFileResult {
  id: string;
  url: string;
  mimeType: string;
  name: string;
  byteCount: number;
  type: 'image' | 'file';
}

function uploadFileResult(attachment: ManagedCloudChatAttachment): UploadFileResult {
  return {
    id: attachment.id,
    url: attachment.url,
    mimeType: attachment.mimeType,
    name: attachment.name,
    byteCount: attachment.byteCount,
    type: attachment.type,
  };
}

async function uploadInParts(
  file: UploadFileInput,
  mimeType: string,
  byteCount: number,
  signal: AbortSignal,
  options: UploadProgressOptions | undefined,
): Promise<ManagedCloudChatAttachment | null> {
  const accountGeneration = _accountGeneration;
  const assertCurrent = () => assertApiAccountGeneration(accountGeneration);
  try {
    return await uploadChatAttachmentInParts({
      uri: file.uri,
      fileName: file.name,
      mimeType,
      byteCount,
      baseUrl: API_URL,
      fetchImpl: (input, init) => guardedFetch(input, init),
      getHeaders: async () => {
        assertCurrent();
        const current = await authHeadersInTime();
        assertCurrent();
        return {
          ...platformRequestHeaders(),
          ...current,
          'X-Requested-With': 'XMLHttpRequest',
        };
      },
      assertCurrent,
      trackTask: (task) => {
        _activeAccountUploads.add(task);
        return () => {
          _activeAccountUploads.delete(task);
        };
      },
      signal,
      ...(options?.onProgress ? { onProgress: options.onProgress } : {}),
      ...(options?.conversationId ? { conversationId: options.conversationId } : {}),
      ...(options?.temporary ? { temporary: true } : {}),
    });
  } catch (error) {
    if (!(error instanceof ManagedCloudResumableUploadError)) throw error;
    if (error.status === 401) throw new CloudCredentialUnavailableError();
    throw new ApiHttpError(error.message, error.status);
  }
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>(path, { method: 'GET' }, options),

  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body) }, options),

  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body) }, options),

  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }, options),

  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { method: 'DELETE' }, options),

  uploadFile: async (
    file: UploadFileInput,
    options?: UploadProgressOptions,
  ): Promise<UploadFileResult> => {
    const accountGeneration = _accountGeneration;
    const mimeType = resolveChatAttachmentMimeType(file.name, file.type);
    if (!mimeType) {
      throw new Error(
        `"${file.name}" is not a supported attachment. Chat supports images, PDFs, and text/code files.`,
      );
    }

    const info = await getInfoAsync(file.uri);
    assertApiAccountGeneration(accountGeneration);
    if (!info.exists || info.isDirectory) {
      throw new Error(`"${file.name}" could not be read from this device.`);
    }
    const byteCount = info.size;
    if (byteCount <= 0) {
      throw new Error(`"${file.name}" is empty and cannot be attached.`);
    }
    const sizeRefusal = chatAttachmentSizeRefusal(
      file.name,
      mimeType,
      byteCount,
      currentAttachmentLimits(),
    );
    if (sizeRefusal) throw new ApiHttpError(sizeRefusal, 413);

    const token = await getAuthToken();
    assertApiAccountGeneration(accountGeneration);
    const controller = new AbortController();
    const timeout = options?.timeout ?? TIMEOUTS.UPLOAD;
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    const signal = options?.signal
      ? combineAbortSignals([options.signal, controller.signal])
      : controller.signal;
    const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

    try {
      if (shouldUploadInParts(byteCount)) {
        const attachment = await uploadInParts(file, mimeType, byteCount, signal, options);
        assertApiAccountGeneration(accountGeneration);
        if (attachment) return uploadFileResult(attachment);
      }

      const presignResponse = await guardedFetch(
        `${API_URL}${MANAGED_CLOUD_CHAT_ATTACHMENT_PRESIGN_PATH}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...platformRequestHeaders(),
            ...authHeaders,
          },
          body: JSON.stringify({
            kind: 'chat-attachment',
            fileName: file.name,
            mimeType,
            byteCount,
          }),
          signal,
        },
      );
      assertApiAccountGeneration(accountGeneration);

      if (presignResponse.status === 401) {
        if (!options?._skipAuthRetry) {
          const refreshed = await tryRefreshToken();
          assertApiAccountGeneration(accountGeneration);
          if (refreshed) {
            if (options?.signal?.aborted) {
              const abortError = new Error('Attachment upload aborted');
              abortError.name = 'AbortError';
              throw abortError;
            }
            return api.uploadFile(file, { ...options, _skipAuthRetry: true });
          }
        }
        throw new CloudCredentialUnavailableError();
      }
      if (!presignResponse.ok) {
        throw await uploadRefusal(presignResponse, file.name);
      }

      const presign = ManagedCloudChatAttachmentPresignResponseSchema.parse(
        await presignResponse.json(),
      );
      assertApiAccountGeneration(accountGeneration);
      const uploadUrl = new URL(presign.uploadUrl);

      const uploadOptions = await managedUploadRequestOptions(
        uploadUrl.toString(),
        presign.uploadHeaders,
        {
          baseUrl: API_URL,
          getHeaders: async () => {
            assertApiAccountGeneration(accountGeneration);
            const current = await authHeadersInTime();
            assertApiAccountGeneration(accountGeneration);
            return {
              ...platformRequestHeaders(),
              ...current,
              'X-Requested-With': 'XMLHttpRequest',
            };
          },
        },
      );
      assertApiAccountGeneration(accountGeneration);
      if (signal.aborted) {
        const error = new Error('The attachment upload was cancelled.');
        error.name = 'AbortError';
        throw error;
      }
      const onProgress = options?.onProgress;
      const uploadTask = createUploadTask(
        uploadUrl.toString(),
        file.uri,
        {
          httpMethod: 'PUT',
          uploadType: FileSystemUploadType.BINARY_CONTENT,
          headers: uploadOptions.headers,
        },
        onProgress
          ? (progress) =>
              onProgress(progress.totalBytesSent, progress.totalBytesExpectedToSend || byteCount)
          : undefined,
      );
      _activeAccountUploads.add(uploadTask);
      const cancelUpload = () => {
        void uploadTask.cancelAsync().catch((error) => {
          if (__DEV__) console.warn('[api] Failed to cancel attachment upload:', error);
        });
      };
      signal.addEventListener('abort', cancelUpload, { once: true });
      let putResult;
      try {
        putResult = await uploadTask.uploadAsync();
      } finally {
        signal.removeEventListener('abort', cancelUpload);
        _activeAccountUploads.delete(uploadTask);
      }
      assertApiAccountGeneration(accountGeneration);
      if (!putResult) {
        if (signal.aborted) {
          const abortError = new Error('Attachment upload aborted');
          abortError.name = 'AbortError';
          throw abortError;
        }
        throw new Error(`Upload of "${file.name}" was cancelled. Please try again.`);
      }
      if (putResult.status < 200 || putResult.status >= 300) {
        throw new Error(
          `Upload of "${file.name}" to storage failed (HTTP ${putResult.status}). Please try again.`,
        );
      }

      const completionBody = JSON.stringify({
        storageKey: presign.storageKey,
        fileName: file.name,
        mimeType,
        byteCount,
        ...(options?.conversationId ? { conversationId: options.conversationId } : {}),
        ...(options?.temporary ? { temporary: true } : {}),
      });
      const completeAttachment = (authToken: string) =>
        guardedFetch(`${API_URL}${MANAGED_CLOUD_CHAT_ATTACHMENT_COMPLETE_PATH}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...platformRequestHeaders(),
            Authorization: `Bearer ${authToken}`,
          },
          body: completionBody,
          signal,
        });
      const completionToken = await getAuthToken();
      assertApiAccountGeneration(accountGeneration);
      if (!completionToken) throw new CloudCredentialUnavailableError();
      let completeResponse = await completeAttachment(completionToken);
      assertApiAccountGeneration(accountGeneration);
      if (completeResponse.status === 401) {
        const refreshed = await tryRefreshToken();
        assertApiAccountGeneration(accountGeneration);
        const refreshedToken = refreshed ? await getAuthToken() : null;
        assertApiAccountGeneration(accountGeneration);
        if (!refreshedToken) throw new CloudCredentialUnavailableError();
        completeResponse = await completeAttachment(refreshedToken);
        assertApiAccountGeneration(accountGeneration);
        if (completeResponse.status === 401) throw new CloudCredentialUnavailableError();
      }
      if (!completeResponse.ok) {
        throw await uploadRefusal(completeResponse, file.name);
      }

      const { attachment } = ManagedCloudChatAttachmentCompleteResponseSchema.parse(
        await completeResponse.json(),
      );
      assertApiAccountGeneration(accountGeneration);
      return uploadFileResult(attachment);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Upload timed out. Please check your connection and try again.');
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  },
};
