'use client';

import type { ComponentType } from 'react';
import { useTranslation } from '@agiworkforce/ui/i18n';
import { SETTINGS_NAV_GROUPS_WEB, type SettingsNavItem } from '@agiworkforce/ui';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { settingsSectionPath } from '../lib/web-settings-sections';
import { AccountSection } from '../sections/AccountSection';
import { BillingSection } from '../sections/BillingSection';
import { PrivacySection } from '../sections/PrivacySection';
import { SecuritySection } from '../sections/SecuritySection';
import type { AccountDataSection } from './AccountDataOnlySettings';

export const EMBEDDED_ACCOUNT_SECTIONS = ['account', 'security'] as const;

function navItems(sections: readonly AccountDataSection[]): SettingsNavItem[] {
  const items = SETTINGS_NAV_GROUPS_WEB.flatMap((group) => group.items);
  return sections.flatMap((key) => items.filter((item) => item.key === key));
}

const SECTION_CONTENT: Record<AccountDataSection, ComponentType> = {
  account: AccountSection,
  security: SecuritySection,
  privacy: PrivacySection,
  billing: BillingSection,
};

const TAB_CLASS =
  'inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring';
const ACTIVE_TAB_CLASS = 'border-foreground text-foreground';
const IDLE_TAB_CLASS = 'border-transparent text-muted-foreground hover:text-foreground';

export function EmbeddedAccountPage({
  section,
  sections = EMBEDDED_ACCOUNT_SECTIONS,
}: {
  section: AccountDataSection;
  sections?: readonly AccountDataSection[];
}) {
  const { t } = useTranslation('settings');
  const Content = SECTION_CONTENT[section];

  return (
    <main
      id="main-content"
      className="min-h-[100dvh] bg-background px-gutter-compact pb-8 pt-4 text-foreground sm:px-gutter-regular pointer-coarse:[&_select]:min-h-11"
    >
      <div className="mx-auto w-full max-w-[672px]">
        <nav
          aria-label={t('modal.title', 'Settings')}
          className="mb-6 flex gap-1 overflow-x-auto border-b border-border"
        >
          {navItems(sections).map((item) => {
            const Icon = item.icon;
            const current = item.key === section;
            return (
              <PageLink
                key={item.key}
                href={settingsSectionPath(item.key as AccountDataSection)}
                aria-current={current ? 'page' : undefined}
                className={`${TAB_CLASS} ${current ? ACTIVE_TAB_CLASS : IDLE_TAB_CLASS}`}
                omitWhenEmbedded
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {t(`nav.${item.key}`, { defaultValue: item.label })}
              </PageLink>
            );
          })}
        </nav>
        <Content />
      </div>
    </main>
  );
}
