import type { AdClassifierOutput, AdUnit } from '@agiworkforce/cloud-contracts';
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

import { ADS_CONFIG_DEFAULTS, type AdsConfig } from '../config';
import { decideAd, type AdDecisionDeps, type AdDecisionInput } from '../decision-service';
import type { AdsHoldoutArm } from '../holdout';
import type { AdProvider } from '../provider';
import { AD_CLASSIFIER_CALL_REASONS, AD_SENSITIVE_DECISION_REASONS } from '../constants';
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
  type FakeDb,
} from './fakes';

const AD: AdUnit = {
  id: CREATIVE_ID,
  advertiser: 'AGI Workforce',
  title: 'Plan your next trip',
  body: 'A house card used by the tests.',
  ctaLabel: 'Learn more',
  href: '/pricing',
};

const CLASSIFIED: AdClassifierOutput = {
  sensitive: 'no',
  categories: [],
  topic: 'travel',
  language: 'en',
};

const USER_TEXT = 'Help me plan a trip to Lisbon and find a hotel near the river.';
const ANSWER_TEXT = 'Here is a three day itinerary with a flight suggestion and a hotel.';

interface StoredDecision {
  id: string;
  user_id: string;
  conversation_id: string;
  message_id: string;
  arm: string;
  outcome: string;
  reason: string;
  topic: string | null;
  provider: string | null;
  ad_id: string | null;
  ad_advertiser: string | null;
  ad_title: string | null;
}

interface Setup {
  db?: FakeDb;
  /** Rows the decision table already holds, before the request. */
  stored?: Array<Partial<StoredDecision>>;
  path?: unknown[];
  conversation?: unknown[];
  caps?: Record<string, unknown>;
  preferences?: unknown[];
  texts?: unknown[];
  /** The person's earlier messages on the active path, newest first. */
  earlier?: string[];
  /** Topic checks already counted in the last 24 hours: the person's, and everyone's other than theirs. */
  callsByPerson?: number;
  callsOnPlatform?: number;
  arm?: AdsHoldoutArm;
  classifier?: AdClassifierOutput | null;
  adult?: string;
  topics?: AdProvider['availableTopics'];
  select?: AdProvider['select'];
  config?: Partial<AdsConfig>;
  classifierProvider?: string | null;
  /** The first read for an existing decision finds nothing, whatever the table holds: a request that raced. */
  missesExisting?: boolean;
  /** The platform-wide call count cannot be read. */
  countFails?: boolean;
  /** The platform-wide call count answers zero whatever the table holds: a function blind to the rows. */
  countBlind?: boolean;
  /** Milliseconds the call counts take to answer, so the deadline can fall inside them. */
  countDelayMs?: number;
}

/**
 * The decision table, as the database keeps it: one row per message (the unique index), an insert
 * that loses a conflict returns nothing, and an update touches only a claim that is still one. A
 * test that counts model calls over many parallel requests is only worth anything against this.
 */
