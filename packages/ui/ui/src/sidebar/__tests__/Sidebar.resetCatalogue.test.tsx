import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import arChat from '../../../../i18n/locales/ar/chat.json' with { type: 'json' };
import frChat from '../../../../i18n/locales/fr/chat.json' with { type: 'json' };
import jaChat from '../../../../i18n/locales/ja/chat.json' with { type: 'json' };
import ruChat from '../../../../i18n/locales/ru/chat.json' with { type: 'json' };
import { Sidebar, type SidebarBudgetReset } from '../Sidebar';

// The usage button's title and accessible name carry the window name and the
// reset time. Both are worded from the catalogue, so a reader never gets half
// of the sentence in English. The visible label is aria-hidden, which makes
// this tooltip the meter's only accessible name.
afterEach(() => {
  cleanup();
});

function renderMeter(reset: SidebarBudgetReset | null) {
  render(
    <Sidebar
      sessions={[]}
      onNewChat={() => {}}
      onOpenSearch={() => {}}
      onSelect={() => {}}
      onRename={() => {}}
      onDelete={() => {}}
      onOpenUsage={() => {}}
      showUsageWidget
      budgetPercent={30}
      budgetWindow="weekly"
      budgetWindowLabel="This week"
      budgetResetLabel={reset}
    />,
  );
  return screen.getByTestId('sidebar-usage-label').closest('button') as HTMLButtonElement;
}

describe('the sidebar usage reset is worded from the catalogue', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'fr',
      fallbackLng: false,
      supportedLngs: ['fr', 'ru', 'ar', 'ja'],
      nonExplicitSupportedLngs: false,
      ns: ['chat'],
      defaultNS: 'chat',
      interpolation: { escapeValue: false },
      resources: {
        fr: { chat: frChat },
        ru: { chat: ruChat },
        ar: { chat: arChat },
        ja: { chat: jaChat },
      },
    });
  });

  it('names hours and minutes in French in both the title and the accessible name', async () => {
    await i18next.changeLanguage('fr');
    const button = renderMeter({ unit: 'hoursMinutes', hours: 3, minutes: 5 });

    const expected = 'Cette semaine : 30 % utilisé. Réinitialisation dans 3 h 5 min';
    expect(button.getAttribute('title')).toBe(expected);
    expect(button.getAttribute('aria-label')).toBe(expected);
  });

  it('words minutes and days in French', async () => {
    await i18next.changeLanguage('fr');
    expect(renderMeter({ unit: 'minutes', minutes: 12 }).getAttribute('title')).toContain(
      'Réinitialisation dans 12 min',
    );
    cleanup();
    expect(renderMeter({ unit: 'days', days: 2 }).getAttribute('title')).toContain(
      'Réinitialisation dans 2 jours',
    );
  });

  it('picks the plural form of the reader language for whole hours', async () => {
    await i18next.changeLanguage('ru');
    expect(renderMeter({ unit: 'hours', hours: 1 }).getAttribute('title')).toContain(
      'Сброс через 1 час',
    );
    cleanup();
    expect(renderMeter({ unit: 'hours', hours: 2 }).getAttribute('title')).toContain(
      'Сброс через 2 часа',
    );
    cleanup();
    expect(renderMeter({ unit: 'hours', hours: 5 }).getAttribute('title')).toContain(
      'Сброс через 5 часов',
    );
  });

  it('uses the joiner of the language, so Japanese has its full stop', async () => {
    await i18next.changeLanguage('ja');
    const title = renderMeter({ unit: 'minutes', minutes: 12 }).getAttribute('title');
    expect(title).toContain('。12分後にリセット');
    expect(title).not.toContain('Resets');
  });

  it('words the Arabic dual form for two days', async () => {
    await i18next.changeLanguage('ar');
    expect(renderMeter({ unit: 'days', days: 2 }).getAttribute('title')).toContain('يومين');
  });
});
