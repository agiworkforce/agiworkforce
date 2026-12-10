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

    const label = screen.getByTestId('sidebar-usage-label').textContent;
    expect(label).toBe('Cette semaine : 30 % utilisé');
    expect(label).not.toContain(window.windowLabel);
  });
});