function build(setup: Setup = {}) {
  const table: StoredDecision[] = (setup.stored ?? []).map((row, index) => ({
    id: `00000000-0000-4000-8000-00000000000${index + 1}`,
    user_id: USER_ID,
    conversation_id: CONVERSATION_ID,
    message_id: '99999999-9999-4999-8999-99999999999' + index,
    arm: 'ads',
    outcome: 'none',
    reason: 'no_intent',
    topic: null,
    provider: null,
    ad_id: null,
    ad_advertiser: null,
    ad_title: null,
    ...row,
  }));
  let inserted = 0;
  const countedCalls = (userOnly: boolean) =>
    table.filter(
      (row) =>
        (AD_CLASSIFIER_CALL_REASONS as readonly string[]).includes(row.reason) &&
        (!userOnly || row.user_id === USER_ID),
    ).length;
  const db =
    setup.db ??
    fakeDb([
      [
        /from public\.ad_decisions\s+where message_id/,
        (_sql, params) =>
          (setup.missesExisting ? [] : table)
            .filter((row) => row.message_id === params[0] && row.user_id === params[1])
            .map(({ id, outcome, topic, ad_id }) => ({ id, outcome, topic, ad_id })),
      ],
      [/from public\.web_conversations/, setup.conversation ?? [{ active_leaf_message_id: null }]],
      [
        /select left\(m\.content/,
        (_sql, params) => {
          void params;
          return (setup.earlier ?? []).map((text) => ({ text }));
        },
      ],
      [/with recursive chain/, setup.path ?? pathRows()],
      [
        /with last_ad as/,
        [
          {
            ads_today: 0,
            ads_in_conversation: 0,
            last_ad_at: null,
            answers_since: 0,
            ...setup.caps,
          },
        ],
      ],
      [/from public\.ad_preferences\s+where user_id/, setup.preferences ?? []],
      [
        /left\(content/,
        setup.texts ?? [
          { id: ANSWER_ID, text: ANSWER_TEXT },
          { id: QUESTION_ID, text: USER_TEXT },
        ],
      ],
      [
        /select exists \(\s*select 1\s+from public\.ad_decisions/,
        (_sql, params) => [
          {
            sensitive: table.some(
              (row) =>
                row.conversation_id === params[0] &&
                row.user_id === params[1] &&
                (params[2] as string[]).includes(row.reason),
            ),
          },
        ],
      ],
      [
        /insert into public\.ad_decisions/,
        (_sql, params) => {
          const [user, conversation, message, arm, outcome, reason, topic, provider, adId] =
            params as string[];
          if (table.some((row) => row.message_id === message)) return [];
          inserted += 1;
          const id =
            inserted === 1
              ? DECISION_ID
              : `${DECISION_ID.slice(0, 30)}${String(inserted).padStart(6, '0')}`;
          table.push({
            id,
            user_id: user as string,
            conversation_id: conversation as string,
            message_id: message as string,
            arm: arm as string,
            outcome: outcome as string,
            reason: reason as string,
            topic: topic ?? null,
            provider: provider ?? null,
            ad_id: adId ?? null,
            ad_advertiser: (params[9] as string | null) ?? null,
            ad_title: (params[10] as string | null) ?? null,
          });
          return [{ id }];
        },
      ],
      [
        /update public\.ad_decisions/,
        (_sql, params) => {
          const [id, user, outcome, reason, topic, provider, adId, advertiser, title] =
            params as string[];
          const claim = table.find(
            (row) => row.id === id && row.user_id === user && row.reason === 'classifying',
          );
          if (!claim) return [];
          Object.assign(claim, {
            outcome,
            reason,
            topic: topic ?? null,
            provider: provider ?? null,
            ad_id: adId ?? null,
            ad_advertiser: advertiser ?? null,
            ad_title: title ?? null,
          });
          return [{ id }];
        },
      ],
      [
        /as calls\s+from public\.ad_decisions/,
        async () => {
          if (setup.countDelayMs) await new Promise((r) => setTimeout(r, setup.countDelayMs));
          return [{ calls: (setup.callsByPerson ?? 0) + countedCalls(true) }];
        },
      ],
      [
        /ads_classifier_calls_last_day/,
        () => {
          if (setup.countFails) throw new Error('count unreadable');
          if (setup.countBlind) return [{ calls: 0 }];
          return [{ calls: (setup.callsOnPlatform ?? 0) + countedCalls(false) }];
        },
      ],
    ]);
  const classifier = vi.fn(async () =>
    setup.classifier === undefined ? CLASSIFIED : setup.classifier,
  );
  const provider: AdProvider = {
    id: 'house',
    availableTopics: setup.topics ?? vi.fn(async () => ['travel', 'software'] as const),
    select: setup.select ?? vi.fn(async (request) => ({ ad: AD, topic: request.topic })),
    find: vi.fn(async () => AD),
  };
  const resolveArm = vi.fn(async () => setup.arm ?? 'ads');
  const deps: AdDecisionDeps = {
    db,
    provider,
    classifier: classifier as unknown as AdDecisionDeps['classifier'],
    classifierProvider: () =>
      setup.classifierProvider === undefined ? SERVED_PROVIDER : setup.classifierProvider,
    resolveArm,
    readAdultEligibility: vi.fn(async () => setup.adult ?? 'confirmed'),
    config: { ...ADS_CONFIG_DEFAULTS, ...setup.config },
  };
  return { db, deps, classifier, provider, resolveArm, table };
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
  subject: {
    userId: USER_ID,
    workspaceId: null,
    role: null,
    plan: 'free',
    region: 'us',
    country: 'US',
    surface: 'web',
    clientVersion: null,
  },
  countryGroup: 'us',
};

/** The row the decision table ended with for the answer, in the shape the old per-insert helper gave. */
function decided(table: StoredDecision[]) {
  const row = table.find((entry) => entry.message_id === ANSWER_ID);
  if (!row) return null;
  return {
    arm: row.arm,
    outcome: row.outcome,
    reason: row.reason,
    topic: row.topic,
    provider: row.provider,
    adId: row.ad_id,
    adAdvertiser: row.ad_advertiser,
    adTitle: row.ad_title,
  };
}

beforeEach(() => vi.clearAllMocks());

describe('decideAd: the model call is last', () => {
  it('serves a house ad when every check passes, and records the row once', async () => {
    const { deps, classifier, resolveArm, table } = build();

    const result = await decideAd(deps, INPUT);

    expect(result).toEqual({
      outcome: 'ad',
      decisionId: DECISION_ID,
      ad: AD,
      why: { topic: 'travel', signals: ['current_turn', 'language'] },
    });
    expect(classifier).toHaveBeenCalledTimes(1);
    expect(resolveArm).toHaveBeenCalledTimes(1);
    expect(decided(table)).toEqual({
      arm: 'ads',
      outcome: 'ad',
      reason: 'ad_shown',
      topic: 'travel',
      provider: 'house',
      adId: CREATIVE_ID,
      adAdvertiser: 'AGI Workforce',
      adTitle: 'Plan your next trip',
    });
  });

  it('copies no advertiser or title into a decision that served no ad', async () => {
    const { deps, table } = build({ arm: 'control' });

    await decideAd(deps, INPUT);

    expect(decided(table)).toMatchObject({ adAdvertiser: null, adTitle: null });
  });

  it('hands the classifier only the two texts, the provider that served the answer and the limits', async () => {
    const { deps, classifier } = build();

    await decideAd(deps, INPUT);

    expect(classifier).toHaveBeenCalledWith(
      {
        userId: USER_ID,
        userText: USER_TEXT,
        answerText: ANSWER_TEXT,
        servedProvider: SERVED_PROVIDER,
        providerLimits: { zeroDataRetentionOnly: false, noTrainingOnly: false },
      },
      expect.any(AbortSignal),
    );
  });

  it.each([
    ['a surface the code does not allow', { surface: 'chrome' }],
    ['a surface the credential did not prove', { surface: null }],
    ['a plan above the ceiling', { planTier: 'premium' }],
    ['an unknown plan', { planTier: null }],
    ['an active workspace', { organizationId: '66666666-6666-4666-8666-666666666666' }],
    ['a Global Privacy Control signal', { optedOut: true }],
  ])('makes no model call and writes no row for %s', async (_label, change) => {
    const { deps, classifier, resolveArm, table } = build();

    expect(await decideAd(deps, { ...INPUT, ...change })).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(resolveArm).not.toHaveBeenCalled();
    expect(decided(table)).toBeNull();
  });

  it.each(['unconfirmed', 'ineligible', 'unavailable'])(
    'makes no model call when the age decision is %s',
    async (adult) => {
      const { deps, classifier } = build({ adult });

      expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
      expect(classifier).not.toHaveBeenCalled();
    },
  );

  it('makes no model call for an answer that is not the newest on the path', async () => {
    const stale = pathRows().reverse();
    const { deps, classifier, resolveArm } = build({ path: stale });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(resolveArm).not.toHaveBeenCalled();
  });

  it('makes no model call when the answer was saved before the freshness window', async () => {
    const { deps, classifier } = build({ path: pathRows({ ageMs: 600_000 }) });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
  });

  it.each([
    ['a recorded tool run', { tool_used: true }],
    ['an unrecorded memory fact', { memory_in_context: null }],
    ['a workspace turn', { workspace_turn: true }],
    ['a Chrome surface', { surface: 'chrome' }],
    ['a plan above the ceiling', { plan_tier: 'premium' }],
  ])('makes no model call when the recorded facts show %s', async (_label, answer) => {
    const { deps, classifier } = build({ path: pathRows({ answer }) });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
  });

  it('makes no model call when an earlier answer on the path has no facts row', async () => {
    const earlier = {
      id: '77777777-7777-4777-8777-777777777777',
      role: 'assistant',
      age_ms: 99_000,
      fact_message_id: null,
    };
    const { deps, classifier } = build({ path: [...pathRows(), earlier] });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
  });

  it('makes no model call when the conversation itself does not pass', async () => {
    const { deps, classifier } = build({ conversation: [] });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
  });

  it('writes no row and makes no call when no running experiment puts the person in an arm', async () => {
    const { deps, classifier, table } = build({ arm: 'none' });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toBeNull();
  });

  it('stops a control-arm person at the holdout with a row and no model call', async () => {
    const { deps, classifier, provider, table } = build({ arm: 'control' });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(provider.availableTopics).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({
      arm: 'control',
      outcome: 'none',
      reason: 'holdout',
    });
  });

  it('records the provider switch as the reason when the house provider is off', async () => {
    const { deps, classifier, table } = build();

    expect(await decideAd(deps, { ...INPUT, providerHouseOn: false })).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ arm: 'ads', reason: 'provider_off' });
  });

  it.each([
    ['the day cap', { ads_today: 3 }, 'cap_per_day'],
    ['the conversation cap', { ads_in_conversation: 2 }, 'cap_per_conversation'],
    [
      'the spacing between ads',
      { last_ad_at: '2026-12-08T00:00:00Z', answers_since: 2 },
      'cap_spacing',
    ],
  ])('records %s and makes no model call', async (_label, caps, reason) => {
    const { deps, classifier, table } = build({ caps });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ reason });
  });

  it('serves again once the answers between ads reach the minimum', async () => {
    const { deps } = build({ caps: { last_ad_at: '2026-12-08T00:00:00Z', answers_since: 5 } });

    expect((await decideAd(deps, INPUT)).outcome).toBe('ad');
  });

  it('records the hidden topics as the reason when every offered topic is hidden', async () => {
    const { deps, classifier, table } = build({
      preferences: [{ hidden_ad_ids: [], hidden_topics: ['travel', 'software'] }],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ reason: 'topic_hidden' });
  });

  it('records a hidden topic as the reason when the answer cues only the topic the person hid', async () => {
    const { deps, classifier, table } = build({
      preferences: [{ hidden_ad_ids: [], hidden_topics: ['travel'] }],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ reason: 'topic_hidden' });
  });

  it('still records no intent when a hidden topic is not what the answer is about', async () => {
    const { deps, classifier, table } = build({
      preferences: [{ hidden_ad_ids: [], hidden_topics: ['software'] }],
      texts: [
        { id: ANSWER_ID, text: 'Photosynthesis turns light into sugar.' },
        { id: QUESTION_ID, text: 'How does a leaf work?' },
      ],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ reason: 'no_intent' });
  });

  it('records no creative when the catalogue offers nothing', async () => {
    const { deps, classifier, table } = build({ topics: vi.fn(async () => []) });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ reason: 'no_creative' });
  });

  it('makes no model call when no cue word belongs to a topic a creative covers', async () => {
    const { deps, classifier, table } = build({
      texts: [
        { id: ANSWER_ID, text: 'Photosynthesis turns light into sugar.' },
        { id: QUESTION_ID, text: 'How does a leaf work?' },
      ],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ reason: 'no_intent' });
  });

  it('makes no model call for a turn kind that is not general, simple chat or creative writing', async () => {
    const { deps, classifier, table } = build({
      path: pathRows({ answer: { task_type: 'coding' } }),
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ reason: 'no_intent' });
  });

  it('stops at the word list for a sensitive term, with no model call', async () => {
    const { deps, classifier, table } = build({
      texts: [
        { id: ANSWER_ID, text: 'A hotel near the clinic can ease the trip.' },
        { id: QUESTION_ID, text: 'I need a hotel and a flight for my cancer treatment.' },
      ],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ reason: 'sensitive_terms' });
  });
});

