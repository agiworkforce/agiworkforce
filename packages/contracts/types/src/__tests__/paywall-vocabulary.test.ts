import { describe, expect, it } from 'vitest';
import {
  PAYWALL_FEATURE_COPY,
  normalizePaywallFeature,
  paywallLimitHeadline,
  paywallUpgradeLabel,
  type PaywallFeature,
} from '../paywall-vocabulary';

const FEATURES = Object.keys(PAYWALL_FEATURE_COPY) as PaywallFeature[];

describe('paywall vocabulary', () => {
  it('covers the paid ceilings, not just capability gates', () => {
    expect(FEATURES).toContain('rolling_capacity');
    expect(FEATURES).toContain('request_rate');
  });

  it('gives every feature an upgrade fragment that completes the sentence', () => {
    for (const feature of FEATURES) {
      const sentence = `Upgrade to Premium for ${paywallUpgradeLabel(feature)}`;
      expect(sentence).not.toMatch(/for (You|That|Upgrade)/);
      expect(paywallUpgradeLabel(feature)).not.toMatch(/^[A-Z][a-z]+ (have|are|is)\b/);
      expect(paywallUpgradeLabel(feature).endsWith('.')).toBe(false);
    }
  });

  it('gives every feature a headline that stands alone', () => {
    for (const feature of FEATURES) {
      const headline = paywallLimitHeadline(feature);
      expect(headline[0]).toBe(headline[0]?.toUpperCase());
      expect(headline.split(' ').length).toBeGreaterThan(3);
    }
  });

  it('never reuses the upgrade fragment as the standalone headline', () => {
    for (const feature of FEATURES) {
      expect(paywallLimitHeadline(feature)).not.toBe(paywallUpgradeLabel(feature));
    }
  });

  it('degrades an unknown server feature instead of blanking the card', () => {
    expect(normalizePaywallFeature('feature_from_a_newer_server')).toBe('paid_capability');
    expect(paywallUpgradeLabel('feature_from_a_newer_server')).toBe('this capability');
    expect(paywallLimitHeadline('feature_from_a_newer_server')).toBe(
      'You have reached a plan limit',
    );
  });

  it('passes through a known feature unchanged', () => {
    expect(normalizePaywallFeature('web_search')).toBe('web_search');
    expect(paywallUpgradeLabel('video_generation')).toBe('video generation');
  });

  it('sells an upgrade past the Free limit on models and features, never on more usage', () => {
    expect(paywallUpgradeLabel('token_cap')).toBe('more models and features');
    expect(paywallUpgradeLabel('token_cap')).not.toMatch(/token|usage|capacity|limit/i);
  });

  it('never states a plan window in credits', () => {
    expect(paywallUpgradeLabel('rolling_capacity')).toBe('higher usage limits');
    for (const feature of Object.keys(PAYWALL_FEATURE_COPY)) {
      expect(paywallUpgradeLabel(feature)).not.toMatch(/credit/i);
    }
  });
});
