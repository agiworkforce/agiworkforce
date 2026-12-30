// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  chargeMicrousdForProviderCost,
  getModelMetadataById,
  getRoutingSlotModel,
  getVoiceLiveBackendModel,
  isFlagshipModel,
} from '@agiworkforce/types';
import {
  removeVoiceTestAccounts,
  voiceLiveDatabaseEnabled,
  voiceLiveDatabaseUrl,
} from './voice-live-database';
import { purchaseAddedMicrousdSql } from '@/lib/services/provider-purchase-costs';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type AutoReloadServiceModule = typeof import('@/lib/services/auto-reload-service');
type NextServerModule = typeof import('next/server');
type TimersModule = typeof import('node:timers/promises');

/**
 * What a call's backend spends, read by the server from the provider while the
 * tab says nothing, against the real voice, ledger and Free tables. The
 * provider is a socket the case speaks through; each case uses a fresh account.
 */
const state = vi.hoisted(() => ({
  db: undefined as DatabaseAdapter | undefined,
  afterTasks: [] as Array<() => unknown>,
  /** The waits for the funded time, held until the case lets them pass. */
  wakes: [] as Array<() => void>,
}));

vi.mock('server-only', () => ({}));
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<NextServerModule>()),
  after: (task: () => unknown) => {
    state.afterTasks.push(task);
  },
}));
vi.mock('node:timers/promises', async (importOriginal) => ({
  ...(await importOriginal<TimersModule>()),
  setTimeout: () => new Promise<void>((resolve) => state.wakes.push(resolve)),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    if (!state.db) throw new Error('The voice meter database is not ready.');
    return state.db;
  },
}));
vi.mock('@/lib/services/auto-reload-service', async (importOriginal) => ({
  ...(await importOriginal<AutoReloadServiceModule>()),
  maybeTriggerAutoReload: () => {},
}));

const { checkVoiceSessionFunding, scheduleVoiceFundingCheck, scheduleVoiceSessionFinish } =
  await import('../voice-session-schedule');
const { closeVoiceSession, getVoiceSessionByProviderId, updateVoiceSessionBackend } =
  await import('../voice-session-store');
const { settleVoiceSession } = await import('../voice-session-settlement');
const { VOICE_INITIAL_BLOCK, voiceBlockOperationKey, voiceReservationIdentity } =
  await import('../voice-session-budget');
const { markManagedUsageProviderStarted, reserveManagedUsageRequest } =
  await import('@/lib/services/managed-usage-request-service');
const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');
const { LIVE_VOICE_SESSION_OPERATION } = await import('@/lib/services/tier-unit-quota-service');
const { FREE_VOICE_SESSION_ALLOWANCE_SECONDS, grantFreeVoiceSeconds } =
  await import('@/lib/voice/free-voice-allowance');
const { LIVE_VOICE_BACKEND_COST_SOURCE, priceLiveVoiceBackend } =
  await import('@/lib/voice/live-voice-backend-cost');
const {
  LIVE_VOICE_BLOCK_SECONDS,
  LIVE_VOICE_FEATURE,
  LIVE_VOICE_LEASE_SECONDS,
  liveSessionChargeMicrousd,
  liveSessionProviderCostMicrousd,
  liveVoiceBackendAllowanceMicrousd,
  liveVoiceBlockChargeMicrousd,
} = await import('@/lib/voice/live-voice-billing');

const LIVE_MODEL = getRoutingSlotModel('voice_live');
const PROVIDER = String(getModelMetadataById(LIVE_MODEL)?.provider ?? '');
const PLAN = 'premium';
const BUSY_REPLY = { input_tokens: 60_000, output_tokens: 2_000 };
const BUSY_USAGE = { inputTokens: 60_000, outputTokens: 2_000 };

let control: DatabaseAdapter;
const accounts: string[] = [];

interface Reply {
  id: string;
  model?: string;
  usage?: { input_tokens: number; output_tokens: number };
}

/** The provider's end of a sideband: it answers a close and forwards what the case emits. */
class ProviderSocket {
  static open: ProviderSocket[] = [];
  static closes: string[] = [];
  /** The reply the provider is still writing; it finishes one before it ends the session. */
  static writing: Reply | null = null;
  /** A session that is ending takes no new server connection. */
  static refuses = false;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: { code?: number }) => void) | null = null;
  constructor(readonly url: string) {
    if (ProviderSocket.refuses) {
      queueMicrotask(() => this.onerror?.({}));
      return;
    }
    ProviderSocket.open.push(this);
    queueMicrotask(() => this.onopen?.({}));
  }
  send(data: string) {
    if ((JSON.parse(data) as { type: string }).type !== 'session.close') return;
    ProviderSocket.closes.push(this.url);
    queueMicrotask(() => {
      const { writing } = ProviderSocket;
      if (writing) reply(writing.id, writing);
      this.onmessage?.({ data: JSON.stringify({ type: 'session.closed', usage: { seconds: 1 } }) });
    });
  }
  close() {
    ProviderSocket.open = ProviderSocket.open.filter((socket) => socket !== this);
  }
}

