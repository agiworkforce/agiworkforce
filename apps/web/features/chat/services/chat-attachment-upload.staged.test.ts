import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequestAuthority } from '@/lib/identity/request-authority';
import {
  releaseStagedChatAttachment,
  retryStagedChatAttachment,
  stageChatAttachment,
  stagedChatAttachmentStatus,
  uploadChatAttachments,
} from './chat-attachment-upload';

const csrfMocks = vi.hoisted(() => ({ getCsrfToken: vi.fn() }));

vi.mock('@/lib/client/csrf', () => ({ getCsrfToken: csrfMocks.getCsrfToken }));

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
function storage(presign: () => Response) {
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
    if (path === '/api/media' && init?.method === 'DELETE') return jsonResponse({ success: true });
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
    await vi.waitFor(() => expect(requestsTo(fetchMock, '/api/media')).toBe(1));
  });

  it('deletes what a removed file stored', async () => {
    const fetchMock = storage(presigned);
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['notes'], 'notes.txt', { type: 'text/plain' });
    stageChatAttachment(file, { temporary: false }, authorityFor('owner-a'));
    await settled(file);

    await releaseStagedChatAttachment(file);

    const deletion = fetchMock.mock.calls.find(([input]) => pathOf(input) === '/api/media');
    expect(String(deletion?.[0])).toContain(`id=${ASSET_ID}`);
    expect(stagedChatAttachmentStatus(file)).toBeNull();
  });
});

function pageTransition(type: 'pagehide' | 'pageshow', persisted: boolean): Event {
  const event = new Event(type);
  Object.defineProperty(event, 'persisted', { value: persisted });
  return event;
}

function deletionsOf(fetchMock: ReturnType<typeof storage>): RequestInit[] {
  return fetchMock.mock.calls.flatMap(([input, init]) =>
    pathOf(input) === '/api/media' && init?.method === 'DELETE' ? [init] : [],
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
    expect(stagedChatAttachmentStatus(file)).toEqual({ phase: 'complete' });
    expect(requestsTo(fetchMock, '/api/uploads/presign')).toBe(2);
  });
});
