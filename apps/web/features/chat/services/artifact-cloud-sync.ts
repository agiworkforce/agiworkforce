import {
  CHAT_SYNC_ARTIFACTS_SCOPE,
  ChatSyncPullResponseSchema,
  ChatSyncPushResponseSchema,
  SYNC_PROTOCOL_VERSION,
  type ArtifactSyncPushItem,
  type ArtifactWireDelta,
  type ChatSyncPushResponse,
  chatSyncPullPath,
} from '@agiworkforce/cloud-contracts';
import { selectNextCursor } from '@agiworkforce/sync';

const MAX_PULL_PAGES = 100;
/** A request that is never answered would hold the one sync slot until the page is reloaded. */
const REQUEST_TIMEOUT_MS = 60_000;
const CURSOR_REJECTED_STATUS = 400;
const CURSOR_REJECTED_ERROR_CODE = 'VALIDATION_ERROR';

/**
 * Thrown when GET /api/chat/sync rejects the `since` cursor as malformed
 * (400 VALIDATION_ERROR from apps/web/app/api/chat/sync/route.ts). Callers
 * persisting the cursor across mounts should treat this as a signal to
 * discard the stored value and resync from the beginning.
 */
export class ArtifactSyncCursorRejectedError extends Error {
  constructor() {
    super('artifact sync cursor was rejected by the server');
    this.name = 'ArtifactSyncCursorRejectedError';
  }
}

async function isCursorRejection(response: Response): Promise<boolean> {
  if (response.status !== CURSOR_REJECTED_STATUS) return false;
  try {
    const body = (await response.clone().json()) as { error?: { code?: string } };
    return body?.error?.code === CURSOR_REJECTED_ERROR_CODE;
  } catch {
    return false;
  }
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

async function inTime<T>(work: Promise<T>, onExpiry?: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('artifact sync got no answer in time'));
      onExpiry?.();
    }, REQUEST_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** One request, its answer read whole. The clock runs out on both, whether or not `fetch` lets go. */
async function requestJson(
  fetchImpl: Fetch,
  input: string,
  init: RequestInit,
  signal: AbortSignal | undefined,
  refusal: (response: Response) => Promise<Error>,
): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const answer = async (): Promise<unknown> => {
    const response = await fetchImpl(input, { ...init, signal: controller.signal });
    if (!response.ok) throw await refusal(response);
    return response.json();
  };
  try {
    return await inTime(answer(), () => controller.abort());
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}

export interface PullArtifactCloudChangesOptions {
  cursor: string;
  getToken: () => Promise<string | null>;
  applyDeltas: (deltas: ReadonlyArray<ArtifactWireDelta>) => void;
  fetchImpl?: Fetch;
  signal?: AbortSignal;
}

export async function pullArtifactCloudChanges({
  cursor,
  getToken,
  applyDeltas,
  fetchImpl = fetch,
  signal,
}: PullArtifactCloudChangesOptions): Promise<string> {
  const token = await inTime(getToken());
  if (!token) {
    throw new Error('artifact sync authentication is unavailable');
  }

  let nextCursor = cursor;
  for (let pageNumber = 0; pageNumber < MAX_PULL_PAGES; pageNumber += 1) {
    const body = await requestJson(
      fetchImpl,
      chatSyncPullPath(nextCursor, CHAT_SYNC_ARTIFACTS_SCOPE),
      { headers: { Authorization: `Bearer ${token}` } },
      signal,
      async (response) =>
        (await isCursorRejection(response))
          ? new ArtifactSyncCursorRejectedError()
          : new Error(`artifact sync pull failed with status ${response.status}`),
    );

    const parsed = ChatSyncPullResponseSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error('invalid artifact sync response');
    }

    signal?.throwIfAborted();
    if (parsed.data.artifacts.length > 0) {
      applyDeltas(parsed.data.artifacts);
    }

    const previousCursor = nextCursor;
    nextCursor = selectNextCursor(previousCursor, parsed.data.cursor);
    if (!parsed.data.hasMore) {
      return nextCursor;
    }
    if (nextCursor === previousCursor) {
      throw new Error('artifact sync cursor did not advance on a saturated page');
    }
  }

  throw new Error(`artifact sync exceeded ${MAX_PULL_PAGES} pages`);
}

export interface PushArtifactCloudChangesOptions {
  artifacts: ReadonlyArray<ArtifactSyncPushItem>;
  getToken: () => Promise<string | null>;
  fetchImpl?: Fetch;
  signal?: AbortSignal;
}

export async function pushArtifactCloudChanges({
  artifacts,
  getToken,
  fetchImpl = fetch,
  signal,
}: PushArtifactCloudChangesOptions): Promise<ChatSyncPushResponse | null> {
  if (artifacts.length === 0) return null;

  const token = await inTime(getToken());
  if (!token) {
    throw new Error('artifact sync authentication is unavailable');
  }

  const body = await requestJson(
    fetchImpl,
    '/api/chat/sync',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ protocolVersion: SYNC_PROTOCOL_VERSION, artifacts }),
    },
    signal,
    async (response) => new Error(`artifact sync push failed with status ${response.status}`),
  );

  const parsed = ChatSyncPushResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new Error('invalid artifact sync push response');
  }
  return parsed.data;
}
