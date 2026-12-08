import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { AdsControls } from '@/features/ads/AdsControls';
import { resolveAdsControlsAccess } from '@/features/ads/controls-access';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Ads controls',
  robots: { index: false, follow: false },
};

/**
 * Not found unless ads are on for the person, or they still hold ads rows
 * (then history and delete only). It is reached from the sponsored card's menu
 * and is deliberately not in the settings navigation.
 */
export default async function AdsControlsPage() {
  const access = await resolveAdsControlsAccess();
  if (!access) notFound();
  return <AdsControls initial={access.controls} adsOn={access.adsOn} />;
}
