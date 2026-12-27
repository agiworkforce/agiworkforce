import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isSettingsNavKey } from '@agiworkforce/ui/settings-nav';

import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';
import { SettingsModalRedirect } from '@/features/settings/components/SettingsModalRedirect';
import {
  WEB_SETTINGS_FALLBACK_SECTION,
  isWebSettingsSection,
} from '@/features/settings/lib/web-settings-sections';

interface Props {
  params: Promise<{ section: string }>;
}

async function readSection({ params }: Props) {
  const { section } = await params;
  if (!isSettingsNavKey(section)) notFound();
  return section;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  await readSection(props);
  return appPageMetadata('Settings');
}

/**
 * A section that exists in the product but not on this surface opens Settings
 * on its first section, like a link to any pane that is not here. A name that
 * is no section anywhere is the not-found page.
 */
export default async function SettingsSectionPage(props: Props) {
  const section = await readSection(props);
  return (
    <SettingsModalRedirect
      section={isWebSettingsSection(section) ? section : WEB_SETTINGS_FALLBACK_SECTION}
    />
  );
}
