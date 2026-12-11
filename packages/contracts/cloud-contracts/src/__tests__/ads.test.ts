import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import {
  AD_LANGUAGES,
  AD_REPORT_REASONS,
  AD_SENSITIVE_CATEGORIES,
  AD_TOPICS,
  ADS_CANDIDATE_PLAN_TIERS,
  ADS_CONTROLS_DATA_PATH,
  ADS_CONTROLS_PATH,
  ADS_DECISION_PATH,
  ADS_EVENTS_PATH,
  ADS_SURFACES,
  AdClassifierOutputSchema,
  AdControlsResponseSchema,
  AdControlsUpdateSchema,
  AdDecisionRequestSchema,
  AdDecisionResponseSchema,
  AdEventRequestSchema,
  AdSameOriginPathSchema,
  adPathReachesApi,
  AdUnitSchema,
} from '../ads';

const CONVERSATION_ID = '3f2b8c1e-5d4a-4b7e-9c1a-2e6f8a0b1c3d';
const MESSAGE_ID = '8a1d4f6b-2c3e-4a5b-8d7c-9e0f1a2b3c4d';
const DECISION_ID = 'c7e9a1b3-4d5f-4a6b-9c8d-0e1f2a3b4c5d';

const AD = {
  id: 'house-notes-1',
  advertiser: 'AGI Workforce',
  title: 'Draft faster with templates',
  body: 'Start from a template and keep your notes in one place.',
  ctaLabel: 'Learn more',
  href: '/templates',
};

const CLASSIFIER_OK = {
  sensitive: 'no',
  categories: [],
  topic: 'productivity',
  language: 'en',
};

