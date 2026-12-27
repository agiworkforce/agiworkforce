import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequestAuthority } from '@/lib/identity/request-authority';
import {
  rememberLibraryAsset,
  releaseStagedChatAttachment,
  retryStagedChatAttachment,
  stageChatAttachment,
  stagedChatAttachmentStatus,
  uploadChatAttachments,
} from './chat-attachment-upload';

const csrfMocks = vi.hoisted(() => ({ getCsrfToken: vi.fn() }));

vi.mock('@/lib/client/csrf', () => ({ getCsrfToken: csrfMocks.getCsrfToken }));

const DISCARD_PATH = '/api/uploads/chat-attachment/staged';
const FROM_LIBRARY_PATH = '/api/uploads/chat-attachment/from-library';
const LIBRARY_ASSET_ID = '7c0f3f3e-0d5e-4a55-9a5c-2f1f3b1f6a10';
const ASSET_ID = '32b71cf4-c0d1-4cc7-b6c4-776ece82f137';

function authorityFor(userId: string) {
  return createRequestAuthority({
    userId,
    sessionId: `session-${userId}`,
    isCurrent: () => true,
    getToken: async () => `${userId}-token`,
  });
}

function pathOf(input: RequestInfo | URL): string {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return new URL(href, 'https://app.example.test').pathname;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

/** A storage that answers each presign with `presign`, and completes every upload. */
function storage(presign: () => Response, fromLibrary = () => jsonResponse({}, 404)) {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = pathOf(input);
    if (path === '/api/uploads/presign') return presign();
    if (path === '/signed') return new Response(null, { status: 200 });
    if (path === '/api/uploads/chat-attachment/complete') {
      return jsonResponse({
        attachment: {
          id: ASSET_ID,
          name: 'notes.txt',
          mimeType: 'text/plain',
          byteCount: 5,
          type: 'file',
          url: `/api/files/${ASSET_ID}`,
        },
      });
    }
    if (path === DISCARD_PATH && init?.method === 'DELETE') return jsonResponse({ removed: true });
    if (path === FROM_LIBRARY_PATH) return fromLibrary();
    throw new Error(`unexpected request ${path}`);
  });
}

const presigned = () =>
  jsonResponse({
    storageKey: 'chat-attachments/user/key.txt',
    uploadUrl: 'https://upload.example.test/signed',
    uploadMethod: 'PUT',
    uploadHeaders: { 'Content-Type': 'text/plain' },
  });

const storageUnset = () =>
  jsonResponse({ error: { message: 'Object storage is not configured' } }, 500);

/** The draft copies the uploads named, and those the discards named, in the order they left. */
function draftIdsOf(fetchMock: ReturnType<typeof storage>): {
  stored: unknown[];
  discarded: (string | null)[];
} {
  const calls = fetchMock.mock.calls;
  return {
    stored: calls.flatMap(([input, init]) =>
      pathOf(input) === '/api/uploads/chat-attachment/complete'
        ? [(JSON.parse(String(init?.body)) as { draftId?: string }).draftId]
        : [],
    ),
    discarded: calls.flatMap(([input]) =>
      pathOf(input) === DISCARD_PATH
        ? [new URL(String(input), 'https://app.example.test').searchParams.get('draftId')]
        : [],
    ),
  };
}

function requestsTo(fetchMock: ReturnType<typeof storage>, path: string): number {
  return fetchMock.mock.calls.filter(([input]) => pathOf(input) === path).length;
}

async function settled(file: File): Promise<void> {
  await vi.waitFor(() => {
    const phase = stagedChatAttachmentStatus(file)?.phase;
    expect(phase === 'complete' || phase === 'failed').toBe(true);
  });
}

