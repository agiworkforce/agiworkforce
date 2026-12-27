import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ACCOUNT_COVERED_ATTRIBUTE } from '../account-cover';
import { showReplyReadyNotification } from '../reply-ready-notification';

const shown = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  shown.mockClear();
  class FakeNotification {
    static permission = 'granted';
    onclick: (() => void) | null = null;
    constructor(title: string, options: NotificationOptions) {
      shown(title, options.body);
    }
    close() {}
  }
  vi.stubGlobal('Notification', FakeNotification);
});

afterEach(() => {
  document.documentElement.removeAttribute(ACCOUNT_COVERED_ATTRIBUTE);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('quotes the answer to its owner, and to nobody while the account is covered', () => {
  const reply = { tag: 'm1', body: 'Your divorce lawyer advises you to' };

  document.documentElement.setAttribute(ACCOUNT_COVERED_ATTRIBUTE, '');
  showReplyReadyNotification(reply);
  expect(shown).not.toHaveBeenCalled();

  document.documentElement.removeAttribute(ACCOUNT_COVERED_ATTRIBUTE);
  showReplyReadyNotification(reply);
  expect(shown).toHaveBeenCalledExactlyOnceWith('Reply ready', reply.body);
});
