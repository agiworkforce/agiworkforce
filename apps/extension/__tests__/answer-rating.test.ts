import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RESPONSE_RATING_REASON_LABELS } from '@agiworkforce/cloud-contracts';
import { buildBubbleWithTools } from '../src/features/side-panel/bubbles';
import {
  buildAnswerRating,
  type AnswerRatingBinding,
} from '../src/features/side-panel/answerRating';
import {
  removeChromeResponseRating,
  submitChromeResponseRating,
} from '../src/features/cloud-bridge/responseRatingClient';
import type { SidePanelChatMessage } from '../src/features/side-panel/chat-state';

const catalog = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '_locales', 'en', 'messages.json'),
    'utf8',
  ),
) as Record<string, { message: string }>;

const CLOUD_ID = '7d0f6f6e-3c1a-4c55-9b55-1f0e2a3b4c5d';

function answer(overrides: Partial<SidePanelChatMessage> = {}): SidePanelChatMessage {
  return {
    id: 'm1',
    role: 'assistant',
    content: 'The answer is 42.',
    timestamp: 0,
    runtime: 'managed-cloud',
    cloudMessageId: CLOUD_ID,
    ...overrides,
  };
}

function binding(rate = vi.fn(async () => {})): AnswerRatingBinding & { rate: typeof rate } {
  return { canRate: () => true, ratingFor: () => null, rate };
}

beforeEach(() => {
  (globalThis as { chrome?: unknown }).chrome = {
    i18n: { getMessage: (key: string) => catalog[key]?.message ?? '', getUILanguage: () => 'en' },
    runtime: {
      getURL: (path: string) => `chrome-extension://test/${path}`,
      getManifest: () => ({ version: '0.0.7' }),
    },
  };
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('answer rating control', () => {
  it('rates up, then removes the rating on a second press', async () => {
    const b = binding();
    const node = buildAnswerRating(answer(), b);
    const up = node.querySelector<HTMLButtonElement>('[aria-label="Good response"]')!;
    up.click();
    expect(b.rate).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'm1' }), 'up');
    expect(up.getAttribute('aria-pressed')).toBe('true');
    expect(up.getAttribute('aria-label')).toBe('Remove rating');
    up.click();
    expect(b.rate).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'm1' }), null);
    expect(up.getAttribute('aria-pressed')).toBe('false');
  });

  it('opens the reason form on a bad rating and sends the chosen reason and comment', async () => {
    const b = binding();
    const host = document.createElement('div');
    const node = buildAnswerRating(answer(), b);
    host.appendChild(node);
    node.querySelector<HTMLButtonElement>('[aria-label="Bad response"]')!.click();
    const form = host.querySelector<HTMLFormElement>('.sp-rating-details')!;
    expect(form).not.toBeNull();
    const chip = [...form.querySelectorAll<HTMLButtonElement>('.sp-rating-chip')].find(
      (c) => c.textContent === RESPONSE_RATING_REASON_LABELS.incomplete,
    )!;
    chip.click();
    form.querySelector<HTMLTextAreaElement>('textarea')!.value = '  missed the second half  ';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await Promise.resolve();
    expect(b.rate).toHaveBeenLastCalledWith(expect.anything(), 'down', {
      reason: 'incomplete',
      comment: 'missed the second half',
    });
    expect(form.textContent).not.toContain('The answer is 42');
  });

  it('puts the previous rating back and says why when sending fails', async () => {
    const b = binding(
      vi.fn(async () => {
        throw new Error('Could not send that. Please try again.');
      }),
    );
    const node = buildAnswerRating(answer(), b);
    const up = node.querySelector<HTMLButtonElement>('[aria-label="Good response"]')!;
    up.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(up.getAttribute('aria-pressed')).toBe('false');
    expect(node.querySelector('[role="status"]')?.textContent).toBe(
      'Could not send that. Please try again.',
    );
  });

  it('appears on a finished managed-cloud answer only when the panel allows rating it', () => {
    const allowed = buildBubbleWithTools(answer(), { rating: binding() });
    expect(allowed.querySelector('[aria-label="Good response"]')).not.toBeNull();
    const refused = buildBubbleWithTools(answer(), {
      rating: { ...binding(), canRate: () => false },
    });
    expect(refused.querySelector('[aria-label="Good response"]')).toBeNull();
    const user = buildBubbleWithTools(answer({ role: 'user' }), { rating: binding() });
    expect(user.querySelector('[aria-label="Good response"]')).toBeNull();
  });
});

describe('rating client', () => {
  it('posts a Chrome response rating with identifiers only, never the answer text', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await submitChromeResponseRating(
      'tok',
      { rating: 'down', messageId: CLOUD_ID, reason: 'inaccurate' },
      'fallback',
    );
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/api\/feedback$/);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    const body = JSON.parse(String(init.body));
    expect(body.metadata).toMatchObject({
      source: 'chrome',
      feedback_context: 'response_rating',
      rating: 'down',
      message_id: CLOUD_ID,
      reason: 'inaccurate',
    });
    expect(JSON.stringify(body)).not.toContain('The answer is 42');
  });

  it('removes a rating with DELETE on the message id and maps a rate limit to its copy', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    await removeChromeResponseRating('tok', CLOUD_ID, 'fallback');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain(`/api/feedback?message_id=${CLOUD_ID}`);
    expect(init.method).toBe('DELETE');
    await expect(removeChromeResponseRating('tok', CLOUD_ID, 'fallback')).rejects.toThrow(
      "You've sent a lot of feedback in the last hour",
    );
  });
});