describe('uploading a file when it is attached', () => {
  beforeEach(() => {
    csrfMocks.getCsrfToken.mockReset().mockResolvedValue('csrf-token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows a failed upload on the file before anything is sent', async () => {
    const fetchMock = storage(storageUnset);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });

    stageChatAttachment(file, { temporary: false }, authorityFor('owner-a'));

    await settled(file);
    expect(stagedChatAttachmentStatus(file)).toMatchObject({ phase: 'failed' });
  });

  it('uploads a failed file again only when retried', async () => {
    let answer = storageUnset;
    const fetchMock = storage(() => answer());
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    const authority = authorityFor('owner-a');
    stageChatAttachment(file, { temporary: false }, authority);
    await settled(file);

    stageChatAttachment(file, { temporary: false }, authority);
    expect(requestsTo(fetchMock, '/api/uploads/presign')).toBe(1);

    answer = presigned;
    retryStagedChatAttachment(file, { temporary: false }, authority);
    await settled(file);
    expect(stagedChatAttachmentStatus(file)).toEqual({ phase: 'complete' });
    expect(requestsTo(fetchMock, '/api/uploads/presign')).toBe(2);
  });

  it('sends the copy made on attach instead of uploading the file again', async () => {
    const fetchMock = storage(presigned);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    const authority = authorityFor('owner-a');
    stageChatAttachment(file, { temporary: false, conversationId: 'conv-1' }, authority);
    await settled(file);
    const onStatus = vi.fn();

    await expect(
      uploadChatAttachments(
        [file],
        { temporary: false, conversationId: 'conv-1', onStatus },
        authority,
      ),
    ).resolves.toEqual([expect.objectContaining({ assetId: ASSET_ID })]);

    expect(requestsTo(fetchMock, '/api/uploads/presign')).toBe(1);
    expect(onStatus).toHaveBeenCalledWith(expect.objectContaining({ index: 0, phase: 'complete' }));
    expect(stagedChatAttachmentStatus(file)).toBeNull();
  });

  it('deletes a copy stored for another chat and uploads under the one the message goes to', async () => {
    const fetchMock = storage(presigned);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    const authority = authorityFor('owner-a');
    stageChatAttachment(file, { temporary: false }, authority);
    await settled(file);

    await uploadChatAttachments([file], { temporary: true }, authority);

    expect(requestsTo(fetchMock, '/api/uploads/presign')).toBe(2);
    await vi.waitFor(() => expect(requestsTo(fetchMock, DISCARD_PATH)).toBe(1));
  });

  it('deletes what a removed file stored', async () => {
    const fetchMock = storage(presigned);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    stageChatAttachment(file, { temporary: false }, authorityFor('owner-a'));
    await settled(file);

    await releaseStagedChatAttachment(file);

    const deletion = fetchMock.mock.calls.find(([input]) => pathOf(input) === DISCARD_PATH);
    expect(String(deletion?.[0])).toContain(`assetId=${ASSET_ID}`);
    expect(stagedChatAttachmentStatus(file)).toBeNull();
  });
});

