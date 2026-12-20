'use client';

import { use } from 'react';
import { notFound } from 'next/navigation';

import { SettingsModalRedirect } from '@/features/settings/components/SettingsModalRedirect';
import { isSettingsNavKey } from '@agiworkforce/ui';

import {
  WEB_SETTINGS_FALLBACK_SECTION,
  isWebSettingsSection,
} from '@/features/settings/lib/web-settings-sections';

/**
 * A section that exists in the product but not on this surface opens Settings
 * on its first section, like a link to any pane that is not here. A name that
 * is no section anywhere is the not-found page.
 */
export default function SettingsSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = use(params);
  if (!isSettingsNavKey(section)) notFound();
  return (
    <SettingsModalRedirect
      section={isWebSettingsSection(section) ? section : WEB_SETTINGS_FALLBACK_SECTION}
    />
  );
}
