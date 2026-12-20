import { describe, expect, it, vi } from 'vitest';

import {
  clampVoicePace,
  closeExpiredVoiceSessions,
  closeVoiceSession,
  createVoiceSession,
  getActiveVoiceSessionForConversation,
  listVoiceSessionHistory,
  meteredVoiceSessionSeconds,
  updateVoiceSessionSettings,
  VOICE_PACE_DEFAULT,
  type VoiceSessionDb,
} from '../voice-session-store';

const ROW = {
  id: 'vs_1',
  user_id: 'user_1',
  organization_id: null,
  conversation_id: 'conv_1',
  provider: 'openai',
  provider_session_id: 'sess_1',
  model_id: 'live-model',
  surface: 'web' as const,
  voice: 'alloy',
  language: null,
  pace: '1.00',
  active_tools: ['web_search'],
  last_turn_id: null,
  status: 'active' as const,
  close_reason: null,
  started_at: '2026-09-18T00:00:00.000Z',
  last_seen_at: '2026-09-18T00:00:00.000Z',
  closed_at: null,
};

function stubDb(results: unknown[][]): { db: VoiceSessionDb; calls: Array<[string, unknown[]]> } {
  const calls: Array<[string, unknown[]]> = [];
  const queue = [...results];
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    calls.push([sql, params]);
    return (queue.shift() ?? []) as never[];
  });
  return { db: { query } as VoiceSessionDb, calls };
}

describe('clampVoicePace', () => {
  it('holds the pace inside the range the session can negotiate', () => {
    expect(clampVoicePace(undefined)).toBe(VOICE_PACE_DEFAULT);
    expect(clampVoicePace(Number.NaN)).toBe(VOICE_PACE_DEFAULT);
    expect(clampVoicePace(0.1)).toBe(0.25);
    expect(clampVoicePace(9)).toBe(4);
    expect(clampVoicePace(1.234)).toBe(1.23);
  });
});

