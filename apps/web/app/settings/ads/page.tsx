import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';

import { AdsControls } from '@/features/ads/AdsControls';
import { resolveAdsControlsAccess } from '@/features/ads/controls-access';
import { appPageMetadata } from '@/features/chat/lib/conversation-document-title';

export const dynamic = 'force-dynamic';

const adsControlsAccess = cache(resolveAdsControlsAccess);

/** The title names the page only for a person who can open it; a not-found answer keeps the site title. */
export async function generateMetadata(): Promise<Metadata> {
  const robots = { index: false, follow: false };
  return (await adsControlsAccess()) ? { ...appPageMetadata('Ads controls'), robots } : { robots };
}

/**
 * Not found unless ads are on for the person, or they still hold ads rows
 * (then history and delete only). It is reached from the sponsored card's menu
 * and is deliberately not in the settings navigation.
 */
export default async function AdsControlsPage() {
  const access = await adsControlsAccess();
  if (!access) notFound();
  return <AdsControls initial={access.controls} adsOn={access.adsOn} />;
}
