import { afterEach, describe, expect, it, vi } from 'vitest';
import { QUICK_WRITE_PATH, type QuickWriteRequest } from '@agiworkforce/cloud-contracts';
import { createRequestAuthority } from '@/lib/identity/request-authority';
import { QUICK_WRITE_OFFLINE, QuickWriteFailure, askQuickWrite } from '../lib/quick-write-api';

const REQUEST: QuickWriteRequest = {
  task: 'write',
  text: 'say yes',
  selection: '',
  previous: '',
  windowText: '',
  mayAskForWindow: true,
  appKind: 'mail',
  words: [],
  language: 'en-US',
  model: '',
};
const ANSWER = { outcome: 'text', use: 'insert', text: 'Yes.', model: 'fixture' };
const FAILED = 'AGI could not write that just now.';

const authority = () =>
  createRequestAuthority({
    userId: 'user-a',
    sessionId: 'session-a',
    isCurrent: () => true,
    getToken: async () => 'session-token',
  });

function answerWith(respond: typeof fetch) {
  const fetched = vi.fn(respond);
  vi.stubGlobal('fetch', fetched);
  return fetched;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('asking the server for text', () => {
  it('sends the request as the person signed in and gives the answer back', async () => {
    const fetched = answerWith(async () => Response.json(ANSWER));
    await expect(askQuickWrite(authority(), REQUEST)).resolves.toEqual(ANSWER);
    const [path, init] = fetched.mock.lastCall!;
    expect(path).toBe(QUICK_WRITE_PATH);
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer session-token');
    expect(JSON.parse(String(init?.body))).toEqual(REQUEST);
  });

  it.each<[string, () => Response, string]>([
    [
      'the words of the server',
      () => Response.json({ error: { message: 'Your plan has no more.' } }, { status: 402 }),
      'Your plan has no more.',
    ],
    ['its own words for an empty refusal', () => Response.json({}, { status: 500 }), FAILED],
    ['its own words for a page', () => new Response('<html>', { status: 502 }), FAILED],
    ['its own words for half an answer', () => Response.json({ outcome: 'text' }), FAILED],
    ['its own words for no JSON', () => new Response('ok'), FAILED],
  ])('fails with %s', async (_name, response, message) => {
    answerWith(async () => response());
    await expect(askQuickWrite(authority(), REQUEST)).rejects.toEqual(
      new QuickWriteFailure(message),
    );
  });

  it('names the connection when nothing answered', async () => {
    answerWith(async () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(askQuickWrite(authority(), REQUEST)).rejects.toEqual(
      new QuickWriteFailure(QUICK_WRITE_OFFLINE),
    );
  });

  it('does not blame the connection for a request that was given up', async () => {
    const owner = authority();
    answerWith(async () => {
      owner.retire();
      throw new DOMException('stopped', 'AbortError');
    });
    await expect(askQuickWrite(owner, REQUEST)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