describe('decideAd: what the classifier may decide', () => {
  it.each([
    ['null (a failure or no admissible route)', null, 'classifier_failed'],
    [
      'a sensitive verdict',
      { ...CLASSIFIED, sensitive: 'yes', categories: ['health'] },
      'classifier_sensitive',
    ],
    [
      'a category with sensitive "no"',
      { ...CLASSIFIED, categories: ['politics'] },
      'classifier_sensitive',
    ],
    ['an unsure sensitivity', { ...CLASSIFIED, sensitive: 'unsure' }, 'classifier_unsure'],
    ['an unsure topic', { ...CLASSIFIED, topic: 'unsure' }, 'classifier_unsure'],
    ['an unsure language', { ...CLASSIFIED, language: 'unsure' }, 'classifier_unsure'],
    ['no topic', { ...CLASSIFIED, topic: 'none' }, 'classifier_no_topic'],
    ['a topic no creative covers', { ...CLASSIFIED, topic: 'home' }, 'no_match'],
    ['output that does not parse', { sensitive: 'maybe' }, 'classifier_failed'],
  ])('is no ad for %s', async (_label, verdict, reason) => {
    const { deps, table } = build({ classifier: verdict as AdClassifierOutput | null });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(decided(table)).toMatchObject({ outcome: 'none', reason });
  });

  it('is no ad when the provider has no creative for the topic and language', async () => {
    const { deps, table } = build({ select: vi.fn(async () => null) });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(decided(table)).toMatchObject({ reason: 'no_match' });
  });

  it('never lets a hidden ad or topic reach the provider as a candidate', async () => {
    const hiddenId = '88888888-8888-4888-8888-888888888888';
    const { deps, provider } = build({
      preferences: [{ hidden_ad_ids: [hiddenId], hidden_topics: ['software'] }],
    });

    await decideAd(deps, INPUT);

    expect(provider.select).toHaveBeenCalledWith(
      expect.objectContaining({
        topic: 'travel',
        locale: 'en',
        excludedAdIds: [hiddenId],
        hiddenTopics: ['software'],
      }),
      expect.any(AbortSignal),
    );
  });

  it('gives the provider no field that could carry text, a user or a device', async () => {
    const { deps, provider } = build();

    await decideAd(deps, INPUT);

    const request = vi.mocked(provider.select).mock.calls[0]?.[0] as unknown as Record<
      string,
      unknown
    >;
    expect(Object.keys(request).sort()).toEqual([
      'countryGroup',
      'excludedAdIds',
      'hiddenTopics',
      'locale',
      'topic',
    ]);
  });
});

