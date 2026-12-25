// @vitest-environment node
import { createHash, randomUUID } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo, Socket } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabaseClient, type DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  getModelMetadataById,
  getRoutingSlotModel,
  getVoiceLiveBackendModel,
} from '@agiworkforce/types';
import {
  removeVoiceTestAccounts,
  voiceLiveDatabaseEnabled,
  voiceLiveDatabaseUrl,
} from './voice-live-database';
import { purchaseAddedMicrousdSql } from '@/lib/services/provider-purchase-costs';

// What the usage alone cost: the recorded figure also carries the sales tax we pay on it.
const USAGE_COST_SQL = `(e.provider_estimated_cost_microusd - ${purchaseAddedMicrousdSql('e')}) as provider_estimated_cost_microusd`;
type AutoReloadServiceModule = typeof import('@/lib/services/auto-reload-service');
type NeonDbModule = typeof import('@/lib/server/neon-db');

/**
 * A live voice session against the real voice, ledger and cost tables, and a
 * simulated provider that behaves the way the money risk needs: it keeps the
 * session running and billing whatever the tab does, and stops only when the
 * server closes it over the sideband. The fixture database holds the chain
 * through 0433; each case uses a fresh account.
 */
const mocks = vi.hoisted(() => ({ db: undefined as DatabaseAdapter | undefined }));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    if (!mocks.db) throw new Error('The voice cutoff fixture database is not ready.');
    return mocks.db;
  },
}));
vi.mock('@/lib/services/auto-reload-service', async (importOriginal) => ({
  ...(await importOriginal<AutoReloadServiceModule>()),
  maybeTriggerAutoReload: () => {},
}));

const { reconcileVoiceSessions } = await import('../voice-session-reconcile');
const { settleVoiceSession } = await import('../voice-session-settlement');
const { voiceSessionSettlementBackend } = await import('../voice-session-backend');
const { getVoiceSessionByProviderId } = await import('../voice-session-store');
const { LIVE_VOICE_BACKEND_COST_SOURCE, priceLiveVoiceBackend } =
  await import('@/lib/voice/live-voice-backend-cost');
const { chargeMicrousdForProviderCost, listChatModels, isModelLive } =
  await import('@agiworkforce/types');
const { voiceReservationIdentity } = await import('../voice-session-budget');
const { markManagedUsageProviderStarted, reserveManagedUsageRequest } =
  await import('@/lib/services/managed-usage-request-service');
const {
  LIVE_VOICE_BLOCK_SECONDS,
  LIVE_VOICE_FEATURE,
  LIVE_VOICE_LEASE_SECONDS,
  liveSessionChargeMicrousd,
  liveSessionProviderCostMicrousd,
  liveVoiceBackendAllowanceMicrousd,
  liveVoiceBlockChargeMicrousd,
} = await import('@/lib/voice/live-voice-billing');
const { endProviderLiveSession } = await import('@/lib/voice/live-voice-provider-session');
const { LIVE_VOICE_SESSION_OPERATION } = await import('@/lib/services/tier-unit-quota-service');
const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');

const LIVE_MODEL = getRoutingSlotModel('voice_live');
const PROVIDER = String(getModelMetadataById(LIVE_MODEL)?.provider ?? '');
const PLAN = 'premium';
const BACKEND_MODEL = getVoiceLiveBackendModel(PLAN);
const API_KEY = 'sk-test-voice-cutoff';
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

let control: DatabaseAdapter;
const accounts: string[] = [];

/**
 * What settling `seconds` on the plan's backend charges against one reserved
 * block: the live seconds and the backend allowance those seconds carry.
 */
function settledChargeMicrousd(seconds: number): number {
  return Math.min(
    (liveSessionChargeMicrousd(seconds, LIVE_MODEL) ?? 0) +
      chargeMicrousdForProviderCost(liveVoiceBackendAllowanceMicrousd(seconds, BACKEND_MODEL)),
    liveVoiceBlockChargeMicrousd(LIVE_MODEL, BACKEND_MODEL) ?? 0,
  );
}

/**
 * The provider: a session bills from its start until a sideband `session.close`
 * arrives. Nothing else stops it; the tab's own data channel is not modelled
 * because the risk is precisely a tab that never sends its stop.
 */
