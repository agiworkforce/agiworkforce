import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

type ApiModule = typeof import('../utils/api');

vi.mock('../utils/api', async (importOriginal) => ({
  ...(await importOriginal<ApiModule>()),
  getAccountToken: async () => 'token',
  getCloudWebOrigin: () => 'https://agiworkforce.test',
}));
type PlatformHeadersModule = typeof import('../platform/platformHeaders');

vi.mock('../platform/platformHeaders', async (importOriginal) => ({
  ...(await importOriginal<PlatformHeadersModule>()),
  platformRequestHeaders: () => ({}),
  accountRequestSignal: () => new AbortController().signal,
}));

import {
  applyAnswerRating,
  rateParticipantAnswer,
  rememberedAnswerRating,
} from '../features/feedback/answerRating';

function memento(): vscode.Memento {
  const values = new Map<string, unknown>();
  return {
    keys: () => [...values.keys()],
    get: (key: string, fallback?: unknown) => (values.has(key) ? values.get(key) : fallback),
    update: async (key: string, value: unknown) => {
      values.set(key, value);
    },
  } as unknown as vscode.Memento;
}

const secrets = {} as vscode.SecretStorage;
const answer = { messageId: 'msg-1', conversationId: 'thread-1', trustMode: 'managed' } as const;

describe('removing an answer rating', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(vscode.window, 'showErrorMessage').mockResolvedValue(undefined);
  });

  it('asks the server to delete the stored vote before it clears the pressed state', async () => {
    const state = memento();
    fetchMock.mockImplementation(async () => Response.json({ success: true }));
    await applyAnswerRating(secrets, state, 'up', answer);
    fetchMock.mockClear();

    const settled = await applyAnswerRating(secrets, state, null, answer);

    expect(settled).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, { method: string }];
    expect(url).toBe('https://agiworkforce.test/api/feedback?message_id=msg-1');
    expect(init.method).toBe('DELETE');
    fetchMock.mockClear();
    expect(await applyAnswerRating(secrets, state, null, answer)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['an HTTP failure', () => fetchMock.mockResolvedValue({ ok: false, status: 503 })],
    ['a network failure', () => fetchMock.mockRejectedValue(new Error('offline'))],
  ])('keeps the vote shown and says so after %s', async (_name, failNext) => {
    const state = memento();
    fetchMock.mockImplementation(async () => Response.json({ success: true }));
    await applyAnswerRating(secrets, state, 'down', answer);
    failNext();

    const settled = await applyAnswerRating(secrets, state, null, answer);

    expect(settled).toBe('down');
    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      expect.stringContaining('not removed'),
    );
    fetchMock.mockImplementation(async () => Response.json({ success: true }));
    expect(await applyAnswerRating(secrets, state, null, answer)).toBeNull();
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://agiworkforce.test/api/feedback?message_id=msg-1',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});

describe('a rating outside Managed Cloud', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
  });

  it.each(['local', 'byok', 'unknown', undefined] as const)(
    'keeps the rating of a thread that ran as %s on this computer',
    async (trustMode) => {
      const state = memento();
      const kept = { messageId: 'msg-1', conversationId: 'thread-1', trustMode };

      expect(await applyAnswerRating(secrets, state, 'down', kept)).toBe('down');
      expect(rememberedAnswerRating(state, 'msg-1')).toBe('down');
      expect(await applyAnswerRating(secrets, state, null, kept)).toBeNull();
      expect(rememberedAnswerRating(state, 'msg-1')).toBeUndefined();

      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['local', 0],
    ['byok', 0],
    [undefined, 0],
    ['managed', 1],
  ])('sends a native chat vote for a %s thread %i times', async (localThreadTrustMode, times) => {
    await rateParticipantAnswer(secrets, {
      kind: vscode.ChatResultFeedbackKind.Helpful,
      result: {
        metadata: { localTurnId: 'turn-1', localThreadId: 'thread-1', localThreadTrustMode },
      },
    } as unknown as vscode.ChatResultFeedback);

    expect(fetchMock).toHaveBeenCalledTimes(times);
  });

  it('names the hourly limit instead of a server status', async () => {
    const said = vi.spyOn(vscode.window, 'showErrorMessage').mockResolvedValue(undefined);
    fetchMock.mockResolvedValue(new Response('{}', { status: 429 }));

    expect(await applyAnswerRating(secrets, memento(), 'up', answer)).toBeNull();

    expect(said).toHaveBeenCalledWith(expect.stringContaining('in the last hour'));
  });
});