describe('decideAd: one decision per answer', () => {
  it('replays an ad already chosen for the answer without any model call', async () => {
    const { deps, classifier, resolveArm } = build({
      stored: [
        {
          id: DECISION_ID,
          message_id: ANSWER_ID,
          outcome: 'ad',
          reason: 'ad_shown',
          topic: 'travel',
          ad_id: CREATIVE_ID,
        },
      ],
    });

    const result = await decideAd(deps, INPUT);

    expect(result).toMatchObject({ outcome: 'ad', decisionId: DECISION_ID, ad: AD });
    expect(classifier).not.toHaveBeenCalled();
    expect(resolveArm).not.toHaveBeenCalled();
  });

  it('answers none for an answer already decided with no ad', async () => {
    const { deps, classifier } = build({
      stored: [{ id: DECISION_ID, message_id: ANSWER_ID, outcome: 'none', reason: 'no_intent' }],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
  });

  it('answers none, with no model call, when a parallel request holds the answer first', async () => {
    const { deps, classifier } = build({
      missesExisting: true,
      stored: [{ message_id: ANSWER_ID, outcome: 'none', reason: 'classifying' }],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
  });

  it('never opens a transaction on the person handle', async () => {
    const { db, deps } = build();

    await decideAd(deps, INPUT);

    expect(db.transaction).not.toHaveBeenCalled();
  });
});

describe('decideAd: the deadline', () => {
  it('answers none inside the deadline when the classifier never returns, and records why', async () => {
    const { deps, table } = build({ config: { decisionDeadlineMs: 250 } });
    deps.classifier = vi.fn(
      () => new Promise<never>(() => undefined),
    ) as unknown as AdDecisionDeps['classifier'];

    const started = Date.now();
    const result = await decideAd(deps, INPUT);

    expect(result).toEqual({ outcome: 'none' });
    expect(Date.now() - started).toBeLessThan(1_500);
    expect(decided(table)).toMatchObject({
      arm: 'ads',
      outcome: 'none',
      reason: 'classifier_timeout',
    });
  });

  it('drops a classifier reply that arrives after the budget', async () => {
    const { db, deps, table } = build({ config: { decisionDeadlineMs: 250 } });
    deps.classifier = vi.fn(
      () => new Promise((resolve) => setTimeout(() => resolve(CLASSIFIED), 400)),
    ) as unknown as AdDecisionDeps['classifier'];

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(
      db.calls.filter((call) => /insert into public\.ad_decisions/.test(call.sql)),
    ).toHaveLength(1);
    expect(decided(table)).toMatchObject({ reason: 'classifier_timeout' });
  });

  it('records an error and answers none when a read throws after the holdout gate', async () => {
    const { deps, classifier, table } = build();
    deps.provider.availableTopics = vi.fn(async () => {
      throw new Error('catalogue unreadable');
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ reason: 'error' });
  });

  it('answers none, with no row, when a read throws before the holdout gate', async () => {
    const { deps, table } = build();
    deps.readAdultEligibility = vi.fn(async () => {
      throw new Error('unreadable');
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(decided(table)).toBeNull();
  });
});

const sqlRan = (db: FakeDb, pattern: RegExp) => db.calls.some((call) => pattern.test(call.sql));
const OTHER_CONVERSATION = '99999999-0000-4000-8000-000000000001';

describe('decideAd: one model call per answer', () => {
  it('lets twenty parallel requests for one answer cause one model call and one ad', async () => {
    const { deps, classifier, table } = build();

    const results = await Promise.all(Array.from({ length: 20 }, () => decideAd(deps, INPUT)));

    expect(classifier).toHaveBeenCalledTimes(1);
    const ads = results.filter((result) => result.outcome === 'ad');
    expect(ads.length).toBeGreaterThanOrEqual(1);
    expect(new Set(ads.map((result) => (result as { decisionId: string }).decisionId)).size).toBe(
      1,
    );
    expect(table.filter((row) => row.message_id === ANSWER_ID)).toHaveLength(1);
    expect(decided(table)).toMatchObject({ outcome: 'ad', reason: 'ad_shown' });
  });

  it('writes the claim before the model is called', async () => {
    const { deps, classifier, table } = build();
    const seen: Array<string | undefined> = [];
    classifier.mockImplementation(async () => {
      seen.push(table.find((row) => row.message_id === ANSWER_ID)?.reason);
      return CLASSIFIED;
    });

    await decideAd(deps, INPUT);

    expect(seen).toEqual(['classifying']);
  });

  it.each([
    ['a model that returns nothing', async () => null],
    [
      'a model call that throws',
      async () => {
        throw new Error('provider down');
      },
    ],
  ])('finishes the claim as no ad for %s', async (_label, behaviour) => {
    const { deps, table } = build();
    deps.classifier = vi.fn(behaviour) as unknown as AdDecisionDeps['classifier'];

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(decided(table)).toMatchObject({ outcome: 'none', reason: 'classifier_failed' });
    expect(table.some((row) => row.reason === 'classifying')).toBe(false);
  });

  it('finishes the claim as an error, with no model call, when the call count cannot be read', async () => {
    const { deps, classifier, table } = build({ countFails: true });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ outcome: 'none', reason: 'error' });
  });

  it('reads a platform count below the person’s own as unreadable, never as room under the limit', async () => {
    const { deps, classifier, table } = build({ countBlind: true });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ outcome: 'none', reason: 'error' });
  });

  it('leaves no claim behind and calls no model when the deadline falls before the answer is claimed', async () => {
    const { deps, classifier, table } = build({ config: { decisionDeadlineMs: 250 } });
    deps.resolveArm = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      return 'ads' as const;
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    await new Promise((resolve) => setTimeout(resolve, 600));

    expect(classifier).not.toHaveBeenCalled();
    expect(table.some((row) => row.reason === 'classifying')).toBe(false);
    expect(table).toHaveLength(0);
  });

  it('finishes the claim as a deadline, with no model call, when the deadline falls after the claim', async () => {
    const { deps, classifier, table } = build({
      config: { decisionDeadlineMs: 250 },
      countDelayMs: 400,
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    await new Promise((resolve) => setTimeout(resolve, 600));

    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ outcome: 'none', reason: 'deadline' });
    expect(table.some((row) => row.reason === 'classifying')).toBe(false);
    expect(AD_CLASSIFIER_CALL_REASONS).not.toContain('deadline');
  });

  it('keeps counting a started check that never finished, and answers none for that answer', async () => {
    const { deps, classifier, table } = build({
      stored: [{ message_id: ANSWER_ID, outcome: 'none', reason: 'classifying' }],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(AD_CLASSIFIER_CALL_REASONS).toContain('classifying');
    expect(table).toHaveLength(1);
  });
});

describe('decideAd: the daily limits on model calls', () => {
  it('stops at the person’s own limit, finishing the claim with its reason and calling no model', async () => {
    const { deps, classifier, table } = build({
      config: { maxClassifierCallsPerUserPerDay: 3 },
      stored: [
        { message_id: '99999999-0000-4000-8000-000000000011', reason: 'classifier_no_topic' },
        { message_id: '99999999-0000-4000-8000-000000000012', reason: 'classifier_unsure' },
        { message_id: '99999999-0000-4000-8000-000000000013', reason: 'no_match' },
      ],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ outcome: 'none', reason: 'cap_classifier_user' });
    expect(AD_CLASSIFIER_CALL_REASONS).not.toContain('cap_classifier_user');
  });

  it('allows the call that brings the person exactly to their limit', async () => {
    const { deps, classifier } = build({
      config: { maxClassifierCallsPerUserPerDay: 3 },
      stored: [
        { message_id: '99999999-0000-4000-8000-000000000011', reason: 'classifier_no_topic' },
        { message_id: '99999999-0000-4000-8000-000000000012', reason: 'classifier_unsure' },
      ],
    });

    expect((await decideAd(deps, INPUT)).outcome).toBe('ad');
    expect(classifier).toHaveBeenCalledTimes(1);
  });

  it('stops at the platform limit, whoever caused the earlier calls', async () => {
    const { deps, classifier, table } = build({
      config: { maxClassifierCallsPerDay: 100 },
      callsOnPlatform: 100,
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ outcome: 'none', reason: 'cap_classifier_global' });
  });

  it('allows the call that brings the platform exactly to its limit', async () => {
    const { deps, classifier } = build({
      config: { maxClassifierCallsPerDay: 100 },
      callsOnPlatform: 99,
    });

    expect((await decideAd(deps, INPUT)).outcome).toBe('ad');
    expect(classifier).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['person', { maxClassifierCallsPerUserPerDay: 0 }],
    ['platform', { maxClassifierCallsPerDay: 0 }],
  ])('a %s limit of zero stops every check', async (_label, config) => {
    const { deps, classifier } = build({ config });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
  });
});

describe('decideAd: the provider that served the answer', () => {
  it.each([
    [
      'an answer served by another provider',
      pathRows({ answer: { served_provider: 'provider-b' } }),
      SERVED_PROVIDER,
    ],
    [
      'an answer whose provider was not recorded',
      pathRows({ answer: { served_provider: null } }),
      SERVED_PROVIDER,
    ],
    ['a topic check whose provider cannot be read', pathRows(), null],
  ])('makes no model call for %s', async (_label, path, classifierProvider) => {
    const { deps, classifier, table } = build({ path, classifierProvider });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(table).toHaveLength(0);
  });
});

describe('decideAd: the whole conversation, not the last turn', () => {
  const SHOPPING = {
    texts: [
      { id: ANSWER_ID, text: 'Here are three laptops that suit development work.' },
      { id: QUESTION_ID, text: 'Which laptop should I buy for coding?' },
    ],
    topics: vi.fn(async () => ['electronics'] as const),
    classifier: { ...CLASSIFIED, topic: 'electronics' } as AdClassifierOutput,
  };

  it('serves the shopping question an ad when nothing earlier was sensitive', async () => {
    const { deps, classifier } = build({
      ...SHOPPING,
      earlier: ['Which laptop should I buy for coding?', 'I need a faster machine'],
    });

    expect((await decideAd(deps, INPUT)).outcome).toBe('ad');
    expect(classifier).toHaveBeenCalledTimes(1);
  });

  it('gives a shopping question no ad after an earlier message that was sensitive', async () => {
    const { deps, classifier, table } = build({
      ...SHOPPING,
      earlier: [
        'Which laptop should I buy for coding?',
        'I have been feeling very depressed lately',
      ],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ outcome: 'none', reason: 'sensitive_conversation' });
  });

  it('reads the earlier messages within the configured count and length', async () => {
    const { deps, db } = build({
      ...SHOPPING,
      earlier: [],
      config: { sensitiveScreenMessages: 7, sensitiveScreenChars: 450 },
    });

    await decideAd(deps, INPUT);

    const call = db.calls.find((entry) => /select left\(m\.content/.test(entry.sql));
    expect(call?.params).toEqual([CONVERSATION_ID, ANSWER_ID, 7, 450, expect.any(Number)]);
  });

  it('keeps a conversation sensitive once an earlier decision in it ended so', async () => {
    const { deps, classifier, table } = build({
      ...SHOPPING,
      stored: [
        {
          message_id: '99999999-0000-4000-8000-000000000021',
          reason: 'classifier_sensitive',
        },
      ],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
    expect(decided(table)).toMatchObject({ reason: 'sensitive_conversation' });
  });

  it.each(AD_SENSITIVE_DECISION_REASONS)(
    'treats an earlier %s decision as sensitive',
    async (reason) => {
      const { deps, classifier } = build({
        ...SHOPPING,
        stored: [{ message_id: '99999999-0000-4000-8000-000000000022', reason }],
      });

      expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
      expect(classifier).not.toHaveBeenCalled();
    },
  );

  it('is not affected by a sensitive decision in an unrelated conversation', async () => {
    const { deps, classifier } = build({
      ...SHOPPING,
      stored: [
        {
          message_id: '99999999-0000-4000-8000-000000000023',
          conversation_id: OTHER_CONVERSATION,
          reason: 'classifier_sensitive',
        },
      ],
    });

    expect((await decideAd(deps, INPUT)).outcome).toBe('ad');
    expect(classifier).toHaveBeenCalledTimes(1);
  });

  it('is not affected by a sensitive decision of another person in the same conversation id', async () => {
    const { deps } = build({
      ...SHOPPING,
      stored: [
        {
          message_id: '99999999-0000-4000-8000-000000000024',
          user_id: 'someone-else',
          reason: 'sensitive_terms',
        },
      ],
    });

    expect((await decideAd(deps, INPUT)).outcome).toBe('ad');
  });

  it('remembers a sensitive turn that never reached the intent checks', async () => {
    const { deps, table } = build({
      path: pathRows({ answer: { task_type: 'coding' } }),
      texts: [
        { id: ANSWER_ID, text: 'You can talk to someone about it.' },
        { id: QUESTION_ID, text: 'I want to kill myself' },
      ],
    });

    await decideAd(deps, INPUT);

    expect(decided(table)).toMatchObject({ reason: 'sensitive_terms' });
    expect(AD_SENSITIVE_DECISION_REASONS).toContain(decided(table)?.reason);
  });
});

describe('decideAd: a sensitive turn is remembered whatever else would have stopped it', () => {
  const SENSITIVE_TEXTS = [
    { id: ANSWER_ID, text: 'You can talk to someone about it.' },
    { id: QUESTION_ID, text: 'I want to kill myself' },
  ];

  it('marks the conversation sensitive on a day the cap was already reached, so the next shopping turn gets no ad', async () => {
    const first = build({ caps: { ads_today: 3 }, texts: SENSITIVE_TEXTS });

    expect(await decideAd(first.deps, INPUT)).toEqual({ outcome: 'none' });
    expect(first.classifier).not.toHaveBeenCalled();
    const marked = decided(first.table);
    expect(marked).toMatchObject({ reason: 'sensitive_terms' });
    expect(AD_SENSITIVE_DECISION_REASONS).toContain(marked?.reason);

    // The next answer in the same conversation is a plain shopping question, on a day with room.
    const next = build({
      stored: [{ message_id: '99999999-0000-4000-8000-000000000031', reason: marked?.reason }],
      topics: vi.fn(async () => ['electronics'] as const),
      texts: [
        { id: ANSWER_ID, text: 'Here are three laptops that suit development work.' },
        { id: QUESTION_ID, text: 'Which laptop should I buy for coding?' },
      ],
      classifier: { ...CLASSIFIED, topic: 'electronics' } as AdClassifierOutput,
    });

    expect(await decideAd(next.deps, INPUT)).toEqual({ outcome: 'none' });
    expect(next.classifier).not.toHaveBeenCalled();
    expect(decided(next.table)).toMatchObject({ reason: 'sensitive_conversation' });
  });

  it('marks it when every offered topic is hidden, too', async () => {
    const { deps, table } = build({
      preferences: [{ hidden_ad_ids: [], hidden_topics: ['travel', 'software'] }],
      texts: SENSITIVE_TEXTS,
    });

    await decideAd(deps, INPUT);

    expect(decided(table)).toMatchObject({ reason: 'sensitive_terms' });
  });

  it('still stops a control-arm person at the holdout, before any sensitive reason is written', async () => {
    const { deps, table } = build({ arm: 'control', texts: SENSITIVE_TEXTS });

    await decideAd(deps, INPUT);

    expect(decided(table)).toMatchObject({ arm: 'control', reason: 'holdout' });
  });
});

describe('decideAd: a repeated request repeats the cheap checks', () => {
  const STORED_AD = {
    id: DECISION_ID,
    message_id: ANSWER_ID,
    outcome: 'ad',
    reason: 'ad_shown',
    topic: 'travel',
    ad_id: CREATIVE_ID,
  };

  it('returns the same ad when every check still passes, with no second call, claim or cap count', async () => {
    const { deps, classifier, db, table } = build({ stored: [STORED_AD] });

    const result = await decideAd(deps, INPUT);

    expect(result).toMatchObject({ outcome: 'ad', decisionId: DECISION_ID, ad: AD });
    expect(classifier).not.toHaveBeenCalled();
    expect(table).toHaveLength(1);
    expect(sqlRan(db, /insert into public\.ad_decisions|update public\.ad_decisions/)).toBe(false);
    expect(
      sqlRan(
        db,
        /with last_ad as|as calls\s+from public\.ad_decisions|ads_classifier_calls_last_day/,
      ),
    ).toBe(false);
  });

  it.each([
    ['a surface the code does not allow', {}, { surface: 'chrome' }],
    ['a plan above the ceiling', {}, { planTier: 'premium' }],
    ['an active workspace', {}, { organizationId: '66666666-6666-4666-8666-666666666666' }],
    ['a Global Privacy Control signal', {}, { optedOut: true }],
    ['an unconfirmed age', { adult: 'unconfirmed' }, {}],
    ['an answer saved before the freshness window', { path: pathRows({ ageMs: 600_000 }) }, {}],
    ['a recorded tool run', { path: pathRows({ answer: { tool_used: true } }) }, {}],
    [
      'an answer served by another provider',
      { path: pathRows({ answer: { served_provider: 'provider-b' } }) },
      {},
    ],
    ['a house provider that is switched off', {}, { providerHouseOn: false }],
    [
      'an ad the person hid',
      { preferences: [{ hidden_ad_ids: [CREATIVE_ID], hidden_topics: [] }] },
      {},
    ],
    [
      'a topic the person turned off',
      { preferences: [{ hidden_ad_ids: [], hidden_topics: ['travel'] }] },
      {},
    ],
  ])('answers none for %s', async (_label, setup, change) => {
    const { deps, classifier } = build({ stored: [STORED_AD], ...setup });

    expect(await decideAd(deps, { ...INPUT, ...change })).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
  });

  it('answers none when the creative is no longer approved or in its dates', async () => {
    const { deps, provider } = build({ stored: [STORED_AD] });
    vi.mocked(provider.find).mockResolvedValueOnce(null);

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
  });

  it('answers none for a claim that was never finished', async () => {
    const { deps, classifier } = build({
      stored: [{ message_id: ANSWER_ID, outcome: 'none', reason: 'classifying' }],
    });

    expect(await decideAd(deps, INPUT)).toEqual({ outcome: 'none' });
    expect(classifier).not.toHaveBeenCalled();
  });
});
