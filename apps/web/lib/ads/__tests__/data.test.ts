import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { adCapReached } from '../caps';
import { deleteAdsData, hasAdsData, readAdControls } from '../controls';
import { recordAdEvent } from '../events';
import { readAdPreferences, updateAdPreferences } from '../preferences';
import { matchSignalsFor } from '../signals';
import { CREATIVE_ID, DECISION_ID, USER_ID, fakeDb } from './fakes';

const CAPS = { maxAdsPerDay: 3, maxAdsPerConversation: 2, minAnswersBetweenAds: 5 };

describe('adCapReached', () => {
  const state = { adsToday: 0, adsInConversation: 0, answersSinceLastAd: null };

  it('allows an ad under every cap, and the first ad of a conversation needs no spacing', () => {
    expect(adCapReached(state, CAPS)).toBeNull();
  });

  it('names the first cap reached', () => {
    expect(adCapReached({ ...state, adsToday: 3 }, CAPS)).toBe('cap_per_day');
    expect(adCapReached({ ...state, adsInConversation: 2 }, CAPS)).toBe('cap_per_conversation');
    expect(adCapReached({ ...state, answersSinceLastAd: 4 }, CAPS)).toBe('cap_spacing');
    expect(adCapReached({ ...state, answersSinceLastAd: 5 }, CAPS)).toBeNull();
    expect(adCapReached({ ...state, adsToday: 3, adsInConversation: 2 }, CAPS)).toBe('cap_per_day');
  });

  it('turns ads off for a cap of zero', () => {
    expect(adCapReached(state, { ...CAPS, maxAdsPerDay: 0 })).toBe('cap_per_day');
  });
});

describe('matchSignalsFor', () => {
  it('names what the house provider matches on, and nothing it does not use', () => {
    expect(matchSignalsFor('house')).toEqual(['current_turn', 'language']);
    expect(matchSignalsFor(null)).toEqual(['current_turn']);
  });
});