interface SimulatedSession {
  startedAtMs: number;
  closedAtMs: number | null;
  /** The active and standby split GPT-Live reports apart, when the case sets one. */
  split?: { activeSeconds: number; standbySeconds: number };
}
const provider = {
  sessions: new Map<string, SimulatedSession>(),
  attaches: [] as Array<{ path: string; authorization: string | undefined }>,
  closesReceived: 0,
  refuseAttach: false,
  server: null as http.Server | null,
  port: 0,
  billedSeconds(id: string, nowMs = Date.now()): number {
    const session = this.sessions.get(id);
    if (!session) return 0;
    return Math.ceil(((session.closedAtMs ?? nowMs) - session.startedAtMs) / 1_000);
  },
};

function writeFrame(socket: Socket, text: string): void {
  const payload = Buffer.from(text, 'utf8');
  const header =
    payload.length < 126
      ? Buffer.from([0x81, payload.length])
      : Buffer.from([0x81, 126, payload.length >> 8, payload.length & 0xff]);
  socket.write(Buffer.concat([header, payload]));
}

function readClientFrames(buffer: Buffer): { texts: string[]; rest: Buffer } {
  const texts: string[] = [];
  let offset = 0;
  while (buffer.length - offset >= 6) {
    const opcode = buffer[offset]! & 0x0f;
    let length = buffer[offset + 1]! & 0x7f;
    let cursor = offset + 2;
    if (length === 126) {
      length = buffer.readUInt16BE(cursor);
      cursor += 2;
    }
    if (buffer.length < cursor + 4 + length) break;
    const mask = buffer.subarray(cursor, cursor + 4);
    cursor += 4;
    const payload = Buffer.alloc(length);
    for (let index = 0; index < length; index += 1) {
      payload[index] = buffer[cursor + index]! ^ mask[index % 4]!;
    }
    if (opcode === 0x1) texts.push(payload.toString('utf8'));
    offset = cursor + length;
  }
  return { texts, rest: buffer.subarray(offset) };
}

function startProvider(): Promise<void> {
  const server = http.createServer((_request, response) => {
    response.statusCode = 404;
    response.end();
  });
  server.on('upgrade', (request, socket: Socket) => {
    const path = request.url ?? '';
    provider.attaches.push({ path, authorization: request.headers['authorization'] });
    const match = /^\/v1\/live\/sessions\/([^/]+)\/attach$/.exec(path);
    const id = match ? decodeURIComponent(match[1]!) : '';
    const session = provider.sessions.get(id);
    if (provider.refuseAttach || !session || session.closedAtMs !== null) {
      socket.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    const accept = createHash('sha1')
      .update(`${request.headers['sec-websocket-key']}${WS_GUID}`)
      .digest('base64');
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    let pending: Buffer = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      const parsed = readClientFrames(Buffer.concat([pending, chunk]));
      pending = parsed.rest;
      for (const text of parsed.texts) {
        if ((JSON.parse(text) as { type?: string }).type !== 'session.close') continue;
        provider.closesReceived += 1;
        session.closedAtMs = Date.now();
        writeFrame(
          socket,
          JSON.stringify({
            type: 'session.closed',
            reason: 'client_requested',
            usage: {
              seconds: provider.billedSeconds(id),
              ...(session.split
                ? {
                    active_seconds: session.split.activeSeconds,
                    standby_seconds: session.split.standbySeconds,
                  }
                : {}),
            },
          }),
        );
      }
    });
    socket.on('error', () => {});
  });
  provider.server = server;
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      provider.port = (server.address() as AddressInfo).port;
      resolve();
    });
  });
}

const sidebandUrls: string[] = [];
const endAtSimulatedProvider = (record: { provider: string; providerSessionId: string }) =>
  endProviderLiveSession({
    provider: 'openai',
    providerSessionId: record.providerSessionId,
    apiKey: API_KEY,
    timeoutMs: 3_000,
    connect: (url, headers) => {
      sidebandUrls.push(url);
      const local = url.replace(/^wss:\/\/[^/]+/, `ws://127.0.0.1:${provider.port}`);
      const Socket = globalThis.WebSocket as unknown as new (
        url: string,
        init: { headers: Record<string, string> },
      ) => ReturnType<NonNullable<Parameters<typeof endProviderLiveSession>[0]['connect']>>;
      return new Socket(local, { headers });
    },
  });

