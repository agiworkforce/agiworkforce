// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { getProviderQualification, providerTransportQualified } from '@agiworkforce/model-registry';
import { getProviderOffering } from '@agiworkforce/types';
import { loadFreePools } from '@/lib/server/free-pools';
import { loadFreeQuotaPolicy } from '@/lib/server/free-quota-catalogue';
import { freeQuotaFixtureNow, servableFreeQuotaOfferings } from '@/test/free-quota-fixtures';
import { credentialSha256, decideFreeQuotaOffering } from './free-quota-authorization';

const API_KEY = 'fixture-provider-key';
const inventory = loadFreePools().inventory!;
const NOW = freeQuotaFixtureNow(inventory);

/**
 * The free models list dials its provider on AGI's key outside route admission, so
 * the registry's hold on that transport has to be read on this path too. These run
 * against the real registry: lifting the hold there, or removing the check, fails them.
 */
describe('a free allowance on a transport the registry holds', () => {
  const held = [
    ...new Set(
      inventory.entries
        .map((entry) => getProviderOffering(entry.offeringKey)?.provider)
        .filter((provider): provider is string => Boolean(provider))
        .filter((provider) => !providerTransportQualified(provider)),
    ),
  ];

  it('is the case for the provider the free models list dials today', () => {
    expect(held.length).toBeGreaterThan(0);
    for (const provider of held) {
      expect(getProviderQualification(provider)?.status, provider).not.toBe('qualified');
    }
  });

  it('is never ready, even with every other gate passed', () => {
    const entries = inventory.entries.filter((entry) => {
      const provider = getProviderOffering(entry.offeringKey)?.provider;
      return provider !== undefined && held.includes(provider);
    });
    expect(entries.length).toBeGreaterThan(0);
    let checked = 0;
    for (const entry of entries) {
      const decision = decideFreeQuotaOffering({
        entry: { ...entry, quotaOnlyObserved: true },
        offering: getProviderOffering(entry.offeringKey) ?? null,
        policy: loadFreeQuotaPolicy(),
        nowMs: NOW,
        apiKey: API_KEY,
        mediaServed: true,
        termsReviewed: true,
        state: {
          attestation: {
            sourceUrl: 'https://home.qwencloud.com/benefits',
            checkedAtMs: NOW,
            credentialSha256: credentialSha256(API_KEY),
            quotaOnlyOfferings: 'all',
            attestedBy: 'fixture-operator',
          },
          suspendedAtMs: null,
          holds: new Map(),
          used: new Map(),
        },
      });
      expect(decision.status, entry.offeringKey).not.toBe('ready');
      if (
        decision.status === 'expired' ||
        (decision.status === 'unavailable' && decision.reason === 'not_integrated')
      ) {
        continue;
      }
      expect(decision, entry.offeringKey).toEqual({
        status: 'unavailable',
        reason: 'transport_held',
      });
      checked += 1;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('leaves nothing on that transport for a Free chat to be served', () => {
    const servable = servableFreeQuotaOfferings(inventory, { apiKey: API_KEY, nowMs: NOW });
    expect(servable.filter(({ offering }) => held.includes(offering.provider))).toEqual([]);
  });
});