describe('taking a file off the message box before its upload has answered', () => {
  const COMPLETE_PATH = '/api/uploads/chat-attachment/complete';
  const answered = storage(presigned);

  /** The server stores the file and answers when told to, whether or not the page still listens. */
  function whileStoring() {
    let answer!: (response?: Error) => void;
    const answers = new Promise<Error | undefined>((resolve) => (answer = resolve));
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (pathOf(input) === COMPLETE_PATH) {
        const lost = await answers;
        if (lost) throw lost;
        init?.signal?.throwIfAborted();
      }
      return answered(input, init);
    });
    vi.stubGlobal('fetch', fetchMock);
    return { fetchMock, answer };
  }

  async function storing(fetchMock: ReturnType<typeof storage>): Promise<File> {
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    stageChatAttachment(file, { temporary: false }, authorityFor('owner-a'));
    await vi.waitFor(() => expect(requestsTo(fetchMock, COMPLETE_PATH)).toBe(1));
    return file;
  }

  const discardsOf = (fetchMock: ReturnType<typeof storage>) =>
    fetchMock.mock.calls.flatMap(([input]) =>
      pathOf(input) === DISCARD_PATH
        ? [
            Object.fromEntries(
              new URL(String(input), 'https://app.example.test').searchParams.entries(),
            ),
          ]
        : [],
    );

  beforeEach(() => {
    csrfMocks.getCsrfToken.mockReset().mockResolvedValue('csrf-token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('discards the copy the server goes on to store', async () => {
    const { fetchMock, answer } = whileStoring();
    const file = await storing(fetchMock);

    const released = releaseStagedChatAttachment(file);
    expect(stagedChatAttachmentStatus(file)).toBeNull();
    expect(discardsOf(fetchMock)).toEqual([]);
    answer();
    await released;

    const [draftId] = draftIdsOf(fetchMock).stored;
    expect(discardsOf(fetchMock)).toEqual([{ assetId: ASSET_ID, draftId }]);
  });

  it.each(['before', 'after'])(
    'discards by its draft a copy whose answer was lost %s the card was removed',
    async (when) => {
      const { fetchMock, answer } = whileStoring();
      const file = await storing(fetchMock);
      const lose = () => answer(new TypeError('Failed to fetch'));

      if (when === 'before') {
        lose();
        await settled(file);
        await releaseStagedChatAttachment(file);
      } else {
        const released = releaseStagedChatAttachment(file);
        lose();
        await released;
      }

      const [draftId] = draftIdsOf(fetchMock).stored;
      expect(discardsOf(fetchMock)).toEqual([{ draftId }]);
    },
  );

  it('discards by its draft a copy the server is storing when the page is left', async () => {
    const { fetchMock } = whileStoring();
    await storing(fetchMock);

    window.dispatchEvent(pageTransition('pagehide', false));

    const [draftId] = draftIdsOf(fetchMock).stored;
    await vi.waitFor(() => expect(discardsOf(fetchMock)).toContainEqual({ draftId }));
    expect(deletionsOf(fetchMock).every((init) => init.keepalive === true)).toBe(true);
  });

  it('discards by its draft a removed file the server is still storing when the page is left', async () => {
    const { fetchMock, answer } = whileStoring();
    const file = await storing(fetchMock);

    const released = releaseStagedChatAttachment(file);
    expect(discardsOf(fetchMock)).toEqual([]);
    window.dispatchEvent(pageTransition('pagehide', false));

    const [draftId] = draftIdsOf(fetchMock).stored;
    await vi.waitFor(() => expect(discardsOf(fetchMock)).toEqual([{ draftId }]));
    expect(deletionsOf(fetchMock).every((init) => init.keepalive === true)).toBe(true);
    answer();
    await released;
  });

  describe('tried again after its answer was lost', () => {
    /** The first check loses its answer; then `next` decides how the second try is answered. */
    async function lostThenRetried(
      next: (path: string, init?: RequestInit) => Promise<Response> | null,
    ) {
      const { fetchMock, answer } = whileStoring();
      const file = await storing(fetchMock);
      answer(new TypeError('Failed to fetch'));
      await settled(file);
      const [draftId] = draftIdsOf(fetchMock).stored;
      const retried = vi.fn(
        async (input: RequestInfo | URL, init?: RequestInit) =>
          (await next(pathOf(input), init)) ?? fetchMock(input, init),
      );
      vi.stubGlobal('fetch', retried);
      retryStagedChatAttachment(file, { temporary: false }, authorityFor('owner-a'));
      return { fetchMock, file, draftId };
    }

    it('discards the copy of the first try when the second never reached the server', async () => {
      const { fetchMock, file, draftId } = await lostThenRetried((path) =>
        path === DISCARD_PATH ? null : Promise.reject(new TypeError('Failed to fetch')),
      );
      await settled(file);

      await releaseStagedChatAttachment(file);

      expect(discardsOf(fetchMock)).toEqual([{ draftId }]);
    });

    it('discards the copy of the first try when it is removed while its bytes go up again', async () => {
      let goingUp: () => void = () => undefined;
      const uploading = new Promise<void>((resolve) => {
        goingUp = resolve;
      });
      const { fetchMock, file, draftId } = await lostThenRetried((path, init) => {
        if (path !== '/signed') return null;
        goingUp();
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        });
      });
      await uploading;

      await releaseStagedChatAttachment(file);

      expect(discardsOf(fetchMock)).toEqual([{ draftId }]);
      expect(requestsTo(fetchMock, COMPLETE_PATH)).toBe(1);
    });
  });

  it('asks for nothing when the server refused the file or never got it', async () => {
    const refused = storage(() => jsonResponse({ error: { message: 'Not allowed' } }, 403));
    vi.stubGlobal('fetch', refused);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    stageChatAttachment(file, { temporary: false }, authorityFor('owner-a'));
    await settled(file);

    await releaseStagedChatAttachment(file);

    expect(discardsOf(refused)).toEqual([]);
  });
});

