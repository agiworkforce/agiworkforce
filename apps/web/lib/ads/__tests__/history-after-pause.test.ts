import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
type ClassifierModule = typeof import('../classifier');
vi.mock('../classifier', async (importOriginal) => ({
  ...(await importOriginal<ClassifierModule>()),
  ADS_CLASSIFIER_HARD_INPUT_CHARS: 8_000,
}));

import type { AdUnit } from '@agiworkforce/cloud-contracts';

import { ADS_CONFIG_DEFAULTS } from '../config';
import { readAdControls } from '../controls';
import { decideAd, type AdDecisionDeps, type AdDecisionInput } from '../decision-service';
import type { AdProvider } from '../provider';
import {
  ANSWER_ID,
  CONVERSATION_ID,
  CREATIVE_ID,
  DECISION_ID,
  QUESTION_ID,
  SERVED_PROVIDER,
  USER_ID,
  fakeDb,
  pathRows,
} from './fakes';

const AD: AdUnit = {
  id: CREATIVE_ID,
  advertiser: 'AGI Workforce',
  title: 'Plan your next trip',
  body: 'A house card.',
  ctaLabel: 'Learn more',
  href: '/pricing',
};

/**
 * A catalogue that can be paused, and an ad_decisions table that keeps what an
 * insert wrote, so the history is read from the same row the decision wrote.
 */
function world() {
  const catalogue = { paused: false };
  const stored: Array<Record<string, unknown>> = [];
  const db = fakeDb([
    [/from public\.ad_decisions\s+where message_id/, () => []],
    [/from public\.web_conversations/, [{ active_leaf_message_id: null }]],
    [/select left\(m\.content/, []],
    [/with recursive chain/, pathRows()],
    [/select exists \(\s*select 1\s+from public\.ad_decisions/, [{ sensitive: false }]],
    [/as calls\s+from public\.ad_decisions/, [{ calls: 0 }]],
    [/ads_classifier_calls_last_day/, [{ calls: 0 }]],
    [
      /with last_ad as/,
      [{ ads_today: 0, ads_in_conversation: 0, last_ad_at: null, answers_since: 0 }],
    ],
    [/from public\.ad_preferences\s+where user_id/, []],
    [
      /left\(content/,
      [
        { id: ANSWER_ID, text: 'Here is an itinerary with a flight and a hotel.' },
        { id: QUESTION_ID, text: 'Plan a trip to Lisbon and find a hotel.' },
      ],
    ],
    // The claim is the decision's first row, and finishing it writes what the person saw.
    [/insert into public\.ad_decisions/, () => [{ id: DECISION_ID }]],
    [
      /update public\.ad_decisions/,
      (_sql, p) => {
        stored.push({
          decision_id: DECISION_ID,
          shown_at: '2026-12-08T10:00:00.000Z',
          topic: p[4],
          provider: p[5],
          ad_id: p[6],
          advertiser: p[7],
          title: p[8],
        });
        return [{ id: DECISION_ID }];
      },
    ],
    // The history and the hidden list read ad_decisions only. A read of the
    // catalogue would find nothing once it is paused, so it is not routed here.
    [/from public\.ad_decisions decision/, () => stored],
    [/from public\.ad_preferences preference/, () => []],
  ]);
  const provider: AdProvider = {
    id: 'house',
    availableTopics: async () => (catalogue.paused ? [] : ['travel']),
    select: async (request) => (catalogue.paused ? null : { ad: AD, topic: request.topic }),
    find: async () => (catalogue.paused ? null : AD),
  };
  return { db, provider, catalogue };
}

const INPUT: AdDecisionInput = {
  userId: USER_ID,
  conversationId: CONVERSATION_ID,
  messageId: ANSWER_ID,
  surface: 'web',
  planTier: 'free',
  organizationId: null,
  optedOut: false,
  providerHouseOn: true,
  subject: { userId: USER_ID } as AdDecisionInput['subject'],
  countryGroup: null,
};

beforeEach(() => vi.clearAllMocks());

describe('the ads history after a creative is paused', () => {
  it('still lists the ad the person was shown, by what they saw', async () => {
    const { db, provider, catalogue } = world();
    const deps: AdDecisionDeps = {
      db,
      provider,
      classifier: vi.fn(async () => ({
        sensitive: 'no',
        categories: [],
        topic: 'travel',
        language: 'en',
      })) as unknown as AdDecisionDeps['classifier'],
      classifierProviders: () => new Set([SERVED_PROVIDER]),
      resolveArm: async () => 'ads',
      readAdultEligibility: async () => 'confirmed',
      config: ADS_CONFIG_DEFAULTS,
    };

    expect((await decideAd(deps, INPUT)).outcome).toBe('ad');
    catalogue.paused = true;

    const controls = await readAdControls(db, USER_ID);

    expect(controls.history).toEqual([
      {
        decisionId: DECISION_ID,
        shownAt: '2026-12-08T10:00:00.000Z',
        ad: { id: CREATIVE_ID, advertiser: 'AGI Workforce', title: 'Plan your next trip' },
        why: { topic: 'travel', signals: ['current_turn', 'language'] },
      },
    ]);
  });
});
