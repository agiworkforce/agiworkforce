import { beforeEach, describe, expect, it, vi } from 'vitest';
import catalog from '../_locales/en/messages.json';
import { siteRefusalAction } from '../src/features/side-panel/blockedRefusal';

type Entry = { message: string; placeholders?: Record<string, { content: string }> };
const messages = catalog as Record<string, Entry>;

function message(key: string, substitutions: string[] = []): string {
  const entry = messages[key];
  if (!entry) return '';
  return entry.message.replace(/\$([A-Z_]+)\$/g, (_match, name: string) => {
    const index = Number((entry.placeholders?.[name.toLowerCase()]?.content ?? '$0').slice(1)) - 1;
    return substitutions[index] ?? '';
  });
}

beforeEach(() => {
  vi.stubGlobal('chrome', { i18n: { getMessage: message } });
});

describe('what a refused site offers instead of Retry', () => {
  it('offers the setting for a site the person blocked or a local page they have not approved', () => {
    expect(siteRefusalAction(message('spSiteBlockedByYou', ['shop.example.com']))).toBe(
      'open-settings',
    );
    expect(siteRefusalAction(message('spSiteAccessLocalPageNext', ['localhost:3000']))).toBe(
      'open-settings',
    );
    expect(siteRefusalAction(message('spAllSitesNeededNext'))).toBe('open-settings');
    expect(siteRefusalAction(message('spAllSitesLimitedNext'))).toBe('open-settings');
  });

  it('offers nothing for a site the organization keeps out, since the person cannot change it', () => {
    expect(
      siteRefusalAction(message('spSiteReadBlockedByOrganization', ['news.example.com'])),
    ).toBe('none');
  });

  it('leaves every other error to its own action', () => {
    expect(siteRefusalAction('The model is busy. Try again.')).toBeNull();
    expect(siteRefusalAction(undefined)).toBeNull();
  });
});
