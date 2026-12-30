import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  MOBILE_RELEASE_STATE,
  MOBILE_STORE_IDS,
  getStoreDistribution,
  isStoreDistributionVerified,
  isStorePublished,
  storeDisplayName,
  storeDisplayNameOf,
  storeListingUrl,
  storeListingUrlOf,
  storeSubscriptionManagementUrl,
  storeSubscriptionManagementUrlOf,
  type StoreDistributionRecord,
} from '@/src/features/release-state';

const mobileRoot = join(__dirname, '..');
const repoRoot = join(mobileRoot, '..', '..');

function mobileReleaseTags(): string[] {
  const stdout = execFileSync('git', ['tag', '--list', 'v-mobile-*'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  return stdout.split('\n').filter((line) => line.trim().length > 0);
}

const webMarketingConstants = readFileSync(
  join(repoRoot, 'apps', 'web', 'lib', 'surface-status.ts'),
  'utf8',
);

function webComingSoonLabel(): string {
  const match = webMarketingConstants.match(/export const COMING_SOON_LABEL = '([^']+)'/);
  if (!match?.[1]) throw new Error('apps/web/lib/surface-status.ts has no COMING_SOON_LABEL');
  return match[1];
}

function webMobileStatus(): string {
  const surfaceStatus = webMarketingConstants.match(
    /export const SURFACE_STATUS = \{([\s\S]*?)\} as const;/,
  )?.[1];
  if (!surfaceStatus) throw new Error('apps/web/lib/surface-status.ts has no SURFACE_STATUS');
  const mobile = surfaceStatus.match(/\bmobile:\s*([^,\n]+)/)?.[1]?.trim();
  if (!mobile) throw new Error('SURFACE_STATUS has no mobile entry');
  return mobile === 'COMING_SOON_LABEL' ? webComingSoonLabel() : mobile.replace(/^'|'$/g, '');
}

function publishedRecord(
  overrides: Partial<StoreDistributionRecord> = {},
): StoreDistributionRecord {
  return {
    store: 'apple',
    status: 'published',
    productionId: 'com.agiworkforce.app',
    listingId: '1234567890',
    listingUrl: 'https://apps.apple.com/us/app/agi/id1234567890',
    subscriptionManagementUrl: 'https://apps.apple.com/account/subscriptions',
    evidence: 'synthetic record for the published branch',
    ...overrides,
  };
}

describe('mobile release-state registry', () => {
  it('does not claim a release the repository has no tag for', () => {
    // The tag starts the store checks and builds, so it exists before anything is released.
    const unreleased = { released: false };
    expect(MOBILE_RELEASE_STATE).toMatchObject(mobileReleaseTags().length > 0 ? {} : unreleased);
  });

  it('counts as released exactly when a store has published it', () => {
    expect(MOBILE_RELEASE_STATE.released).toBe(MOBILE_STORE_IDS.some(isStorePublished));
  });

  it('states the same availability the website states', () => {
    const websiteSaysUnreleased = webMobileStatus() === webComingSoonLabel();
    expect({
      website: webMobileStatus(),
      mobileReleased: MOBILE_RELEASE_STATE.released,
    }).toMatchObject({ mobileReleased: !websiteSaysUnreleased });
    expect(MOBILE_RELEASE_STATE.statusLabel).toBe(webComingSoonLabel());
  });

  it('records the ids the app actually builds as', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const appConfig = require('../app.config.js') as {
      expo: { ios?: { bundleIdentifier?: string }; android?: { package?: string } };
    };
    expect(getStoreDistribution('apple').productionId).toBe(appConfig.expo.ios?.bundleIdentifier);
    expect(getStoreDistribution('google').productionId).toBe(appConfig.expo.android?.package);
  });

  it.each(MOBILE_STORE_IDS)('exposes no store surface for %s while it is unpublished', (store) => {
    const record = getStoreDistribution(store);
    expect(record.status).toBe('unpublished');
    expect(record.listingId).toBeNull();
    expect(record.listingUrl).toBeNull();
    expect(record.subscriptionManagementUrl).toBeNull();
    expect(isStorePublished(store)).toBe(false);
    expect(storeDisplayName(store)).toBeNull();
    expect(storeListingUrl(store)).toBeNull();
    expect(storeSubscriptionManagementUrl(store)).toBeNull();
    expect(record.evidence.length).toBeGreaterThan(0);
  });
});

describe('release-state accessors fail closed', () => {
  it('treats a published status without a verified listing id as unpublished', () => {
    const optimistic = publishedRecord({ listingId: null });
    expect(isStoreDistributionVerified(optimistic)).toBe(false);
    expect(storeDisplayNameOf(optimistic)).toBeNull();
    expect(storeListingUrlOf(optimistic)).toBeNull();
    expect(storeSubscriptionManagementUrlOf(optimistic)).toBeNull();
  });

  it('refuses a listing URL that does not name the verified listing', () => {
    expect(
      storeListingUrlOf(publishedRecord({ listingUrl: 'https://apps.apple.com/us/app/id999' })),
    ).toBeNull();
    expect(
      storeListingUrlOf(publishedRecord({ listingUrl: 'http://apps.apple.com/id1234567890' })),
    ).toBeNull();
  });

  it('serves the store name and URLs once the listing is verified', () => {
    const verified = publishedRecord();
    expect(isStoreDistributionVerified(verified)).toBe(true);
    expect(storeDisplayNameOf(verified)).toBe('the Apple App Store');
    expect(storeListingUrlOf(verified)).toBe('https://apps.apple.com/us/app/agi/id1234567890');
    expect(storeSubscriptionManagementUrlOf(verified)).toBe(
      'https://apps.apple.com/account/subscriptions',
    );
    expect(storeDisplayNameOf(publishedRecord({ store: 'google' }))).toBe('Google Play');
  });
});
