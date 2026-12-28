// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BROWSER_PAIRING_LABELS } from '@agiworkforce/types';
import messages from '../_locales/en/messages.json';

const idle = {
  phase: 'idle',
  fingerprint: null,
  error: null,
  requestId: null,
  codeLength: null,
  expiresAt: null,
};
type PairingModule = typeof import('../src/features/native-bridge/pairing');
vi.mock('../src/features/native-bridge/pairing', async (importOriginal) => ({
  ...(await importOriginal<PairingModule>()),
  loadPairingState: vi.fn(async () => idle),
  watchDesktopPairingRelease: vi.fn(),
}));

import { createDesktopSection, optionsDestinations } from '../src/features/options/destinations';

const catalog: Record<string, { message: string }> = messages;

beforeEach(() => {
  vi.stubGlobal('chrome', {
    i18n: {
      getMessage: (key: string) => catalog[key]?.message ?? '',
      getUILanguage: () => 'en',
    },
  });
});

/** The first step, the item in the menu of the side panel, is held by side-panel-chrome.test.ts. */
describe('the words AGI Desktop uses to say where to pair', () => {
  it('name the page, the section and the button of these settings', async () => {
    const section = createDesktopSection();
    const page = optionsDestinations().find((entry) => entry.sections?.includes(section.id));

    expect(page?.label).toBe(BROWSER_PAIRING_LABELS.settingsPage);
    expect(section.querySelector('h2')?.textContent).toBe(BROWSER_PAIRING_LABELS.settingsSection);
    await vi.waitFor(() =>
      expect(section.querySelector('#opt-pair-btn')?.textContent).toBe(BROWSER_PAIRING_LABELS.pair),
    );
  });
});