describe('closed sets', () => {
  it('limits the surfaces to web and desktop', () => {
    expect([...ADS_SURFACES]).toEqual(['web', 'desktop']);
  });

  it('takes the candidate plans from the billing catalogue', () => {
    expect([...ADS_CANDIDATE_PLAN_TIERS]).toEqual([
      BILLING_PLAN_PRICING.free.id,
      BILLING_PLAN_PRICING.basic.id,
    ]);
  });

  it('keeps every closed list free of duplicates', () => {
    for (const list of [
      ADS_SURFACES,
      ADS_CANDIDATE_PLAN_TIERS,
      AD_SENSITIVE_CATEGORIES,
      AD_TOPICS,
      AD_REPORT_REASONS,
      AD_LANGUAGES,
    ]) {
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it('never offers a sensitive category as a commercial topic', () => {
    const topics: readonly string[] = AD_TOPICS;
    for (const category of AD_SENSITIVE_CATEGORIES) {
      expect(topics).not.toContain(category);
    }
  });

  it('matches the interface languages the product ships', () => {
    const source = readFileSync(
      fileURLToPath(new URL('../../../../ui/i18n/src/languages.ts', import.meta.url)),
      'utf8',
    );
    const codes = [...source.matchAll(/\{ code: '([a-z]{2})', name:/g)].map((match) => match[1]);
    expect([...AD_LANGUAGES].sort()).toEqual([...codes].sort());
  });
});

describe('route paths', () => {
  it('sit under /api/ads', () => {
    expect(ADS_DECISION_PATH).toBe('/api/ads/decision');
    expect(ADS_EVENTS_PATH).toBe('/api/ads/events');
    expect(ADS_CONTROLS_PATH).toBe('/api/ads/controls');
    expect(ADS_CONTROLS_DATA_PATH).toBe('/api/ads/controls/data');
  });
});

describe('same-origin paths', () => {
  it.each(['/', '/templates', '/images/ad.png', '/a/b?x=1#top', '/path%2Fencoded'])(
    'accepts %s',
    (value) => {
      expect(AdSameOriginPathSchema.safeParse(value).success).toBe(true);
    },
  );

  it.each([
    ['an absolute URL', 'https://example.com/a'],
    ['an insecure absolute URL', 'http://example.com/a'],
    ['a protocol-relative URL', '//example.com/a'],
    ['a backslash host', '/\\example.com'],
    ['a backslash path', '/a\\b'],
    ['a script scheme', 'javascript:alert(1)'],
    ['a data scheme', 'data:text/html,x'],
    ['a relative path with no slash', 'templates'],
    ['a tab hiding a protocol-relative URL', '/\t/example.com'],
    ['a newline hiding a protocol-relative URL', '/\n/example.com'],
    ['a space', '/a b'],
    ['a null byte', '/a\u0000b'],
    ['an empty string', ''],
    ['an overlong path', `/${'a'.repeat(2048)}`],
  ])('rejects %s', (_label, value) => {
    expect(AdSameOriginPathSchema.safeParse(value).success).toBe(false);
  });
});

/**
 * One table for every layer that holds the rule: the contract here, the operator's write
 * validation (it parses with the same schema) and the checks of migration 0469, which the live
 * ads SQL test runs over this same file against a real database.
 */
const AD_PATH_CASES = JSON.parse(
  readFileSync(fileURLToPath(new URL('./ads-path-cases.json', import.meta.url)), 'utf8'),
) as ReadonlyArray<readonly [string, boolean]>;

describe('same-origin paths that reach the API', () => {
  it.each(AD_PATH_CASES)('%s is accepted: %s', (value, accepted) => {
    expect(AdSameOriginPathSchema.safeParse(value).success).toBe(accepted);
    expect(adPathReachesApi(value)).toBe(!accepted);
  });

  it('refuses an API link in an ad unit’s link and in its image', () => {
    for (const bad of ['/api/auth/signout', '/x/../api/me']) {
      expect(AdUnitSchema.safeParse({ ...AD, href: bad }).success).toBe(false);
      expect(AdUnitSchema.safeParse({ ...AD, imageUrl: bad }).success).toBe(false);
    }
  });
});

describe('AdDecisionRequestSchema', () => {
  it('accepts a conversation and message ID', () => {
    const request = { conversationId: CONVERSATION_ID, messageId: MESSAGE_ID };
    expect(AdDecisionRequestSchema.parse(request)).toEqual(request);
  });

  it('rejects an unknown key, a missing key and a non-UUID', () => {
    expect(
      AdDecisionRequestSchema.safeParse({
        conversationId: CONVERSATION_ID,
        messageId: MESSAGE_ID,
        text: 'what the user typed',
      }).success,
    ).toBe(false);
    expect(AdDecisionRequestSchema.safeParse({ conversationId: CONVERSATION_ID }).success).toBe(
      false,
    );
    expect(
      AdDecisionRequestSchema.safeParse({ conversationId: 'abc', messageId: MESSAGE_ID }).success,
    ).toBe(false);
  });
});

describe('AdUnitSchema', () => {
  it('accepts an ad with and without an image', () => {
    expect(AdUnitSchema.parse(AD)).toEqual(AD);
    expect(AdUnitSchema.parse({ ...AD, imageUrl: '/ads/notes.png' }).imageUrl).toBe(
      '/ads/notes.png',
    );
  });

  it('rejects an absolute or protocol-relative href or imageUrl', () => {
    for (const href of ['https://example.com/x', '//example.com/x']) {
      expect(AdUnitSchema.safeParse({ ...AD, href }).success).toBe(false);
      expect(AdUnitSchema.safeParse({ ...AD, imageUrl: href }).success).toBe(false);
    }
  });

  it('rejects an unknown key', () => {
    expect(AdUnitSchema.safeParse({ ...AD, trackingPixel: '/p.gif' }).success).toBe(false);
  });

  it('rejects blank or overlong text and an unsafe ID', () => {
    expect(AdUnitSchema.safeParse({ ...AD, title: '   ' }).success).toBe(false);
    expect(AdUnitSchema.safeParse({ ...AD, body: 'x'.repeat(301) }).success).toBe(false);
    expect(AdUnitSchema.safeParse({ ...AD, ctaLabel: 'x'.repeat(41) }).success).toBe(false);
    expect(AdUnitSchema.safeParse({ ...AD, id: 'has space' }).success).toBe(false);
    expect(AdUnitSchema.safeParse({ ...AD, advertiser: undefined }).success).toBe(false);
  });
});

describe('AdDecisionResponseSchema', () => {
  const ad = {
    outcome: 'ad',
    decisionId: DECISION_ID,
    ad: AD,
    why: { topic: 'productivity', signals: ['current_turn', 'language'] },
  };

  it('accepts an ad decision and a bare none', () => {
    expect(AdDecisionResponseSchema.parse(ad)).toEqual(ad);
    expect(AdDecisionResponseSchema.parse({ outcome: 'none' })).toEqual({ outcome: 'none' });
  });

  it('never carries a reason for none', () => {
    expect(
      AdDecisionResponseSchema.safeParse({ outcome: 'none', reason: 'sensitive' }).success,
    ).toBe(false);
    expect(AdDecisionResponseSchema.safeParse({ outcome: 'none', topic: 'travel' }).success).toBe(
      false,
    );
  });

  it('rejects an ad with no creative, no why, an unknown topic or an unknown key', () => {
    expect(AdDecisionResponseSchema.safeParse({ ...ad, ad: undefined }).success).toBe(false);
    expect(AdDecisionResponseSchema.safeParse({ ...ad, why: undefined }).success).toBe(false);
    expect(
      AdDecisionResponseSchema.safeParse({ ...ad, why: { topic: 'gambling', signals: ['region'] } })
        .success,
    ).toBe(false);
    expect(
      AdDecisionResponseSchema.safeParse({ ...ad, why: { topic: 'travel', signals: [] } }).success,
    ).toBe(false);
    expect(
      AdDecisionResponseSchema.safeParse({ ...ad, why: { topic: 'travel', signals: ['history'] } })
        .success,
    ).toBe(false);
    expect(AdDecisionResponseSchema.safeParse({ ...ad, extra: true }).success).toBe(false);
    expect(
      AdDecisionResponseSchema.safeParse({ ...ad, ad: { ...AD, href: 'https://example.com' } })
        .success,
    ).toBe(false);
  });

  it('rejects an unknown outcome', () => {
    expect(AdDecisionResponseSchema.safeParse({ outcome: 'maybe' }).success).toBe(false);
  });
});

describe('AdEventRequestSchema', () => {
  it.each(['impression', 'click', 'hide'])('accepts a %s', (type) => {
    expect(AdEventRequestSchema.safeParse({ decisionId: DECISION_ID, type }).success).toBe(true);
  });

  it('accepts a report with or without a reason from the closed list', () => {
    expect(
      AdEventRequestSchema.safeParse({ decisionId: DECISION_ID, type: 'report' }).success,
    ).toBe(true);
    for (const reason of AD_REPORT_REASONS) {
      expect(
        AdEventRequestSchema.safeParse({ decisionId: DECISION_ID, type: 'report', reason }).success,
      ).toBe(true);
    }
  });

  it('rejects a reason outside the list, and a reason on any other type', () => {
    expect(
      AdEventRequestSchema.safeParse({ decisionId: DECISION_ID, type: 'report', reason: 'dislike' })
        .success,
    ).toBe(false);
    expect(
      AdEventRequestSchema.safeParse({ decisionId: DECISION_ID, type: 'click', reason: 'other' })
        .success,
    ).toBe(false);
  });

  it('rejects an unknown type, a non-UUID decision and an unknown key', () => {
    expect(AdEventRequestSchema.safeParse({ decisionId: DECISION_ID, type: 'view' }).success).toBe(
      false,
    );
    expect(AdEventRequestSchema.safeParse({ decisionId: 'abc', type: 'click' }).success).toBe(
      false,
    );
    expect(
      AdEventRequestSchema.safeParse({ decisionId: DECISION_ID, type: 'click', at: 1 }).success,
    ).toBe(false);
  });
});

describe('AdControlsResponseSchema', () => {
  const controls = {
    history: [
      {
        decisionId: DECISION_ID,
        shownAt: '2026-12-08T10:00:00.000Z',
        ad: { id: AD.id, advertiser: AD.advertiser, title: AD.title },
        why: { topic: 'productivity', signals: ['current_turn'] },
      },
    ],
    hiddenAds: [{ id: AD.id, advertiser: AD.advertiser, title: AD.title }],
    hiddenTopics: ['travel'],
  };

  it('accepts history, hidden ads and hidden topics, including empty ones', () => {
    expect(AdControlsResponseSchema.parse(controls)).toEqual(controls);
    expect(
      AdControlsResponseSchema.safeParse({ history: [], hiddenAds: [], hiddenTopics: [] }).success,
    ).toBe(true);
  });

  it('rejects an unknown key at any level and an unknown topic', () => {
    expect(AdControlsResponseSchema.safeParse({ ...controls, userId: 'u1' }).success).toBe(false);
    expect(
      AdControlsResponseSchema.safeParse({
        ...controls,
        history: [{ ...controls.history[0], conversationId: CONVERSATION_ID }],
      }).success,
    ).toBe(false);
    expect(
      AdControlsResponseSchema.safeParse({
        ...controls,
        hiddenAds: [{ ...controls.hiddenAds[0], href: '/x' }],
      }).success,
    ).toBe(false);
    expect(
      AdControlsResponseSchema.safeParse({ ...controls, hiddenTopics: ['health'] }).success,
    ).toBe(false);
  });
});

describe('AdControlsUpdateSchema', () => {
  it('accepts unhide, hide topic and show topic', () => {
    for (const update of [
      { action: 'unhide_ad', adId: AD.id },
      { action: 'hide_topic', topic: 'travel' },
      { action: 'show_topic', topic: 'home' },
    ]) {
      expect(AdControlsUpdateSchema.parse(update)).toEqual(update);
    }
  });

  it('rejects an unknown action, topic or key, and a mismatched payload', () => {
    expect(AdControlsUpdateSchema.safeParse({ action: 'delete_all' }).success).toBe(false);
    expect(AdControlsUpdateSchema.safeParse({ action: 'hide_topic', topic: 'none' }).success).toBe(
      false,
    );
    expect(AdControlsUpdateSchema.safeParse({ action: 'hide_topic', adId: AD.id }).success).toBe(
      false,
    );
    expect(
      AdControlsUpdateSchema.safeParse({ action: 'unhide_ad', adId: AD.id, topic: 'travel' })
        .success,
    ).toBe(false);
  });
});

describe('AdClassifierOutputSchema', () => {
  it('accepts a clean commercial result', () => {
    expect(AdClassifierOutputSchema.parse(CLASSIFIER_OK)).toEqual(CLASSIFIER_OK);
  });

  it('accepts a sensitive result with its categories', () => {
    const output = {
      sensitive: 'yes',
      categories: ['mental_health', 'crisis'],
      topic: 'none',
      language: 'es',
    };
    expect(AdClassifierOutputSchema.parse(output)).toEqual(output);
  });

  it('parses unsure in every field, so the caller can turn it into no ad', () => {
    const output = { sensitive: 'unsure', categories: [], topic: 'unsure', language: 'unsure' };
    expect(AdClassifierOutputSchema.parse(output)).toEqual(output);
  });

  it('rejects a value outside the closed sets', () => {
    for (const bad of [
      { ...CLASSIFIER_OK, sensitive: 'maybe' },
      { ...CLASSIFIER_OK, sensitive: true },
      { ...CLASSIFIER_OK, categories: ['gambling'] },
      { ...CLASSIFIER_OK, topic: 'cryptocurrency' },
      { ...CLASSIFIER_OK, language: 'xx' },
      { ...CLASSIFIER_OK, language: 'EN' },
    ]) {
      expect(AdClassifierOutputSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('rejects an unknown key, a missing key and text instead of an object', () => {
    expect(AdClassifierOutputSchema.safeParse({ ...CLASSIFIER_OK, ad: 'buy now' }).success).toBe(
      false,
    );
    expect(
      AdClassifierOutputSchema.safeParse({ sensitive: 'no', categories: [], topic: 'travel' })
        .success,
    ).toBe(false);
    expect(AdClassifierOutputSchema.safeParse('{"sensitive":"no"}').success).toBe(false);
  });
});