interface Fixture {
  userId: string;
  voiceSessionId: string;
  providerSessionId: string;
}

/** An account on the plan, a conversation, one reserved block and a session started `ageSeconds` ago. */
async function startSession(input: {
  ageSeconds: number;
  fundedSeconds: number;
  db?: DatabaseAdapter;
}): Promise<Fixture> {
  const userId = `voice-cutoff-${randomUUID()}`;
  accounts.push(userId);
  const conversationId = randomUUID();
  const voiceSessionId = randomUUID();
  const providerSessionId = `sess_${randomUUID().replaceAll('-', '')}`;
  await control.transaction(async (tx) => {
    await tx.execute(`insert into public.profiles (id) values ($1)`, [userId]);
    await tx.execute(
      `insert into public.token_credits
         (user_id, period_start, period_end, credits_allocated_cents, credits_allocated_microusd)
       values ($1, now() - interval '1 day', now() + interval '29 days', 100000, 1000000000)`,
      [userId],
    );
    await tx.execute(
      `insert into public.web_conversations (id, user_id, server_version) values ($1, $2, 1)`,
      [conversationId, userId],
    );
  });
  const identity = voiceReservationIdentity(voiceSessionId);
  const reservation = await reserveManagedUsageRequest({
    db: createClaimedUserScopedDb(control, { userId, organizationId: null }),
    userId,
    ...identity,
    provider: PROVIDER,
    model: LIVE_MODEL,
    estimatedCostMicrousd: liveVoiceBlockChargeMicrousd(LIVE_MODEL, BACKEND_MODEL) ?? 0,
    leaseSeconds: LIVE_VOICE_LEASE_SECONDS,
    planTier: PLAN,
    isFlagship: false,
    quotaFeature: LIVE_VOICE_FEATURE,
    reservedUsage: {
      operation: LIVE_VOICE_SESSION_OPERATION,
      billedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    },
    conversationId,
  });
  await markManagedUsageProviderStarted(reservation);
  await control.execute(
    `insert into public.voice_sessions
       (id, user_id, conversation_id, provider, provider_session_id, model_id, surface, voice,
        started_at, last_seen_at, funded_seconds)
     values ($1, $2, $3, $4, $5, $6, 'web', 'marin',
             now() - make_interval(secs => $7), now() - make_interval(secs => $7), $8)`,
    [
      voiceSessionId,
      userId,
      conversationId,
      PROVIDER,
      providerSessionId,
      LIVE_MODEL,
      input.ageSeconds,
      input.fundedSeconds,
    ],
  );
  provider.sessions.set(providerSessionId, {
    startedAtMs: Date.now() - input.ageSeconds * 1_000,
    closedAtMs: null,
  });
  return { userId, voiceSessionId, providerSessionId };
}

async function sessionRow(id: string) {
  const [row] = await control.query<Record<string, unknown>>(
    `select status, close_reason, extract(epoch from closed_at - started_at)::int as closed_after,
            funded_seconds, provider_end_result, provider_usage_seconds, provider_end_attempts,
            billed_seconds, settled_at
       from public.voice_sessions where id = $1`,
    [id],
  );
  return row!;
}

async function reservation(userId: string) {
  const [row] = await control.query<{ status: string; actual_cost_microusd: string | null }>(
    `select status, actual_cost_microusd from public.managed_usage_requests where user_id = $1`,
    [userId],
  );
  return row!;
}

async function costEvents(userId: string) {
  return control.query<{
    source_ref: string;
    billed_cents: string;
    provider_estimated_cost_microusd: string;
    feature: string | null;
    customer_canonical_microusd: string | null;
    capability: string;
  }>(
    `select source_ref, billed_cents, ${USAGE_COST_SQL}, feature,
            customer_canonical_microusd, capability
       from public.provider_cost_events e where user_id = $1 order by source_ref`,
    [userId],
  );
}

const reconcile = (
  userId: string,
  extra: Partial<Parameters<typeof reconcileVoiceSessions>[0]> = {},
) =>
  reconcileVoiceSessions({
    db: control,
    userId,
    claimOwner: true,
    backendModelFor: async () => BACKEND_MODEL,
    endProvider: endAtSimulatedProvider,
    ...extra,
  });

