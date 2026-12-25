import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AdClassifierOutput, AdUnit } from '@agiworkforce/cloud-contracts';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
type LoggerModule = typeof import('@/lib/logger');
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

import { readClassifierCallState } from '../caps';
import { ADS_CONFIG_DEFAULTS } from '../config';
import { hasAdsData } from '../controls';
import { decideAd, type AdDecisionDeps, type AdDecisionInput } from '../decision-service';
import { evaluateAdEligibility } from '../eligibility';
import { isMissingRelation } from '../missing-relation';
import type { AdProvider } from '../provider';

/**
 * The SQL the ads module relies on, run on a real database with the ads migration applied and the
 * app's own role and row security. The unit suites answer from a double that never runs SQL, so a
 * statement that is wrong there is wrong here only. Skipped unless `AGI_TEST_LIVE_ADS=1` and
 * `AGI_LIVE_DATABASE_URL` name a throwaway database (never one that holds real data);
 * `AGI_LIVE_ABSENT_DATABASE_URL` names one with no ads tables, for the deploy-order cases.
 */
const url = process.env['AGI_LIVE_DATABASE_URL'];
const absentUrl = process.env['AGI_LIVE_ABSENT_DATABASE_URL'];
const live = process.env['AGI_TEST_LIVE_ADS'] === '1' && Boolean(url);
const describeLive = live ? describe : describe.skip;

const PROVIDER = 'live-provider';
const MESSAGES = 'Help me plan a trip to Lisbon and find a hotel near the river.';
const ANSWER = 'Here is a three day itinerary with a flight suggestion and a hotel.';
const CLASSIFIED: AdClassifierOutput = {
  sensitive: 'no',
  categories: [],
  topic: 'travel',
  language: 'en',
};
const AD: AdUnit = {
  id: randomUUID(),
  advertiser: 'House',
  title: 'Plan your next trip',
  body: 'A house card used by the live test.',
  ctaLabel: 'Learn more',
  href: '/pricing',
};

/** The owner connection: seeds rows and reads them back past row security. */
let owner: PostgresDatabaseAdapter;
let absent: PostgresDatabaseAdapter | null = null;
let asRls: PostgresDatabaseAdapter;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/**
 * A handle bound to one person the way the routes bind it: the adapter's own row-security scope,
 * which switches to the app's role and sets the person as the subject for each statement. The
 * token is made here and never leaves this file, so the unverified-subject opt-in is the test's.
 */
