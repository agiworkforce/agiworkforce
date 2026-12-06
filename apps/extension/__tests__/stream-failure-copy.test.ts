import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from '../_locales/en/messages.json';
import { classifyStreamFailure, streamFailureText } from '../src/features/side-panel/chat-state';

const messages = catalog as Record<string, { message: string }>;

describe('failure lines a reader can act on', () => {
  beforeEach(() => {
    vi.stubGlobal('chrome', {
      i18n: {
        getMessage: (key: string) => messages[key]?.message ?? '',
        getUILanguage: () => 'en',
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('names a browser fetch failure and an internal admission reason by kind', () => {
    expect(classifyStreamFailure('Failed to fetch')).toBe('offline');
    expect(classifyStreamFailure('TypeError: Failed to fetch')).toBe('offline');
    expect(
      classifyStreamFailure('routing slot workhorse_general is not allowed for tier free'),
    ).toBe('routing-unavailable');
    expect(classifyStreamFailure('The model is overloaded.')).toBeUndefined();
  });

  it('blames the chosen model, not Auto, when the reason names a model', () => {
    const reason =
      'routing slot workhorse_general for model fixture-model is not allowed for tier free';
    expect(classifyStreamFailure(reason)).toBe('model-unavailable');
    expect(streamFailureText(reason)).toBe(messages['spStreamModelUnavailable']!.message);
    expect(streamFailureText(reason)).not.toMatch(/auto/i);
  });

  it('never shows the admission string or the exception text', () => {
    const routing = streamFailureText(
      'routing slot workhorse_general is not allowed for tier free',
    );
    expect(routing).not.toMatch(/routing slot|tier|workhorse/i);
    expect(streamFailureText('Failed to fetch')).not.toMatch(/fetch/i);
  });

  it('says offline only when the browser reports no network', () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(streamFailureText('Failed to fetch')).toBe(messages['spStreamOffline']!.message);
    vi.stubGlobal('navigator', { onLine: true });
    expect(streamFailureText('Failed to fetch')).toBe(messages['spStreamUnreachable']!.message);
  });

  it('leaves any other sentence as the server worded it', () => {
    expect(streamFailureText('The model is overloaded.')).toBe('The model is overloaded.');
  });
});