describe('naming the copy a draft stores', () => {
  beforeEach(() => {
    csrfMocks.getCsrfToken.mockReset().mockResolvedValue('csrf-token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names the same copy when an upload whose answer was lost is retried', async () => {
    const answered = storage(presigned);
    let lost = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (lost && pathOf(input) === '/api/uploads/chat-attachment/complete') {
        lost = false;
        throw new TypeError('Failed to fetch');
      }
      return answered(input, init);
    });
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    const authority = authorityFor('owner-a');
    stageChatAttachment(file, { temporary: false }, authority);
    await settled(file);
    expect(stagedChatAttachmentStatus(file)?.phase).toBe('failed');

    retryStagedChatAttachment(file, { temporary: false }, authority);
    await settled(file);
    await releaseStagedChatAttachment(file);

    const { stored, discarded } = draftIdsOf(fetchMock);
    expect(stored).toHaveLength(2);
    expect(stored[0]).toEqual(expect.any(String));
    expect(stored[1]).toBe(stored[0]);
    expect(discarded).toEqual([stored[0]]);
  });

  it('names the same copy when the files of an abandoned send go back in the draft', async () => {
    const fetchMock = storage(presigned);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    const authority = authorityFor('owner-a');
    stageChatAttachment(file, { temporary: false }, authority);
    await settled(file);
    await uploadChatAttachments([file], { temporary: false }, authority);

    stageChatAttachment(file, { temporary: false }, authority);
    await settled(file);
    await releaseStagedChatAttachment(file);

    const { stored, discarded } = draftIdsOf(fetchMock);
    expect(stored).toHaveLength(2);
    expect(stored[1]).toBe(stored[0]);
    expect(discarded).toEqual([stored[0]]);
  });

  it('never shares a name between a discard on its way and the upload that follows it', async () => {
    const fetchMock = storage(presigned);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    const authority = authorityFor('owner-a');
    stageChatAttachment(file, { temporary: false }, authority);
    await settled(file);

    stageChatAttachment(file, { temporary: false, conversationId: 'conv-1' }, authority);
    await settled(file);
    await uploadChatAttachments([file], { temporary: false, conversationId: 'conv-2' }, authority);
    await vi.waitFor(() => expect(requestsTo(fetchMock, DISCARD_PATH)).toBe(2));

    const { stored, discarded } = draftIdsOf(fetchMock);
    expect(new Set(stored).size).toBe(3);
    expect(discarded).toEqual(stored.slice(0, 2));
  });

  it('discards an upload that answers after it was replaced, not the one that replaced it', async () => {
    const answered = storage(presigned);
    let answer: () => void = () => undefined;
    const late = new Promise<void>((resolve) => {
      answer = resolve;
    });
    let first = true;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (first && pathOf(input) === '/api/uploads/chat-attachment/complete') {
        first = false;
        await late;
      }
      return answered(input, init);
    });
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    const authority = authorityFor('owner-a');
    stageChatAttachment(file, { temporary: false }, authority);
    await vi.waitFor(() =>
      expect(requestsTo(fetchMock, '/api/uploads/chat-attachment/complete')).toBe(1),
    );

    stageChatAttachment(file, { temporary: false, conversationId: 'conv-1' }, authority);
    await settled(file);
    answer();
    await vi.waitFor(() => expect(requestsTo(fetchMock, DISCARD_PATH)).toBe(1));

    const { stored, discarded } = draftIdsOf(fetchMock);
    expect(stored).toHaveLength(2);
    expect(stored[1]).not.toBe(stored[0]);
    expect(discarded).toEqual([stored[0]]);
  });
});

