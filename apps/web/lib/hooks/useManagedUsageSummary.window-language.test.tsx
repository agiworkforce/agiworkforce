import { cleanup, render, screen } from '@testing-library/react';
import i18next from 'i18next';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { resources } from '@agiworkforce/i18n/resources';
import { Sidebar } from '@agiworkforce/ui';

import { describeUsageWindow } from './useManagedUsageSummary';

afterEach(() => {
  cleanup();
});

describe('the usage window name a host hands the sidebar', () => {
  beforeAll(async () => {
    await i18next.init({
      lng: 'fr',
      fallbackLng: false,
      supportedLngs: ['fr'],
      nonExplicitSupportedLngs: false,
      ns: ['chat'],
      defaultNS: 'chat',
      interpolation: { escapeValue: false },
      resources: { fr: { chat: resources.fr.chat } },
    });
  });

  it('is shown in French for a French reader, with the English name only as the fallback', async () => {
    await i18next.changeLanguage('fr');
    const window = describeUsageWindow({ bucket: 'weekly', percentUsed: 30, resetAt: null });
    expect(window.bucket).toBe('weekly');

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
        budgetWindow={window.bucket}
        budgetWindowLabel={window.windowLabel}
      />,
    );

    const label = screen.getByTestId('sidebar-usage-ring').closest('button')!.getAttribute('aria-label');
    expect(label).toBe('Cette semaine : 30 % utilisé');
    expect(label).not.toContain(window.windowLabel);
  });

  it('carries the reset as parts, so the tooltip and accessible name are French too', async () => {
    await i18next.changeLanguage('fr');
    const now = Date.parse('2026-08-21T12:00:00.000Z');
    const window = describeUsageWindow(
      {
        bucket: 'weekly',
        percentUsed: 30,
        resetAt: new Date(now + 3 * 3_600_000 + 5 * 60_000).toISOString(),
      },
      now,
    );
    expect(window.resetLabel).toEqual({ unit: 'hoursMinutes', hours: 3, minutes: 5 });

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
        budgetWindow={window.bucket}
        budgetWindowLabel={window.windowLabel}
        budgetResetLabel={window.resetLabel}
      />,
    );

    const button = screen.getByTestId('sidebar-usage-ring').closest('button');
    expect(button?.getAttribute('aria-label')).toBe(
      'Cette semaine : 30 % utilisé. Réinitialisation dans 3 h 5 min',
    );
    expect(button?.getAttribute('aria-label')).not.toContain('Resets');
  });
});
