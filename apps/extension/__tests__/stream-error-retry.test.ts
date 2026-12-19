/**
 * stream-error-retry.test.ts, EXT-09.
 *
 * A failed stream used to render as ordinary assistant markdown reading
 * "Error: <provider string>", visually indistinguishable from an answer, with
 * nothing to act on: the only way forward was to retype the prompt.
 *
 * @vitest-environment jsdom
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBubbleWithTools } from '../src/features/side-panel/bubbles';
import {
  applyStreamFailure,
  statedWait,
  streamFailureText,
  type SidePanelChatMessage,
} from '../src/features/side-panel/chat-state';

const catalog = JSON.parse(
  readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), '..', '_locales', 'en', 'messages.json'),
    'utf8',
  ),
) as Record<string, { message: string; placeholders?: Record<string, { content: string }> }>;

function getMessage(key: string, substitutions: string[] = []): string {
  const entry = catalog[key];
  if (!entry) return '';
  return entry.message.replace(/\$([A-Za-z0-9_]+)\$/g, (_match, name: string) =>
    (entry.placeholders?.[name.toLowerCase()]?.content ?? '').replace(
      /\$(\d)/g,
      (_digit, index: string) => substitutions[Number(index) - 1] ?? '',
    ),
  );
}

const i18n = { getMessage, getUILanguage: () => 'en' };

beforeEach(() => {
  (globalThis as { chrome?: unknown }).chrome = { i18n };
});

function failedMessage(overrides: Partial<SidePanelChatMessage> = {}): SidePanelChatMessage {
  return {
    id: 'stream-1',
    role: 'assistant',
    content: '',
    error: true,
    errorText: 'upstream connection reset',
    timestamp: 0,
    ...overrides,
  };
}

describe('failed stream presentation', () => {
  it('keeps the provider error out of the message body', () => {
    const messages: SidePanelChatMessage[] = [
      { id: 'u1', role: 'user', content: 'hello', timestamp: 0 },
      {
        id: 'stream-1',
        role: 'assistant',
        content: 'partial answer',
        streaming: true,
        timestamp: 1,
      },
    ];

    applyStreamFailure(messages, 'stream-1', 'upstream connection reset', 2);

    const assistant = messages.at(-1)!;
    expect(assistant.content).toBe('partial answer');
    expect(assistant.content).not.toContain('Error:');
    expect(assistant.errorText).toBe('upstream connection reset');
  });

  it('offers a model switch beside Retry when the route, not the request, failed', () => {
    const messages: SidePanelChatMessage[] = [];
    applyStreamFailure(
      messages,
      'stream-2',
      'The model failed to produce a response.',
      3,
      'switch-model',
    );
    expect(messages.at(-1)?.errorAction).toBe('switch-model');

    const onSwitchModel = vi.fn();
    const node = buildBubbleWithTools(messages.at(-1)!, { onRetry: vi.fn(), onSwitchModel });
    const buttons = Array.from(node.querySelectorAll('.sp-bubble-error-footer button')).map(
      (button) => button.textContent,
    );
    expect(buttons).toEqual(['Retry', 'Switch model']);
    (node.querySelectorAll('.sp-bubble-error-footer button')[1] as HTMLButtonElement).click();
    expect(onSwitchModel).toHaveBeenCalledOnce();

    const outsideClick = vi.fn();
    document.body.appendChild(node);
    document.addEventListener('click', outsideClick);
    (node.querySelectorAll('.sp-bubble-error-footer button')[1] as HTMLButtonElement).click();
    document.removeEventListener('click', outsideClick);
    node.remove();
    expect(outsideClick).not.toHaveBeenCalled();
    expect(onSwitchModel).toHaveBeenCalledTimes(2);

    const plain = buildBubbleWithTools(failedMessage(), { onRetry: vi.fn(), onSwitchModel });
    expect(plain.querySelectorAll('.sp-bubble-error-footer button')).toHaveLength(1);
  });

  it('renders the failure with a retry control', () => {
    const onRetry = vi.fn();
    const node = buildBubbleWithTools(failedMessage(), { onRetry });

    const footer = node.querySelector('.sp-bubble-error-footer');
    expect(footer).not.toBeNull();
    expect(footer?.getAttribute('role')).toBe('alert');
    expect(footer?.querySelector('.sp-bubble-error-text')?.textContent).toBe(
      'upstream connection reset',
    );

    const retry = footer?.querySelector('.sp-bubble-retry-btn') as HTMLButtonElement | null;
    expect(retry).not.toBeNull();
    retry!.click();
    expect(onRetry).toHaveBeenCalledWith('stream-1');
    expect(retry!.disabled).toBe(true);
  });

  it('offers retry on a failure that also produced tool activity', () => {
    const onRetry = vi.fn();
    const node = buildBubbleWithTools(failedMessage({ content: 'done' }), {
      onRetry,
      browserControls: document.createElement('div'),
    });

    expect(node.querySelector('.sp-bubble-error-footer')).not.toBeNull();
    expect(node.querySelector('.sp-bubble-retry-btn')).not.toBeNull();
  });

  it('renders no failure footer for a successful message', () => {
    const node = buildBubbleWithTools(
      { id: 'ok', role: 'assistant', content: 'all good', timestamp: 0 },
      { onRetry: vi.fn() },
    );
    expect(node.querySelector('.sp-bubble-error-footer')).toBeNull();
  });

  it('omits the retry control when no handler is supplied', () => {
    const node = buildBubbleWithTools(failedMessage(), {});
    expect(node.querySelector('.sp-bubble-error-text')?.textContent).toBe(
      'upstream connection reset',
    );
    expect(node.querySelector('.sp-bubble-retry-btn')).toBeNull();
  });
});

describe('the wait and the reference the gateway put on the failure frame', () => {
  it('states a wait the sentence itself left out', () => {
    expect(
      streamFailureText('This model is overloaded right now.', { retryAfterSeconds: 120 }),
    ).toBe('This model is overloaded right now. Try again in about 2 minutes.');
  });

  it('never states the same wait twice', () => {
    const sentence = 'The free model is busy right now. Try again in about 45 seconds.';
    expect(streamFailureText(sentence, { retryAfterSeconds: 45 })).toBe(sentence);
  });

  it('states no wait nobody measured, and none nobody could believe', () => {
    expect(streamFailureText('It failed.')).toBe('It failed.');
    expect(streamFailureText('It failed.', { retryAfterSeconds: 200_000 })).toBe('It failed.');
    expect(streamFailureText('It failed.', { retryAfterSeconds: 0 })).toBe('It failed.');
  });

  it('ends the sentence with the id the gateway logged, and only then', () => {
    expect(streamFailureText('It failed.', { requestId: 'req_ext_1' })).toBe(
      'It failed. Reference: req_ext_1',
    );
    expect(streamFailureText('It failed.', { requestId: '' })).toBe('It failed.');
  });

  it('reads the wait in the same units the web app uses', () => {
    expect(statedWait(1)).toBe('about 1 second');
    expect(statedWait(89)).toBe('about 89 seconds');
    expect(statedWait(90)).toBe('about 2 minutes');
    expect(statedWait(3_600)).toBe('about 60 minutes');
    expect(statedWait(5_400)).toBe('about 2 hours');
    expect(statedWait(undefined)).toBeUndefined();
  });

  it('puts the whole sentence in the failure footer a reader sees', () => {
    const messages: SidePanelChatMessage[] = [];
    applyStreamFailure(
      messages,
      'stream-wait',
      streamFailureText('This model is overloaded right now.', {
        retryAfterSeconds: 120,
        requestId: 'req_ext_2',
      }),
      4,
    );
    const node = buildBubbleWithTools(messages.at(-1)!, { onRetry: vi.fn() });
    expect(node.querySelector('.sp-bubble-error-text')?.textContent).toBe(
      'This model is overloaded right now. Try again in about 2 minutes. Reference: req_ext_2',
    );
  });
});

describe('a plan-limit failure', () => {
  const limitSentence = 'You have used your 50 credits for this 5-hour window.';

  it('says when the refusing limit resets, before the reference', () => {
    expect(
      streamFailureText(limitSentence, { resetLabel: 'Resets in 2 hours', requestId: 'req_limit' }),
    ).toBe(`${limitSentence} Resets in 2 hours. Reference: req_limit`);
    expect(streamFailureText(limitSentence, {})).toBe(limitSentence);
  });

  it('offers the recovery the server named beside Retry and opens it', () => {
    const messages: SidePanelChatMessage[] = [];
    const recovery = { action: 'top_up' as const, href: '/settings/billing' };
    applyStreamFailure(
      messages,
      'stream-limit',
      streamFailureText(limitSentence, { resetLabel: 'Resets in 2 hours' }),
      5,
      undefined,
      recovery,
    );
    expect(messages.at(-1)?.errorRecovery).toEqual(recovery);

    const open = vi.fn();
    const node = buildBubbleWithTools(messages.at(-1)!, {
      onRetry: vi.fn(),
      quotaRecovery: { label: () => 'Add credits', open },
    });

    expect(node.querySelector('.sp-bubble-error-text')?.textContent).toBe(
      `${limitSentence} Resets in 2 hours.`,
    );
    const buttons = Array.from(
      node.querySelectorAll<HTMLButtonElement>('.sp-bubble-error-footer button'),
    );
    expect(buttons.map((button) => button.textContent)).toEqual(['Retry', 'Add credits']);
    buttons[1]!.click();
    expect(open).toHaveBeenCalledWith(recovery);
  });

  it('pairs a model switch with the recovery when a standard model would clear the limit', () => {
    const messages: SidePanelChatMessage[] = [];
    applyStreamFailure(
      messages,
      'stream-flagship',
      'You have used your weekly capacity for the most capable models.',
      6,
      'switch-model',
      { action: 'upgrade', href: '/pricing' },
    );

    const node = buildBubbleWithTools(messages.at(-1)!, {
      onRetry: vi.fn(),
      onSwitchModel: vi.fn(),
      quotaRecovery: { label: () => 'View plans', open: vi.fn() },
    });

    expect(
      Array.from(node.querySelectorAll('.sp-bubble-error-footer button')).map(
        (button) => button.textContent,
      ),
    ).toEqual(['Retry', 'Switch model', 'View plans']);
  });

  it('names no model on a turn a plan limit refused before any model ran', () => {
    const node = buildBubbleWithTools(
      failedMessage({
        content: '',
        model: 'catalog-model-a',
        durationMs: 900,
        errorRecovery: { action: 'upgrade', href: '/upgrade' },
      }),
      { onRetry: vi.fn() },
    );
    expect(node.querySelector('.sp-answer-meta')).toBeNull();
  });

  it('offers Upgrade alone at a plan limit no other model clears, since Retry cannot succeed', () => {
    const node = buildBubbleWithTools(
      failedMessage({ errorRecovery: { action: 'upgrade', href: '/upgrade' } }),
      { onRetry: vi.fn(), quotaRecovery: { label: () => 'Upgrade', open: vi.fn() } },
    );

    expect(
      Array.from(node.querySelectorAll('.sp-bubble-error-footer button')).map(
        (button) => button.textContent,
      ),
    ).toEqual(['Upgrade']);
  });

  it('keeps the recovery on a failure that also produced tool activity', () => {
    const node = buildBubbleWithTools(
      failedMessage({
        content: 'done',
        errorRecovery: { action: 'view_usage', href: '/settings/usage' },
      }),
      {
        onRetry: vi.fn(),
        quotaRecovery: { label: () => 'View usage', open: vi.fn() },
        browserControls: document.createElement('div'),
      },
    );

    expect(
      Array.from(node.querySelectorAll('.sp-bubble-error-footer button')).map(
        (button) => button.textContent,
      ),
    ).toContain('View usage');
  });

  it('shows no recovery control a panel cannot act on', () => {
    const node = buildBubbleWithTools(
      failedMessage({ errorRecovery: { action: 'top_up', href: '/settings/billing' } }),
      { onRetry: vi.fn() },
    );

    expect(node.querySelectorAll('.sp-bubble-error-footer button')).toHaveLength(1);
  });
});