describe('attaching a file the page read from the Library', () => {
  const attached = (name: string, mimeType: string, type: 'image' | 'file') => () =>
    jsonResponse({
      attachment: {
        id: LIBRARY_ASSET_ID,
        name,
        mimeType,
        byteCount: 5,
        type,
        url: `/api/files/${LIBRARY_ASSET_ID}`,
      },
    });

  beforeEach(() => {
    csrfMocks.getCsrfToken.mockReset().mockResolvedValue('csrf-token');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('takes the stored file instead of uploading its bytes again', async () => {
    const fetchMock = storage(presigned, attached('notes.txt', 'text/plain', 'file'));
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    rememberLibraryAsset(file, LIBRARY_ASSET_ID);
    const authority = authorityFor('owner-a');
    stageChatAttachment(file, { temporary: false }, authority);
    await settled(file);

    await expect(uploadChatAttachments([file], {}, authority)).resolves.toEqual([
      expect.objectContaining({ assetId: LIBRARY_ASSET_ID }),
    ]);

    expect(requestsTo(fetchMock, FROM_LIBRARY_PATH)).toBe(1);
    expect(requestsTo(fetchMock, '/api/uploads/presign')).toBe(0);
  });

  it('knows a picture by its asset when there is nothing to remove from it', async () => {
    const fetchMock = storage(presigned, attached('dot.gif', 'image/gif', 'image'));
    vi.stubGlobal('fetch', fetchMock);
    const gif = Uint8Array.from(
      atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'),
      (character) => character.charCodeAt(0),
    );
    const file = new File([gif], 'dot.gif', { type: 'image/gif' });
    rememberLibraryAsset(file, LIBRARY_ASSET_ID);

    await expect(uploadChatAttachments([file], {}, authorityFor('owner-a'))).resolves.toEqual([
      expect.objectContaining({ assetId: LIBRARY_ASSET_ID }),
    ]);

    expect(requestsTo(fetchMock, '/api/uploads/presign')).toBe(0);
  });

  it('uploads the bytes when the stored file cannot be taken as it is', async () => {
    const fetchMock = storage(presigned);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    rememberLibraryAsset(file, LIBRARY_ASSET_ID);

    await expect(uploadChatAttachments([file], {}, authorityFor('owner-a'))).resolves.toEqual([
      expect.objectContaining({ assetId: ASSET_ID }),
    ]);

    expect(requestsTo(fetchMock, '/api/uploads/presign')).toBe(1);
  });

  it('asks for nothing to be deleted when the card of a Library file is removed', async () => {
    const fetchMock = storage(presigned, attached('notes.txt', 'text/plain', 'file'));
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    rememberLibraryAsset(file, LIBRARY_ASSET_ID);
    stageChatAttachment(file, { temporary: false }, authorityFor('owner-a'));
    await settled(file);

    await releaseStagedChatAttachment(file);

    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toEqual([]);
  });
});

function pageTransition(type: 'pagehide' | 'pageshow', persisted: boolean): Event {
  const event = new Event(type);
  Object.defineProperty(event, 'persisted', { value: persisted });
  return event;
}

function deletionsOf(fetchMock: ReturnType<typeof storage>): RequestInit[] {
  return fetchMock.mock.calls.flatMap(([input, init]) =>
    pathOf(input) === DISCARD_PATH && init?.method === 'DELETE' ? [init] : [],
  );
}

describe('leaving the page with files still in the draft', () => {
  beforeEach(async () => {
    csrfMocks.getCsrfToken.mockReset().mockResolvedValue('csrf-token');
    const earlierCopies = storage(presigned);
    vi.stubGlobal('fetch', earlierCopies);
    window.dispatchEvent(pageTransition('pagehide', false));
    await new Promise((resolve) => setTimeout(resolve, 0));
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('deletes a copy stored on attach with a request that outlives the page', async () => {
    const fetchMock = storage(presigned);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    stageChatAttachment(file, { temporary: false }, authorityFor('owner-a'));
    await settled(file);

    window.dispatchEvent(pageTransition('pagehide', false));

    await vi.waitFor(() => expect(deletionsOf(fetchMock)).toHaveLength(1));
    expect(deletionsOf(fetchMock)[0]).toMatchObject({ keepalive: true });
    expect(stagedChatAttachmentStatus(file)).toBeNull();
  });

  it('leaves alone a copy a send has already taken', async () => {
    const fetchMock = storage(presigned);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    const authority = authorityFor('owner-a');
    stageChatAttachment(file, { temporary: false, conversationId: 'conv-1' }, authority);
    await settled(file);
    await uploadChatAttachments([file], { temporary: false, conversationId: 'conv-1' }, authority);

    window.dispatchEvent(pageTransition('pagehide', false));
    await Promise.resolve();

    expect(deletionsOf(fetchMock)).toHaveLength(0);
  });

  it('uploads the file again when the page comes back from the back-forward cache', async () => {
    const fetchMock = storage(presigned);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    stageChatAttachment(
      file,
      { temporary: false, conversationId: 'conv-2' },
      authorityFor('owner-a'),
    );
    await settled(file);

    window.dispatchEvent(pageTransition('pagehide', true));
    await vi.waitFor(() => expect(deletionsOf(fetchMock)).toHaveLength(1));
    expect(stagedChatAttachmentStatus(file)).toBeNull();

    window.dispatchEvent(pageTransition('pageshow', true));

    await settled(file);
    const { stored, discarded } = draftIdsOf(fetchMock);
    expect(discarded).toEqual([stored[0]]);
    expect(stored[1]).not.toBe(stored[0]);
    expect(stagedChatAttachmentStatus(file)).toEqual({ phase: 'complete' });
    expect(requestsTo(fetchMock, '/api/uploads/presign')).toBe(2);
  });
});