/** The provider reports one finished delegated reply to every server connection of the call. */
function reply(id: string, { usage = BUSY_REPLY, model }: Omit<Reply, 'id'> = {}) {
  tell({ type: 'response.completed', response: { id, model, usage } });
}

function tell(event: unknown) {
  const data = JSON.stringify({ type: 'response.event', event });
  for (const socket of [...ProviderSocket.open]) socket.onmessage?.({ data });
}

function closesOf(session: { providerSessionId: string }): number {
  return ProviderSocket.closes.filter((url) => url.includes(session.providerSessionId)).length;
}

function backendMicrousd(model: string, replies: number): number {
  return priceLiveVoiceBackend({
    provider: PROVIDER,
    backendModel: model,
    reported: Array.from({ length: replies }, () => BUSY_USAGE),
  }).totalMicrousd;
}

interface Session {
  userId: string;
  voiceSessionId: string;
  providerSessionId: string;
  backendModel: string;
}

/** A call the account just started, funded for one block from its plan or its Free minutes. */
async function startCall(input: { free?: boolean; planMicrousd?: number }): Promise<Session> {
  const userId = `voice-meter-${randomUUID()}`;
  accounts.push(userId);
  const conversationId = randomUUID();
  const voiceSessionId = randomUUID();
  const providerSessionId = `sess_${randomUUID().replaceAll('-', '')}`;
  const backendModel = getVoiceLiveBackendModel(input.free ? 'free' : PLAN);
  const scoped = createClaimedUserScopedDb(control, { userId, organizationId: null });
  await control.execute(`insert into public.profiles (id) values ($1)`, [userId]);
  await control.execute(
    `insert into public.web_conversations (id, user_id, server_version) values ($1, $2, 1)`,
    [conversationId, userId],
  );
  if (input.free) {
    const grant = await grantFreeVoiceSeconds({
      db: scoped,
      userId,
      sessionId: voiceSessionId,
      use: 'live',
      grantKey: voiceBlockOperationKey(VOICE_INITIAL_BLOCK),
      seconds: LIVE_VOICE_BLOCK_SECONDS,
      limitSeconds: FREE_VOICE_SESSION_ALLOWANCE_SECONDS,
    });
    expect(grant.granted).toBe(true);
  } else {
    const planMicrousd = input.planMicrousd ?? 1_000_000_000;
    await control.execute(
      `insert into public.subscriptions
         (user_id, plan_tier, status, current_period_start, current_period_end)
       values ($1, $2, 'active', now() - interval '1 day', now() + interval '29 days')`,
      [userId, PLAN],
    );
    await control.execute(
      `insert into public.token_credits
         (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
       values ($1, now() - interval '1 day', now() + interval '29 days', $2, $3)`,
      [userId, Math.round(planMicrousd / 10_000), planMicrousd],
    );
    await markManagedUsageProviderStarted(
      await reserveManagedUsageRequest({
        db: scoped,
        userId,
        ...voiceReservationIdentity(voiceSessionId),
        provider: PROVIDER,
        model: LIVE_MODEL,
        estimatedCostMicrousd: liveVoiceBlockChargeMicrousd(LIVE_MODEL, backendModel) ?? 0,
        leaseSeconds: LIVE_VOICE_LEASE_SECONDS,
        planTier: PLAN,
        isFlagship: isFlagshipModel(LIVE_MODEL) || isFlagshipModel(backendModel),
        quotaFeature: LIVE_VOICE_FEATURE,
        reservedUsage: {
          operation: LIVE_VOICE_SESSION_OPERATION,
          billedSeconds: LIVE_VOICE_BLOCK_SECONDS,
        },
        conversationId,
      }),
    );
  }
  await control.execute(
    `insert into public.voice_sessions
       (id, user_id, conversation_id, provider, provider_session_id, model_id, surface, voice,
        funded_seconds, backend_model_id, backend_price_model_id)
     values ($1, $2, $3, $4, $5, $6, 'web', 'marin', $7, $8, $8)`,
    [
      voiceSessionId,
      userId,
      conversationId,
      PROVIDER,
      providerSessionId,
      LIVE_MODEL,
      LIVE_VOICE_BLOCK_SECONDS,
      backendModel,
    ],
  );
  return { userId, voiceSessionId, providerSessionId, backendModel };
}