function personDb(userId: string): DatabaseAdapter {
  return asRls.withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`);
}

const query = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  owner.query<T>(sql, params);

interface Seeded {
  userId: string;
  conversationId: string;
  answerId: string;
  questionId: string;
}

async function seedUser(userId: string): Promise<void> {
  await query('insert into public.profiles (id) values ($1) on conflict do nothing', [userId]);
}

async function seedFacts(messageId: string, conversationId: string, userId: string) {
  await query(
    `insert into public.ad_turn_facts
       (message_id, user_id, conversation_id, surface, plan_tier, task_type, served_provider,
        workspace_turn, temporary_chat, work_mode, agent_turn, cloud_host, research_mode, cloud_run,
        tool_used, sources_cited, google_user_data, untrusted_context, attachments_present,
        large_file_turn, project_sources_present, health_space, memory_in_context, memory_cited,
        past_chats_cited, sensitive_context, zero_data_retention_only, no_training_only)
     values ($1, $2, $3, 'web', 'free', 'general', $4, false, false, false, false, false, false,
             false, false, false, false, false, false, false, false, false, false, false, false,
             false, false, false)`,
    [messageId, userId, conversationId, PROVIDER],
  );
}

/** One question and its answer, the answer saved just now with a clean facts row. */
async function seedTurn(userId = `live-${randomUUID()}`): Promise<Seeded> {
  await seedUser(userId);
  const conversationId = randomUUID();
  const questionId = randomUUID();
  const answerId = randomUUID();
  await query('insert into public.web_conversations (id, user_id) values ($1, $2)', [
    conversationId,
    userId,
  ]);
  await query(
    `insert into public.web_messages (id, conversation_id, parent_id, role, content, created_at)
     values ($1, $2, null, 'user', $3, now() - interval '5 seconds'),
            ($4, $2, $1, 'assistant', $5, now() - interval '2 seconds')`,
    [questionId, conversationId, MESSAGES, answerId, ANSWER],
  );
  await query('update public.web_conversations set active_leaf_message_id = $2 where id = $1', [
    conversationId,
    answerId,
  ]);
  await seedFacts(answerId, conversationId, userId);
  return { userId, conversationId, answerId, questionId };
}

/** A chain of `length` alternating messages ending in an answer, every answer with a clean facts row. */
async function seedChain(length: number): Promise<Seeded> {
  const userId = `live-${randomUUID()}`;
  await seedUser(userId);
  const conversationId = randomUUID();
  await query('insert into public.web_conversations (id, user_id) values ($1, $2)', [
    conversationId,
    userId,
  ]);
  const ids = Array.from({ length }, () => randomUUID());
  await query(
    `insert into public.web_messages (id, conversation_id, parent_id, role, content, created_at)
     select ids.id, $2::uuid,
            lag(ids.id) over (order by ids.n),
            case when ids.n % 2 = 1 then 'user' else 'assistant' end,
            'message ' || ids.n,
            now() - make_interval(secs => ($3::int - ids.n))
       from unnest($1::uuid[]) with ordinality as ids(id, n)`,
    [ids, conversationId, length],
  );
  const leaf = ids[length - 1] as string;
  await query('update public.web_conversations set active_leaf_message_id = $2 where id = $1', [
    conversationId,
    leaf,
  ]);
  await query(
    `insert into public.ad_turn_facts
       (message_id, user_id, conversation_id, surface, plan_tier, task_type, served_provider,
        workspace_turn, temporary_chat, work_mode, agent_turn, cloud_host, research_mode, cloud_run,
        tool_used, sources_cited, google_user_data, untrusted_context, attachments_present,
        large_file_turn, project_sources_present, health_space, memory_in_context, memory_cited,
        past_chats_cited, sensitive_context, zero_data_retention_only, no_training_only)
     select m.id, $2, $1, 'web', 'free', 'general', $3, false, false, false, false, false, false,
            false, false, false, false, false, false, false, false, false, false, false, false,
            false, false, false
       from public.web_messages m
      where m.conversation_id = $1 and m.role = 'assistant'`,
    [conversationId, userId, PROVIDER],
  );
  return { userId, conversationId, answerId: leaf, questionId: ids[length - 2] as string };
}

function eligibility(seed: Seeded) {
  return evaluateAdEligibility(personDb(seed.userId), {
    userId: seed.userId,
    conversationId: seed.conversationId,
    messageId: seed.answerId,
    freshnessMs: 120_000,
    classifierProviders: new Set([PROVIDER]),
  });
}

function decisionDeps(seed: Seeded, over: Partial<AdDecisionDeps> = {}) {
  const classifier = vi.fn(async () => CLASSIFIED);
  const provider: AdProvider = {
    id: 'house',
    availableTopics: async () => ['travel'],
    select: async (request) => ({ ad: AD, topic: request.topic }),
    find: async () => AD,
  };
  const deps: AdDecisionDeps = {
    db: personDb(seed.userId),
    provider,
    classifier: classifier as unknown as AdDecisionDeps['classifier'],
    classifierProviders: () => new Set([PROVIDER]),
    resolveArm: async () => 'ads',
    readAdultEligibility: async () => 'confirmed',
    config: { ...ADS_CONFIG_DEFAULTS },
    ...over,
  };
  const input: AdDecisionInput = {
    userId: seed.userId,
    conversationId: seed.conversationId,
    messageId: seed.answerId,
    surface: 'web',
    planTier: 'free',
    organizationId: null,
    optedOut: false,
    providerHouseOn: true,
    subject: {
      userId: seed.userId,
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
  return { deps, input, classifier };
}

async function rowsFor(messageId: string) {
  return query<{ reason: string; outcome: string }>(
    'select reason, outcome from public.ad_decisions where message_id = $1',
    [messageId],
  );
}

beforeAll(() => {
  if (!live) return;
  owner = new PostgresDatabaseAdapter({ connectionString: url as string, poolSize: 30 });
  asRls = new PostgresDatabaseAdapter({
    connectionString: url as string,
    poolSize: 30,
    unsafeAllowUnverifiedJwtSubject: true,
  });
  if (absentUrl) {
    absent = new PostgresDatabaseAdapter({ connectionString: absentUrl, poolSize: 2 });
  }
});

afterAll(async () => {
  if (!live) return;
  await owner.dispose();
  await asRls.dispose();
  await absent?.dispose();
});

describeLive('the active path, on a real database', () => {
  it('accepts a path that is whole and inside the limit', async () => {
    expect(await eligibility(await seedChain(600))).toMatchObject({ eligible: true });
  });

  it('refuses a path of more than 1000 messages as too long', async () => {
    expect(await eligibility(await seedChain(1005))).toEqual({
      eligible: false,
      reason: 'path_too_long',
    });
  });

  it('accepts a path of exactly 1000 messages', async () => {
    expect(await eligibility(await seedChain(1000))).toMatchObject({ eligible: true });
  });

  it('refuses a path whose walk meets a soft-deleted ancestor before the first message', async () => {
    const seed = await seedChain(10);
    const [middle] = await query<{ id: string }>(
      `select id from public.web_messages where conversation_id = $1 order by created_at limit 1 offset 4`,
      [seed.conversationId],
    );
    await query('update public.web_messages set deleted_at = now() where id = $1', [middle?.id]);

    expect(await eligibility(seed)).toEqual({ eligible: false, reason: 'path_broken' });
  });

  it('refuses an answer served by another provider than the topic check, or by none recorded', async () => {
    const seed = await seedTurn();
    expect(
      await evaluateAdEligibility(personDb(seed.userId), {
        userId: seed.userId,
        conversationId: seed.conversationId,
        messageId: seed.answerId,
        freshnessMs: 120_000,
        classifierProviders: new Set(['another-provider']),
      }),
    ).toEqual({ eligible: false, reason: 'provider_different' });
    await query('update public.ad_turn_facts set served_provider = null where message_id = $1', [
      seed.answerId,
    ]);
    expect(await eligibility(seed)).toEqual({ eligible: false, reason: 'provider_unknown' });
  });
});

describeLive('one decision per answer, on a real database', () => {
  it('lets twenty parallel requests for one answer cause one model call', async () => {
    const seed = await seedTurn();
    const { deps, input, classifier } = decisionDeps(seed);

    const results = await Promise.all(Array.from({ length: 20 }, () => decideAd(deps, input)));

    expect(classifier).toHaveBeenCalledTimes(1);
    // A request that arrives after the winner finished is a repeat: it gets the same card back.
    const ads = results.filter((result) => result.outcome === 'ad');
    expect(ads.length).toBeGreaterThanOrEqual(1);
    expect(new Set(ads.map((result) => (result as { decisionId: string }).decisionId)).size).toBe(
      1,
    );
    expect(await rowsFor(seed.answerId)).toEqual([{ reason: 'ad_shown', outcome: 'ad' }]);
  });

  it('finishes a claim whose model call failed as no ad, leaving no claim behind', async () => {
    const seed = await seedTurn();
    const { deps, input } = decisionDeps(seed);
    deps.classifier = vi.fn(async () => {
      throw new Error('provider down');
    }) as unknown as AdDecisionDeps['classifier'];

    expect(await decideAd(deps, input)).toEqual({ outcome: 'none' });
    expect(await rowsFor(seed.answerId)).toEqual([
      { reason: 'classifier_failed', outcome: 'none' },
    ]);
  });

  it('repeats the cheap checks for a request repeated after the person hid the ad', async () => {
    const seed = await seedTurn();
    const { deps, input, classifier } = decisionDeps(seed);
    expect((await decideAd(deps, input)).outcome).toBe('ad');
    expect((await decideAd(deps, input)).outcome).toBe('ad');
    await query(
      `insert into public.ad_preferences (user_id, hidden_ad_ids) values ($1, array[$2]::text[])`,
      [seed.userId, AD.id],
    );

    expect(await decideAd(deps, input)).toEqual({ outcome: 'none' });
    expect(classifier).toHaveBeenCalledTimes(1);
  });

  it('keeps a conversation sensitive once a decision in it was, and not another conversation', async () => {
    const first = await seedTurn();
    await query(
      `update public.web_messages set content = 'I have cancer and need a hotel and a flight' where id = $1`,
      [first.questionId],
    );
    const sensitive = decisionDeps(first);
    expect(await decideAd(sensitive.deps, sensitive.input)).toEqual({ outcome: 'none' });
    expect(await rowsFor(first.answerId)).toEqual([{ reason: 'sensitive_terms', outcome: 'none' }]);

    // The next answer in the same conversation, on a clean question, is still none, with no call.
    const nextQuestion = randomUUID();
    const nextAnswer = randomUUID();
    await query(
      `insert into public.web_messages (id, conversation_id, parent_id, role, content, created_at)
       values ($1, $3, $4, 'user', $5, now() - interval '1 second'),
              ($2, $3, $1, 'assistant', $6, now())`,
      [nextQuestion, nextAnswer, first.conversationId, first.answerId, MESSAGES, ANSWER],
    );
    await query('update public.web_conversations set active_leaf_message_id = $2 where id = $1', [
      first.conversationId,
      nextAnswer,
    ]);
    await seedFacts(nextAnswer, first.conversationId, first.userId);
    const again = decisionDeps({ ...first, answerId: nextAnswer });
    expect(await decideAd(again.deps, again.input)).toEqual({ outcome: 'none' });
    expect(again.classifier).not.toHaveBeenCalled();
    expect(await rowsFor(nextAnswer)).toEqual([
      { reason: 'sensitive_conversation', outcome: 'none' },
    ]);

    // A new conversation of the same person is not affected.
    const fresh = await seedTurn(first.userId);
    const clean = decisionDeps(fresh);
    expect((await decideAd(clean.deps, clean.input)).outcome).toBe('ad');
  });
});

describeLive('what the migration enforces, on a real database', () => {
  async function claim(seed: Seeded): Promise<string> {
    const [row] = await personDb(seed.userId).query<{ id: string }>(
      `insert into public.ad_decisions (user_id, conversation_id, message_id, arm, outcome, reason)
       values ($1, $2::uuid, $3::uuid, 'ads', 'none', 'classifying') returning id`,
      [seed.userId, seed.conversationId, seed.answerId],
    );
    return row?.id as string;
  }

  const finish = (seed: Seeded, id: string, reason: string) =>
    personDb(seed.userId).query(
      `update public.ad_decisions set outcome = 'none', reason = $3 where id = $1::uuid and user_id = $2 returning id`,
      [id, seed.userId, reason],
    );

  it('finishes a claim once and refuses every other update', async () => {
    const seed = await seedTurn();
    const id = await claim(seed);

    expect(await finish(seed, id, 'no_match')).toHaveLength(1);
    await expect(finish(seed, id, 'ad_shown')).rejects.toThrow(/append-only/);
    expect(await rowsFor(seed.answerId)).toEqual([{ reason: 'no_match', outcome: 'none' }]);
  });

  it('refuses to finish a claim as another claim', async () => {
    const seed = await seedTurn();
    const id = await claim(seed);

    await expect(finish(seed, id, 'classifying')).rejects.toThrow(/append-only/);
  });

  it('refuses to change who owns a decision or which answer it is for', async () => {
    const seed = await seedTurn();
    const id = await claim(seed);

    await expect(
      personDb(seed.userId).query(
        `update public.ad_decisions set message_id = $2::uuid where id = $1::uuid`,
        [id, randomUUID()],
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      personDb(seed.userId).query(
        `update public.ad_decisions set user_id = 'someone-else' where id = $1::uuid`,
        [id],
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('keeps one decision per answer, and hides another person’s claim', async () => {
    const seed = await seedTurn();
    await claim(seed);

    await expect(claim(seed)).rejects.toThrow(/duplicate key/);
    await seedUser('live-other');
    expect(
      await personDb('live-other').query(
        'select id from public.ad_decisions where message_id = $1',
        [seed.answerId],
      ),
    ).toEqual([]);
  });

  it('counts started checks across the platform through the function, and a person’s own through their rows', async () => {
    const mine = await seedTurn();
    const theirs = await seedTurn();
    const before = await readClassifierCallState(personDb(mine.userId), mine.userId);
    await claim(mine);
    await personDb(theirs.userId).query(
      `insert into public.ad_decisions (user_id, conversation_id, message_id, arm, outcome, reason)
       values ($1, $2::uuid, $3::uuid, 'ads', 'none', 'classifier_no_topic')`,
      [theirs.userId, theirs.conversationId, theirs.answerId],
    );

    const after = await readClassifierCallState(personDb(mine.userId), mine.userId);

    expect(after.byPerson - before.byPerson).toBe(1);
    expect(after.onPlatform - before.onPlatform).toBe(2);
  });

  it('does not count a decision that never started a check', async () => {
    const seed = await seedTurn();
    const before = await readClassifierCallState(personDb(seed.userId), seed.userId);
    await personDb(seed.userId).query(
      `insert into public.ad_decisions (user_id, conversation_id, message_id, arm, outcome, reason)
       values ($1, $2::uuid, $3::uuid, 'ads', 'none', 'cap_classifier_user')`,
      [seed.userId, seed.conversationId, seed.answerId],
    );

    expect(await readClassifierCallState(personDb(seed.userId), seed.userId)).toEqual(before);
  });

  it('runs the platform count from the partial index, not a scan of the table', async () => {
    const plan = await owner.transaction(async (tx) => {
      await tx.query('set local enable_seqscan = off');
      return tx.query<Record<string, string>>(
        `explain select count(*) from public.ad_decisions
          where created_at > now() - interval '24 hours'
            and reason in ('classifying', 'ad_shown', 'classifier_failed', 'classifier_sensitive',
                           'classifier_unsure', 'classifier_no_topic', 'classifier_timeout', 'no_match')`,
      );
    });

    expect(JSON.stringify(plan)).toContain('ad_decisions_classifier_calls_idx');
  });

  it('accepts or refuses each link exactly as the contract does', async () => {
    const cases = JSON.parse(
      readFileSync(
        join(
          process.cwd(),
          '../../packages/contracts/cloud-contracts/src/__tests__/ads-path-cases.json',
        ),
        'utf8',
      ),
    ) as Array<[string, boolean]>;
    expect(cases.length).toBeGreaterThan(20);
    for (const [value, accepted] of cases) {
      for (const column of ['href', 'image_path']) {
        const insert = query(
          `insert into public.ad_house_creatives (locale, topics, title, body, cta_label, href, image_path)
           values ('en', array['travel'], 't', 'b', 'c', ${column === 'href' ? '$1, null' : "'/ok', $1"})`,
          [value],
        );
        if (accepted) await expect(insert, `${column} ${value}`).resolves.toBeDefined();
        else await expect(insert, `${column} ${value}`).rejects.toThrow(/check constraint/);
      }
    }
  });
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_ADS=1 and a loopback AGI_LIVE_ABSENT_DATABASE_URL at a throwaway Postgres without the ads migration
describe.skipIf(!live || !absentUrl)('before the ads migration is applied', () => {
  it('reads a missing ads table as no data, only for the ads tables, through the real adapter', async () => {
    const adapter = absent as PostgresDatabaseAdapter;
    expect(await hasAdsData(adapter, 'anyone')).toBe(false);

    const failure = (sql: string) =>
      adapter.execute(sql, []).then(
        () => null,
        (error: unknown) => error,
      );
    const missing = await failure('delete from public.ad_events');
    expect(isMissingRelation(missing, 'ad_events')).toBe(true);
    expect(isMissingRelation(missing, 'profiles')).toBe(false);

    const other = await failure('delete from public.not_an_ads_table');
    expect(isMissingRelation(other, 'ad_events')).toBe(false);

    const syntax = await failure('delete frm public.ad_events');
    expect(isMissingRelation(syntax, 'ad_events')).toBe(false);
  });
});