describe('createVoiceSession', () => {
  it('records the session under the id its reservation was named by', async () => {
    const { db, calls } = stubDb([[ROW]]);
    const record = await createVoiceSession({
      db,
      id: 'vs_1',
      userId: 'user_1',
      organizationId: null,
      conversationId: 'conv_1',
      provider: 'openai',
      providerSessionId: 'sess_1',
      modelId: 'live-model',
      surface: 'web',
      voice: 'alloy',
      language: null,
      pace: 1,
      activeTools: ['web_search'],
      fundedSeconds: 60,
      backendModelId: 'backend-model',
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toContain('insert into public.voice_sessions');
    expect(calls[0]?.[1]?.[11]).toBe('vs_1');
    expect(calls[0]?.[1]?.[12]).toBe(60);
    // The backend it delegates to also prices it until a dearer one (0447).
    expect(calls[0]?.[1]?.[13]).toBe('backend-model');
    expect(calls[0]?.[0]).toContain('$13, $14, $14)');
    expect(record).toMatchObject({
      id: 'vs_1',
      conversationId: 'conv_1',
      providerSessionId: 'sess_1',
      pace: 1,
      activeTools: ['web_search'],
    });
  });

  it('clamps the pace it writes rather than trusting the caller', async () => {
    const { db, calls } = stubDb([[ROW]]);
    await createVoiceSession({
      db,
      id: 'vs_1',
      userId: 'user_1',
      organizationId: null,
      conversationId: 'conv_1',
      provider: 'openai',
      providerSessionId: 'sess_1',
      modelId: 'live-model',
      surface: 'web',
      voice: 'alloy',
      language: 'fr',
      pace: 99,
      activeTools: [],
      fundedSeconds: 60,
      backendModelId: 'backend-model',
    });
    expect(calls[0]?.[1]?.[9]).toBe(4);
  });
});

describe('lookup and update', () => {
  it('finds the open session for a conversation', async () => {
    const { db, calls } = stubDb([[ROW]]);
    const record = await getActiveVoiceSessionForConversation(db, 'user_1', 'conv_1');
    expect(calls[0]?.[0]).toContain("status = 'active'");
    expect(calls[0]?.[1]).toEqual(['user_1', 'conv_1']);
    expect(record?.providerSessionId).toBe('sess_1');
  });

  it('returns null when the conversation has no open session', async () => {
    const { db } = stubDb([[]]);
    expect(await getActiveVoiceSessionForConversation(db, 'user_1', 'conv_2')).toBeNull();
  });

  it('distinguishes clearing the language from leaving it alone', async () => {
    const cleared = stubDb([[{ ...ROW, language: null }]]);
    await updateVoiceSessionSettings({
      db: cleared.db,
      userId: 'user_1',
      providerSessionId: 'sess_1',
      language: null,
    });
    expect(cleared.calls[0]?.[1]?.[3]).toBe(true);

    const untouched = stubDb([[ROW]]);
    await updateVoiceSessionSettings({
      db: untouched.db,
      userId: 'user_1',
      providerSessionId: 'sess_1',
      pace: 1.25,
    });
    expect(untouched.calls[0]?.[1]?.[3]).toBe(false);
    expect(untouched.calls[0]?.[1]?.[5]).toBe(1.25);
  });

  it('records the language a mid-session switch negotiated', async () => {
    const { db } = stubDb([[{ ...ROW, language: 'es' }]]);
    const record = await updateVoiceSessionSettings({
      db,
      userId: 'user_1',
      providerSessionId: 'sess_1',
      language: 'es',
    });
    expect(record?.language).toBe('es');
  });
});

describe('close and history', () => {
  it('closes only an open session and keeps its transcript pointer', async () => {
    const { db, calls } = stubDb([
      [{ ...ROW, status: 'closed', closed_at: '2026-09-18T00:05:00.000Z', last_turn_id: 'turn_9' }],
    ]);
    const record = await closeVoiceSession({
      db,
      userId: 'user_1',
      providerSessionId: 'sess_1',
      reason: 'close_requested',
      lastTurnId: 'turn_9',
    });
    expect(calls[0]?.[0]).toContain("status = 'active'");
    expect(record?.status).toBe('closed');
    expect(record?.lastTurnId).toBe('turn_9');
  });

  it('lists the account voice sessions newest first within a bounded limit', async () => {
    const { db, calls } = stubDb([[ROW]]);
    const history = await listVoiceSessionHistory(db, 'user_1', 5_000);
    expect(calls[0]?.[0]).toContain('order by started_at desc');
    expect(calls[0]?.[1]?.[1]).toBe(200);
    expect(history).toHaveLength(1);
  });
});

describe('closeExpiredVoiceSessions', () => {
  it('closes every session that has not been seen within the span one block covers', async () => {
    const { db, calls } = stubDb([[ROW, { ...ROW, id: 'vs_2' }]]);
    const closed = await closeExpiredVoiceSessions({
      db,
      userId: 'user_1',
      maxOpenSeconds: 600,
    });
    expect(closed.map((record) => record.id)).toEqual(['vs_1', 'vs_2']);
    const [sql, params] = calls[0] ?? ['', []];
    expect(sql).toContain("status = 'active'");
    expect(sql).toContain('last_seen_at <= now() - make_interval');
    expect(sql).not.toContain('started_at <=');
    expect(sql).toContain('closed_at = last_seen_at,');
    expect(params[0]).toBe('user_1');
    expect(params[1]).toBe(600);
    expect(params[2]).toBe('expired');
    expect(params[3]).toBe(100);
  });

  it('sweeps every user when no user is named', async () => {
    const { db, calls } = stubDb([[]]);
    await closeExpiredVoiceSessions({ db, userId: null, maxOpenSeconds: 600, limit: 25 });
    expect(calls[0]?.[0]).toContain('$1::text is null or user_id = $1');
    expect(calls[0]?.[1]?.[0]).toBeNull();
    expect(calls[0]?.[1]?.[3]).toBe(25);
  });

  it('never opens the window wider than a whole second', async () => {
    const { db, calls } = stubDb([[]]);
    await closeExpiredVoiceSessions({ db, userId: 'user_1', maxOpenSeconds: 0.2 });
    expect(calls[0]?.[1]?.[1]).toBe(1);
  });
});

describe('meteredVoiceSessionSeconds', () => {
  const startedAt = '2026-09-18T00:00:00.000Z';
  const nowMs = Date.parse('2026-09-18T00:03:04.000Z');

  it('bills the span the record proves when the client reported less', () => {
    expect(meteredVoiceSessionSeconds({ startedAt, closedAt: null }, 0, nowMs)).toBe(184);
  });

  it('keeps a report the record cannot account for', () => {
    expect(meteredVoiceSessionSeconds({ startedAt, closedAt: null }, 400, nowMs)).toBe(400);
  });

  it('stops counting at the moment the session closed', () => {
    const closedAt = '2026-09-18T00:01:00.000Z';
    expect(meteredVoiceSessionSeconds({ startedAt, closedAt }, 0, nowMs)).toBe(60);
  });

  it('falls back to the report when the record carries no usable start', () => {
    expect(meteredVoiceSessionSeconds({ startedAt: 'never', closedAt: null }, 12, nowMs)).toBe(12);
  });
});

describe('record instants from the driver', () => {
  // The driver parses a timestamptz into a Date; its string form keeps whole seconds only.
  const driverRow = {
    ...ROW,
    status: 'closed' as const,
    started_at: new Date('2026-09-18T00:00:00.200Z'),
    last_seen_at: new Date('2026-09-18T00:00:59.900Z'),
    closed_at: new Date('2026-09-18T00:00:59.900Z'),
  };

  it('carries each instant as ISO text to the millisecond, as the response serialised the Date', async () => {
    const { db } = stubDb([[driverRow]]);
    const [record] = await listVoiceSessionHistory(db, 'user_1');
    expect(record?.startedAt).toBe('2026-09-18T00:00:00.200Z');
    expect(record?.closedAt).toBe('2026-09-18T00:00:59.900Z');
    expect(JSON.stringify(record?.startedAt)).toBe(JSON.stringify(driverRow.started_at));
  });

  it('bills the span between those instants, rounded up, not between their whole seconds', async () => {
    const { db } = stubDb([[driverRow]]);
    const [record] = await listVoiceSessionHistory(db, 'user_1');
    expect(meteredVoiceSessionSeconds(record!, 0, Date.now())).toBe(60);
  });
});