/** Funds the call as its routes do, and runs what they leave running after they answer. */
async function listen(session: Session): Promise<void> {
  const record = await getVoiceSessionByProviderId(
    control,
    session.userId,
    session.providerSessionId,
  );
  await scheduleVoiceFundingCheck({
    db: control,
    record: record!,
    fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
  });
  void state.afterTasks.splice(0).at(-1)!();
}

/** The tab hangs up: its route closes the row and leaves the rest running after it answers. */
async function hangUp(session: Session): Promise<void> {
  const closed = await closeVoiceSession({
    db: control,
    userId: session.userId,
    providerSessionId: session.providerSessionId,
    reason: 'close_requested',
  });
  await scheduleVoiceSessionFinish({ db: control, record: closed! });
  await Promise.all(state.afterTasks.splice(0).map((task) => task()));
}

async function row(session: Session) {
  const [found] = await control.query<{
    status: string;
    close_reason: string | null;
    settled: boolean;
    replies: number;
    held: string | null;
    charged: string | null;
    backend_cost: string | null;
    free_spend: string | null;
  }>(
    `select session.status, session.close_reason, session.settled_at is not null as settled,
            (select count(*)::int from jsonb_object_keys(session.backend_usage)) as replies,
            request.estimated_cost_microusd as held, request.actual_cost_microusd as charged,
            (select event.provider_estimated_cost_microusd - ${purchaseAddedMicrousdSql('event')}
               from public.provider_cost_events event
              where event.user_id = session.user_id
                and event.source_ref = $2 || ':' || session.provider_session_id) as backend_cost,
            (select sum(spend.spent_microusd) from public.free_usage_external_spend spend
              where spend.user_id = session.user_id) as free_spend
       from public.voice_sessions session
       left join public.managed_usage_requests request on request.user_id = session.user_id
      where session.id = $1`,
    [session.voiceSessionId, LIVE_VOICE_BACKEND_COST_SOURCE],
  );
  return found!;
}