describe('recordAdEvent', () => {
  const run = async (
    outcome: { decisions: number; recorded: number },
    event: Parameters<typeof recordAdEvent>[2],
  ) => {
    const db = fakeDb([[/with decision as/, [outcome]]]);
    return { db, result: await recordAdEvent(db, USER_ID, event) };
  };

  it('is one statement that never opens a transaction', async () => {
    const { db } = await run(
      { decisions: 1, recorded: 1 },
      { decisionId: DECISION_ID, type: 'hide' },
    );

    expect(db.calls).toHaveLength(1);
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('reports recorded, duplicate and unknown', async () => {
    expect(
      (await run({ decisions: 1, recorded: 1 }, { decisionId: DECISION_ID, type: 'click' })).result,
    ).toBe('recorded');
    expect(
      (await run({ decisions: 1, recorded: 0 }, { decisionId: DECISION_ID, type: 'click' })).result,
    ).toBe('duplicate');
    expect(
      (await run({ decisions: 0, recorded: 0 }, { decisionId: DECISION_ID, type: 'click' })).result,
    ).toBe('unknown_decision');
  });

  it('keeps a report reason on a report only', async () => {
    const report = await run(
      { decisions: 1, recorded: 1 },
      { decisionId: DECISION_ID, type: 'report', reason: 'misleading' },
    );
    const impression = await run(
      { decisions: 1, recorded: 1 },
      { decisionId: DECISION_ID, type: 'impression' },
    );

    expect(report.db.calls[0]?.params).toEqual([DECISION_ID, USER_ID, 'report', 'misleading']);
    expect(impression.db.calls[0]?.params).toEqual([DECISION_ID, USER_ID, 'impression', null]);
  });

  it('writes only the events and preferences tables, and nothing else', async () => {
    const { db } = await run(
      { decisions: 1, recorded: 1 },
      { decisionId: DECISION_ID, type: 'hide' },
    );

    const sql = db.calls[0]?.sql ?? '';
    const written = [...sql.matchAll(/insert into public\.(\w+)/g)].map((match) => match[1]);
    expect(written.sort()).toEqual(['ad_events', 'ad_preferences']);
    expect(sql).not.toMatch(/web_messages|product_analytics/);
  });
});

describe('preferences', () => {
  it('reads nothing as no hidden ads and no hidden topics, and ignores a topic the contract no longer knows', async () => {
    expect(await readAdPreferences(fakeDb([[/ad_preferences/, []]]), USER_ID)).toEqual({
      hiddenAdIds: [],
      hiddenTopics: [],
    });
    expect(
      await readAdPreferences(
        fakeDb([
          [/ad_preferences/, [{ hidden_ad_ids: ['a'], hidden_topics: ['travel', 'astrology'] }]],
        ]),
        USER_ID,
      ),
    ).toEqual({ hiddenAdIds: ['a'], hiddenTopics: ['travel'] });
  });

  it.each([
    [
      { action: 'unhide_ad', adId: CREATIVE_ID } as const,
      /array_remove\(hidden_ad_ids/,
      [USER_ID, CREATIVE_ID],
    ],
    [
      { action: 'show_topic', topic: 'travel' } as const,
      /array_remove\(hidden_topics/,
      [USER_ID, 'travel'],
    ],
    [
      { action: 'hide_topic', topic: 'travel' } as const,
      /on conflict \(user_id\) do update/,
      [USER_ID, 'travel'],
    ],
  ])('applies %j as one statement', async (change, pattern, params) => {
    const db = fakeDb([[/ad_preferences/, []]]);

    await updateAdPreferences(db, USER_ID, change);

    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.sql).toMatch(pattern);
    expect(db.calls[0]?.params).toEqual(params);
  });
});

describe('controls', () => {
  it('lists history with the reason, the hidden ads and the hidden topics, from the snapshot taken when each ad was decided', async () => {
    const db = fakeDb([
      [
        /from public\.ad_decisions decision/,
        [
          {
            decision_id: DECISION_ID,
            shown_at: '2026-12-08T10:00:00.000Z',
            ad_id: CREATIVE_ID,
            advertiser: 'AGI Workforce',
            title: 'Plan your next trip',
            topic: 'travel',
            provider: 'house',
          },
          {
            decision_id: '99999999-9999-4999-8999-999999999999',
            shown_at: '2026-12-08T09:00:00.000Z',
            ad_id: CREATIVE_ID,
            advertiser: 'AGI Workforce',
            title: 'Old topic',
            topic: 'astrology',
            provider: 'house',
          },
        ],
      ],
      [
        /from public\.ad_preferences\s+where user_id/,
        [{ hidden_ad_ids: [CREATIVE_ID], hidden_topics: ['home'] }],
      ],
      [
        /from public\.ad_preferences preference/,
        [{ ad_id: CREATIVE_ID, advertiser: 'AGI Workforce', title: 'Plan your next trip' }],
      ],
    ]);

    expect(await readAdControls(db, USER_ID)).toEqual({
      history: [
        {
          decisionId: DECISION_ID,
          shownAt: '2026-12-08T10:00:00.000Z',
          ad: { id: CREATIVE_ID, advertiser: 'AGI Workforce', title: 'Plan your next trip' },
          why: { topic: 'travel', signals: ['current_turn', 'language'] },
        },
      ],
      hiddenAds: [{ id: CREATIVE_ID, advertiser: 'AGI Workforce', title: 'Plan your next trip' }],
      hiddenTopics: ['home'],
    });
  });

  it('never reads the catalogue for the history, so pausing a creative cannot remove what was shown', async () => {
    const db = fakeDb([
      [/from public\.ad_decisions decision/, []],
      [/from public\.ad_preferences\s+where user_id/, []],
      [/from public\.ad_preferences preference/, []],
    ]);

    await readAdControls(db, USER_ID);

    for (const call of db.calls) expect(call.sql).not.toContain('ad_house_creatives');
  });

  it('reports whether any of the four per-user tables holds a row', async () => {
    expect(await hasAdsData(fakeDb([[/exists/, [{ present: true }]]]), USER_ID)).toBe(true);
    expect(await hasAdsData(fakeDb([[/exists/, [{ present: false }]]]), USER_ID)).toBe(false);
    const db = fakeDb([[/exists/, [{ present: false }]]]);
    await hasAdsData(db, USER_ID);
    for (const table of ['ad_turn_facts', 'ad_decisions', 'ad_events', 'ad_preferences']) {
      expect(db.calls[0]?.sql).toContain(`public.${table}`);
    }
  });

  it('reads a missing ads table as no data, and only that error', async () => {
    const failing = (error: unknown) =>
      fakeDb([
        [
          /exists/,
          () => {
            throw error;
          },
        ],
      ]);
    const undefinedTable = Object.assign(new Error('relation "ad_decisions" does not exist'), {
      code: '42P01',
    });

    expect(await hasAdsData(failing(undefinedTable), USER_ID)).toBe(false);
    await expect(hasAdsData(failing(new Error('deadlock detected')), USER_ID)).rejects.toThrow(
      'deadlock',
    );
    await expect(
      hasAdsData(
        failing(Object.assign(new Error('relation "profiles" does not exist'), { code: '42P01' })),
        USER_ID,
      ),
    ).rejects.toThrow('profiles');
    await expect(
      hasAdsData(failing(Object.assign(new Error('syntax error'), { code: '42601' })), USER_ID),
    ).rejects.toThrow('syntax');
  });

  it('deletes the four per-user tables in one statement, with no transaction', async () => {
    const db = fakeDb([[/with events as/, [{ deleted: 7 }]]]);

    expect(await deleteAdsData(db, USER_ID)).toBe(7);

    expect(db.calls).toHaveLength(1);
    expect(db.transaction).not.toHaveBeenCalled();
    for (const table of ['ad_events', 'ad_decisions', 'ad_turn_facts', 'ad_preferences']) {
      expect(db.calls[0]?.sql).toContain(`delete from public.${table} where user_id = $1`);
    }
    expect(db.calls[0]?.sql).not.toContain('ad_house_creatives');
    expect(db.calls[0]?.sql).not.toContain('ad_metrics_daily');
  });
});