// llm-guardrail-allow: needs AGI_TEST_LIVE_VOICE_CLOCK=1 and a loopback AGI_LIVE_DATABASE_URL ending in _test, which ci.yml js-verify sets for its migrated Postgres; commits rows under fresh accounts and removes them.
describe.skipIf(!voiceLiveDatabaseEnabled)('live voice funded cutoff against PostgreSQL', () => {
  beforeAll(async () => {
    control = createDatabaseClient({
      provider: 'postgres',
      connectionString: voiceLiveDatabaseUrl,
      poolSize: 4,
      statementTimeoutMs: 30_000,
    });
    mocks.db = control;
    await startProvider();
  });

  afterAll(async () => {
    provider.server?.close();
    if (control) {
      await removeVoiceTestAccounts(control, accounts);
      await control.dispose();
    }
  });

  it('ends a session whose tab kept talking past its funded minute and bills only that minute', async () => {
    const fixture = await startSession({
      ageSeconds: 300,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    expect(provider.billedSeconds(fixture.providerSessionId)).toBeGreaterThanOrEqual(300);

    const summary = await reconcile(fixture.userId);

    expect(summary).toMatchObject({ cutOff: 1, providerEnded: 1, settled: 1, pending: 0 });
    expect(provider.sessions.get(fixture.providerSessionId)?.closedAtMs).not.toBeNull();
    const attach = provider.attaches.at(-1)!;
    expect(attach.path).toBe(`/v1/live/sessions/${fixture.providerSessionId}/attach`);
    expect(attach.authorization).toBe(`Bearer ${API_KEY}`);
    expect(sidebandUrls.at(-1)).toMatch(/^wss:\/\//);

    const row = await sessionRow(fixture.voiceSessionId);
    const providerSeconds = Number(row['provider_usage_seconds']);
    expect(row).toMatchObject({
      status: 'closed',
      close_reason: 'funded_time_ended',
      closed_after: LIVE_VOICE_BLOCK_SECONDS,
      provider_end_result: 'closed',
      billed_seconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    expect(providerSeconds).toBeGreaterThanOrEqual(300);
    expect(row['settled_at']).not.toBeNull();

    const settled = await reservation(fixture.userId);
    expect(settled.status).toBe('completed');
    expect(Number(settled.actual_cost_microusd)).toBe(
      settledChargeMicrousd(LIVE_VOICE_BLOCK_SECONDS),
    );

    const events = await costEvents(fixture.userId);
    // Both the settlement and the overrun are costed as voice, which the
    // founder economics view classes as voice spend rather than model spend.
    expect(events.length).toBeGreaterThanOrEqual(2);
    expect(events.map((event) => event.capability)).toEqual(events.map(() => 'voice'));
    const overrun = events.find((event) => event.source_ref.startsWith('voice_provider_overrun:'));
    expect(overrun).toBeDefined();
    expect(Number(overrun!.billed_cents)).toBe(0);
    expect(overrun).toMatchObject({ feature: 'voice_live_minute' });
    expect(Number(overrun!.customer_canonical_microusd)).toBe(0);
    expect(Number(overrun!.provider_estimated_cost_microusd)).toBe(
      liveSessionProviderCostMicrousd(providerSeconds - LIVE_VOICE_BLOCK_SECONDS, LIVE_MODEL),
    );

    // The overrun counts toward what the company pays and what it did not
    // collect, in the cost-of-goods summary the founder view reads.
    const [cogs] = await control.query<{
      provider_cost_cents: string;
      billed_cents: string;
      uncollected_cents: string;
    }>(
      `select s.provider_cost_cents, s.billed_cents, s.uncollected_cents
         from public.provider_cost_events e,
              lateral public.cogs_summary(e.occurred_at, e.occurred_at + interval '1 microsecond') s
        where e.source_ref = $1`,
      [overrun!.source_ref],
    );
    const overrunCostMicrousd = liveSessionProviderCostMicrousd(
      providerSeconds - LIVE_VOICE_BLOCK_SECONDS,
      LIVE_MODEL,
    )!;
    expect(Number(cogs?.provider_cost_cents)).toBeGreaterThanOrEqual(
      Math.round(overrunCostMicrousd / 10_000),
    );
    expect(Number(cogs?.uncollected_cents)).toBeGreaterThanOrEqual(
      Math.round(
        liveSessionChargeMicrousd(providerSeconds - LIVE_VOICE_BLOCK_SECONDS, LIVE_MODEL)! / 10_000,
      ),
    );
    expect(Number(cogs?.uncollected_cents)).toBeGreaterThan(0);

    const closesBefore = provider.closesReceived;
    const again = await reconcile(fixture.userId);
    expect(again).toMatchObject({ cutOff: 0, providerEnded: 0, settled: 0, pending: 0 });
    expect(provider.closesReceived).toBe(closesBefore);
    expect(await costEvents(fixture.userId)).toHaveLength(events.length);
  });

  it('leaves a session alone while it is inside its funded time', async () => {
    const fixture = await startSession({ ageSeconds: 30, fundedSeconds: LIVE_VOICE_BLOCK_SECONDS });
    const attaches = provider.attaches.length;

    const summary = await reconcile(fixture.userId);

    expect(summary).toMatchObject({ cutOff: 0, providerEnded: 0, settled: 0 });
    expect(provider.attaches).toHaveLength(attaches);
    expect((await sessionRow(fixture.voiceSessionId))['status']).toBe('active');
    expect(provider.sessions.get(fixture.providerSessionId)?.closedAtMs).toBeNull();
  });

  it('ends a session the tab reported closed but kept open', async () => {
    const fixture = await startSession({ ageSeconds: 40, fundedSeconds: LIVE_VOICE_BLOCK_SECONDS });
    await control.execute(
      `update public.voice_sessions
          set status = 'closed', close_reason = 'close_requested', closed_at = now()
        where id = $1`,
      [fixture.voiceSessionId],
    );

    const summary = await reconcile(fixture.userId);

    expect(summary).toMatchObject({ providerEnded: 1, settled: 1, pending: 0 });
    expect(provider.sessions.get(fixture.providerSessionId)?.closedAtMs).not.toBeNull();
    expect((await sessionRow(fixture.voiceSessionId))['provider_end_result']).toBe('closed');
  });

  it('records the provider active and standby split beside the metered seconds, charging as before', async () => {
    const fixture = await startSession({ ageSeconds: 40, fundedSeconds: LIVE_VOICE_BLOCK_SECONDS });
    // As E2E-92 saw it: a blended figure well under the session's span.
    provider.sessions.get(fixture.providerSessionId)!.split = {
      activeSeconds: 21.4,
      standbySeconds: 6.25,
    };
    await control.execute(
      `update public.voice_sessions
          set status = 'closed', close_reason = 'close_requested', closed_at = now()
        where id = $1`,
      [fixture.voiceSessionId],
    );

    const summary = await reconcile(fixture.userId);
    expect(summary).toMatchObject({ providerEnded: 1, settled: 1, pending: 0 });

    const [row] = await control.query<{ active: string | null; standby: string | null }>(
      `select provider_active_seconds::text as active, provider_standby_seconds::text as standby
         from public.voice_sessions where id = $1`,
      [fixture.voiceSessionId],
    );
    expect(row).toEqual({ active: '21.400', standby: '6.250' });

    const [settlement] = await control.query<{
      metadata: Record<string, unknown>;
      charged: string;
    }>(
      `select metadata, customer_canonical_microusd::text as charged
         from public.provider_cost_events
        where user_id = $1 and source_ref like 'managed_usage:%'`,
      [fixture.userId],
    );
    expect(settlement?.metadata).toMatchObject({
      billedSeconds: expect.any(Number),
      providerUsageSeconds: expect.any(Number),
      providerActiveSeconds: 21.4,
      providerStandbySeconds: 6.25,
    });
    // The charge still follows the metered seconds; the split is evidence only.
    const billed = Number((await sessionRow(fixture.voiceSessionId))['billed_seconds']);
    expect(Number(settlement?.charged)).toBe(settledChargeMicrousd(billed));
  });

  it('ends a silent session at the provider once its lease lapses, billing it to its last check-in', async () => {
    const fundedSeconds = 20 * LIVE_VOICE_BLOCK_SECONDS;
    const fixture = await startSession({
      ageSeconds: LIVE_VOICE_LEASE_SECONDS + 100,
      fundedSeconds,
    });
    await control.execute(
      `update public.voice_sessions set last_seen_at = started_at + interval '90 seconds' where id = $1`,
      [fixture.voiceSessionId],
    );

    const summary = await reconcile(fixture.userId);

    expect(summary).toMatchObject({
      cutOff: 0,
      expired: 1,
      providerEnded: 1,
      settled: 1,
      pending: 0,
    });
    expect(provider.sessions.get(fixture.providerSessionId)?.closedAtMs).not.toBeNull();
    expect(await sessionRow(fixture.voiceSessionId)).toMatchObject({
      close_reason: 'expired',
      closed_after: 90,
      // The ledger holds one block, so the bill stops there whatever the span.
      billed_seconds: LIVE_VOICE_BLOCK_SECONDS,
      provider_end_result: 'closed',
    });
    const overrun = (await costEvents(fixture.userId)).find((event) =>
      event.source_ref.startsWith('voice_provider_overrun:'),
    );
    expect(Number(overrun?.billed_cents)).toBe(0);
  });

  it('ends and settles a session whose conversation is deleted while it is open', async () => {
    const fixture = await startSession({ ageSeconds: 40, fundedSeconds: LIVE_VOICE_BLOCK_SECONDS });
    const [owned] = await control.query<{ conversation_id: string }>(
      `select conversation_id from public.voice_sessions where id = $1`,
      [fixture.voiceSessionId],
    );
    const owner = createClaimedUserScopedDb(control, {
      userId: fixture.userId,
      organizationId: null,
    });
    await owner.execute(`delete from public.web_conversations where id = $1`, [
      owned!.conversation_id,
    ]);

    const orphan = await control.query<Record<string, unknown>>(
      `select status, close_reason, conversation_id, provider_ended_at
         from public.voice_sessions where id = $1`,
      [fixture.voiceSessionId],
    );
    expect(orphan).toHaveLength(1);
    expect(orphan[0]).toMatchObject({
      status: 'closed',
      close_reason: 'conversation_deleted',
      conversation_id: null,
      provider_ended_at: null,
    });
    expect(provider.sessions.get(fixture.providerSessionId)?.closedAtMs).toBeNull();

    const summary = await reconcile(fixture.userId);

    expect(summary).toMatchObject({ providerEnded: 1, settled: 1, pending: 0 });
    expect(provider.sessions.get(fixture.providerSessionId)?.closedAtMs).not.toBeNull();
    const row = await sessionRow(fixture.voiceSessionId);
    expect(row).toMatchObject({ provider_end_result: 'closed' });
    expect(row['settled_at']).not.toBeNull();
    expect((await reservation(fixture.userId)).status).toBe('completed');
  });

  it("settles a session on a dearer picked backend at that backend's rate, not the plan default", async () => {
    const blockRate = (id: string) =>
      (liveVoiceBlockChargeMicrousd(LIVE_MODEL, id) ?? 0) -
      (liveVoiceBlockChargeMicrousd(LIVE_MODEL, BACKEND_MODEL) ?? 0);
    const dearer = listChatModels().find(
      (model) =>
        isModelLive(model) &&
        String(model.provider) === PROVIDER &&
        model.capabilities.tools &&
        blockRate(model.id) > 0,
    )!;
    expect(dearer).toBeDefined();
    const fixture = await startSession({ ageSeconds: 30, fundedSeconds: LIVE_VOICE_BLOCK_SECONDS });
    await control.execute(
      `update public.voice_sessions
          set backend_model_id = $2, backend_price_model_id = $2,
              status = 'closed', close_reason = 'close_requested', closed_at = now(),
              provider_ended_at = now(), provider_end_result = 'closed'
        where id = $1`,
      [fixture.voiceSessionId, dearer.id],
    );
    const record = (await getVoiceSessionByProviderId(
      control,
      fixture.userId,
      fixture.providerSessionId,
    ))!;
    expect(record.backendPriceModelId).toBe(dearer.id);
    const backend = { inputTokens: 2_000, outputTokens: 200, cachedTokens: 0, webSearchCalls: 0 };

    const owner = createClaimedUserScopedDb(control, {
      userId: fixture.userId,
      organizationId: null,
    });
    const backendModelId = await voiceSessionSettlementBackend(owner, record);
    expect(backendModelId).toBe(dearer.id);
    const settlement = await settleVoiceSession({
      db: owner,
      record,
      backendModelId,
      reason: 'close_requested',
      reportedSeconds: 30,
      backend,
    });

    const dearCost = priceLiveVoiceBackend({
      provider: PROVIDER,
      backendModel: dearer.id,
      reported: backend,
    });
    const planCost = priceLiveVoiceBackend({
      provider: PROVIDER,
      backendModel: BACKEND_MODEL,
      reported: backend,
    });
    expect(dearCost.totalMicrousd).toBeGreaterThan(planCost.totalMicrousd);
    const [row] = await control.query<{ provider_estimated_cost_microusd: string; model: string }>(
      `select ${USAGE_COST_SQL}, model from public.provider_cost_events e
        where user_id = $1 and source_ref = $2`,
      [fixture.userId, `${LIVE_VOICE_BACKEND_COST_SOURCE}:${fixture.providerSessionId}`],
    );
    expect(Number(row?.provider_estimated_cost_microusd)).toBe(dearCost.totalMicrousd);
    const settled = await reservation(fixture.userId);
    expect(settled.status).toBe('completed');
    expect(Number(settled.actual_cost_microusd)).toBe(settlement.actualCostMicrousd);
    expect(settlement.actualCostMicrousd).toBeGreaterThanOrEqual(
      Math.min(
        (liveSessionChargeMicrousd(settlement.billedSeconds, LIVE_MODEL) ?? 0) +
          chargeMicrousdForProviderCost(dearCost.totalMicrousd),
        liveVoiceBlockChargeMicrousd(LIVE_MODEL, BACKEND_MODEL) ?? 0,
      ),
    );
  });

  it('retries a settlement that failed after the session closed, and settles it once', async () => {
    const fixture = await startSession({
      ageSeconds: 200,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    let failFinalize = true;
    const failOnce = (sql: string): void => {
      if (failFinalize && sql.includes('finalize_managed_usage_request_microusd')) {
        failFinalize = false;
        throw new Error('injected: the ledger connection dropped');
      }
    };
    const withFault = (db: DatabaseAdapter): DatabaseAdapter => ({
      query: async <T>(sql: string, params?: unknown[]) => {
        failOnce(sql);
        return db.query<T>(sql, params);
      },
      execute: (sql: string, params?: unknown[]) => db.execute(sql, params),
      transaction: <T>(callback: (tx: DatabaseAdapter) => Promise<T>) =>
        db.transaction((tx) => callback(withFault(tx))),
      withUser: (userId: string) => db.withUser(userId),
      withOrg: (organizationId: string | null) => db.withOrg(organizationId),
      dispose: () => db.dispose(),
    });
    const faulty = withFault(control);

    const first = await reconcile(fixture.userId, { db: faulty });
    expect(first).toMatchObject({ cutOff: 1, providerEnded: 1, settled: 0, pending: 1 });
    const unsettled = await sessionRow(fixture.voiceSessionId);
    expect(unsettled['status']).toBe('closed');
    expect(unsettled['settled_at']).toBeNull();
    expect((await reservation(fixture.userId)).status).not.toBe('completed');

    const second = await reconcile(fixture.userId);
    expect(second).toMatchObject({ cutOff: 0, providerEnded: 0, settled: 1, pending: 0 });
    expect((await sessionRow(fixture.voiceSessionId))['settled_at']).not.toBeNull();
    expect((await reservation(fixture.userId)).status).toBe('completed');
    expect(provider.closesReceived).toBeGreaterThan(0);
  });

  it('retries ending a session it cut off when the sideband refuses, then marks it unreachable', async () => {
    const fixture = await startSession({
      ageSeconds: 200,
      fundedSeconds: LIVE_VOICE_BLOCK_SECONDS,
    });
    provider.refuseAttach = true;
    try {
      const first = await reconcile(fixture.userId);
      expect(first).toMatchObject({ cutOff: 1, providerEnded: 0, settled: 1, pending: 1 });
      expect((await sessionRow(fixture.voiceSessionId))['provider_end_attempts']).toBe(1);
      await reconcile(fixture.userId);
      const third = await reconcile(fixture.userId);
      expect(third).toMatchObject({ providerEnded: 1, pending: 0 });
      expect(await sessionRow(fixture.voiceSessionId)).toMatchObject({
        provider_end_result: 'unreachable',
        provider_end_attempts: 3,
      });
    } finally {
      provider.refuseAttach = false;
    }
  });
});