// llm-guardrail-allow: needs AGI_TEST_LIVE_VOICE_CLOCK=1 and a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its migrated Postgres.
describe.skipIf(!voiceLiveDatabaseEnabled)('the server meter of a live voice backend', () => {
  beforeAll(() => {
    control = createDatabaseClient({
      provider: 'postgres',
      connectionString: voiceLiveDatabaseUrl,
      poolSize: 4,
      statementTimeoutMs: 30_000,
    });
    state.db = control;
    vi.stubEnv('OPENAI_API_KEY', 'sk-test-voice-meter');
    vi.stubGlobal('WebSocket', ProviderSocket);
  });

  afterEach(() => {
    for (const wake of state.wakes.splice(0)) wake();
    ProviderSocket.open = [];
    ProviderSocket.closes = [];
    ProviderSocket.writing = null;
    ProviderSocket.refuses = false;
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    if (!control) return;
    await removeVoiceTestAccounts(control, accounts);
    await control.dispose();
  });

  it('holds and then charges what the backend spent while the tab reports nothing, once per reply', async () => {
    const session = await startCall({});
    const block = liveVoiceBlockChargeMicrousd(LIVE_MODEL, session.backendModel)!;
    const spent = backendMicrousd(session.backendModel, 2);
    const overrun = chargeMicrousdForProviderCost(
      spent - liveVoiceBackendAllowanceMicrousd(LIVE_VOICE_BLOCK_SECONDS, session.backendModel),
    );
    // Two invocations listen at once while an extension overlaps the block before it.
    await listen(session);
    await listen(session);
    expect(ProviderSocket.open).toHaveLength(2);

    reply('resp_1');
    reply('resp_2');
    reply('resp_1');

    await vi.waitFor(async () => {
      expect(await row(session)).toMatchObject({ status: 'active', replies: 2 });
      expect(Number((await row(session)).held)).toBe(block + overrun);
    });

    const closed = await closeVoiceSession({
      db: control,
      userId: session.userId,
      providerSessionId: session.providerSessionId,
      reason: 'close_requested',
    });
    const settlement = await settleVoiceSession({
      db: createClaimedUserScopedDb(control, { userId: session.userId, organizationId: null }),
      record: closed!,
      backendModelId: session.backendModel,
      reason: 'close_requested',
      backend: null,
    });

    const charge =
      liveSessionChargeMicrousd(settlement.billedSeconds, LIVE_MODEL)! +
      chargeMicrousdForProviderCost(spent);
    expect(settlement.billedSeconds).toBeLessThanOrEqual(LIVE_VOICE_BLOCK_SECONDS);
    const settled = await row(session);
    expect(Number(settled.charged)).toBe(charge);
    expect(Number(settled.backend_cost)).toBe(spent);
  });

  it('charges a reply that was still being written when the tab hung up', async () => {
    const session = await startCall({});
    await control.execute(
      `update public.voice_sessions set started_at = started_at - interval '2 seconds' where id = $1`,
      [session.voiceSessionId],
    );
    ProviderSocket.writing = { id: 'resp_last' };

    await hangUp(session);

    const spent = backendMicrousd(session.backendModel, 1);
    const settled = await row(session);
    expect(settled).toMatchObject({ settled: true, replies: 1 });
    expect(Number(settled.backend_cost)).toBe(spent);
    expect(Number(settled.charged)).toBeGreaterThan(chargeMicrousdForProviderCost(spent));
  });

  it('leaves a hung-up call unsettled while the provider still writes a reply it was heard to start', async () => {
    const session = await startCall({});
    await listen(session);
    tell({ type: 'response.created', response: { id: 'resp_last' } });
    await vi.waitFor(async () => expect((await row(session)).replies).toBe(1));
    ProviderSocket.refuses = true;

    await hangUp(session);
    expect(await row(session)).toMatchObject({ status: 'closed', settled: false });

    reply('resp_last');
    await vi.waitFor(async () => {
      await checkVoiceSessionFunding({
        db: control,
        userId: session.userId,
        voiceSessionId: session.voiceSessionId,
      });
      expect((await row(session)).settled).toBe(true);
    });
    expect(Number((await row(session)).backend_cost)).toBe(
      backendMicrousd(session.backendModel, 1),
    );
  });

  it('keeps earlier replies at the price of the model that wrote them after a switch', async () => {
    const session = await startCall({});
    const cheaper = getVoiceLiveBackendModel('free');
    const switchTo = (backendModelId: string) =>
      updateVoiceSessionBackend({
        db: control,
        userId: session.userId,
        providerSessionId: session.providerSessionId,
        backendModelId,
        priceModelId: session.backendModel,
      });
    await switchTo(cheaper);
    await listen(session);
    reply('resp_cheap');
    tell({ type: 'response.created', response: { id: 'resp_across' } });
    await vi.waitFor(async () => expect((await row(session)).replies).toBe(2));
    await switchTo(session.backendModel);
    reply('resp_across');
    reply('resp_named', { model: cheaper });
    reply('resp_dear');
    await vi.waitFor(async () => expect((await row(session)).replies).toBe(4));

    await hangUp(session);

    const [{ total } = { total: null }] = await control.query<{ total: string | null }>(
      `select sum(event.provider_estimated_cost_microusd - ${purchaseAddedMicrousdSql('event')}) as total
         from public.provider_cost_events event
        where event.user_id = $1 and event.source_ref like $2 || ':%'`,
      [session.userId, LIVE_VOICE_BACKEND_COST_SOURCE],
    );
    expect(Number(total)).toBe(
      backendMicrousd(cheaper, 3) + backendMicrousd(session.backendModel, 1),
    );
  });

  it('ends a call whose backend spent more than the account has left', async () => {
    const block = liveVoiceBlockChargeMicrousd(LIVE_MODEL, getVoiceLiveBackendModel(PLAN))!;
    const session = await startCall({ planMicrousd: block + 10_000 });
    await listen(session);

    reply('resp_1');

    await vi.waitFor(async () => {
      expect(await row(session)).toMatchObject({
        status: 'closed',
        close_reason: 'usage_spent',
        settled: true,
      });
    });
    expect(closesOf(session)).toBe(1);
    expect(Number((await row(session)).backend_cost)).toBe(
      backendMicrousd(session.backendModel, 1),
    );
  });

  it("ends a Free call whose backend cost more than the month's voice minutes would, and counts it", async () => {
    const session = await startCall({ free: true });
    const month = liveSessionProviderCostMicrousd(
      FREE_VOICE_SESSION_ALLOWANCE_SECONDS,
      LIVE_MODEL,
    )!;
    const repliesWithinMonth = Math.floor(month / backendMicrousd(session.backendModel, 1));
    await listen(session);

    reply('resp_first');
    await vi.waitFor(async () => {
      expect(await row(session)).toMatchObject({ status: 'active', replies: 1 });
    });

    reply('resp_rest', {
      usage: {
        input_tokens: BUSY_REPLY.input_tokens * repliesWithinMonth,
        output_tokens: BUSY_REPLY.output_tokens * repliesWithinMonth,
      },
    });
    await vi.waitFor(async () => {
      expect(await row(session)).toMatchObject({
        status: 'closed',
        close_reason: 'usage_spent',
        settled: true,
      });
    });
    expect(closesOf(session)).toBe(1);
    expect(Number((await row(session)).free_spend)).toBeGreaterThan(month);
  });
});
