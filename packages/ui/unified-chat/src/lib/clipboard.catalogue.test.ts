import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import i18next from 'i18next';
import esChat from '../../../i18n/locales/es/chat.json' with { type: 'json' };

const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError } }));

import { COPY_FAILED_NOTICE, copyTextToClipboard } from './clipboard';

afterEach(() => {
  toastError.mockClear();
});

describe('the copy failure notice resolves through the catalogue', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'es',
      fallbackLng: false,
      supportedLngs: ['es'],
      nonExplicitSupportedLngs: false,
      ns: ['chat'],
      defaultNS: 'chat',
      interpolation: { escapeValue: false },
      resources: { es: { chat: esChat } },
    });
  });

  it('shows the Spanish notice, not the English default, when the copy is refused', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    Object.defineProperty(document, 'execCommand', { value: () => false, configurable: true });

    await expect(copyTextToClipboard('hello')).resolves.toBe(false);

    const shown = toastError.mock.calls[0]?.[0];
    expect(shown).toBe(esChat.markdown.copyFailedNotice);
    expect(shown).not.toBe(COPY_FAILED_NOTICE);
  });
});
