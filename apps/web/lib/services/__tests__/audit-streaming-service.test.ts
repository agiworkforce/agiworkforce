import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const { mockAssertPublic } = vi.hoisted(() => ({ mockAssertPublic: vi.fn(async () => undefined) }));
vi.mock('@/lib/egress-policy', () => ({
  assertResolvedPublicHostname: mockAssertPublic,
  pinnedPublicFetch: vi.fn(),
}));

const { mockGetKeyValueStore } = vi.hoisted(() => ({
  mockGetKeyValueStore: vi.fn(() => null as unknown),
}));
vi.mock('@/lib/server/key-value', () => ({ getKeyValueStore: mockGetKeyValueStore }));

const { mockOrganizationKeyRing, mockKeyFence, testKeyRing } = vi.hoisted(() => {
  const ring = { active: { id: 'test-key', material: Buffer.alloc(32, 7) }, retired: [] };
  return {
    testKeyRing: ring,
    mockOrganizationKeyRing: vi.fn(async (_db?: unknown) => ({
      ring,
      source: 'platform_derived',
      descriptor: null,
      keyVersion: ring.active.id,
    })),
    mockKeyFence: vi.fn(
      async (
        db: unknown,
        _organizationId: string,
        _mode: string,
        run: (tx: unknown) => Promise<unknown>,
      ) => run(db),
    ),
  };
});
vi.mock('@/lib/server/organization-encryption-keys', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  organizationKeyRing: mockOrganizationKeyRing,
  withOrganizationKeyFence: mockKeyFence,
}));

import {
  createUpstashKeyValueStore,
  type KeyValueStore,
  type UpstashRedisLike,
} from '@agiworkforce/key-value';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { sealEnvelope } from '@/lib/crypto/envelope';

function asKeyValueStore(client: unknown): KeyValueStore {
  return createUpstashKeyValueStore(client as UpstashRedisLike);
}

import {
  AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY,
  AUDIT_STREAM_BATCH,
  AUDIT_STREAM_CONTINUITY_ALERT_MINUTES,
  auditStreamContinuity,
  AUDIT_STREAM_FAILURE_CEILING,
  deleteAuditDestination,
  setAuditDestinationEnabled,
  AUDIT_STREAM_SCHEMA,
  AUDIT_STREAM_SCHEMA_VERSION,
  drainAuditDestination,
  generateSigningSecret,
  hashSecret,
  hasActiveAuditStreamDestinations,
  rememberActiveAuditStreams,
  upsertAuditDestination,
} from '../audit-streaming-service';
import {
  AUDIT_SIGNATURE_HEADER,
  AUDIT_STREAM_MAX_BODY_BYTES,
  AUDIT_TIMESTAMP_HEADER,
  signPayload,
  verifySignature,
} from '../audit-streaming-proxy';
import { formatAuditEvent } from '../enterprise-audit-service';

const ORG = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-08-23T12:00:00.000Z');
const SIGNING_SECRET = 'fixture-audit-signing-secret';
const SIGNING_CIPHERTEXT = sealEnvelope(
  testKeyRing,
  SIGNING_SECRET,
  'versioned',
  `organization-audit-destination:${ORG}`,
);

function event(i: number, at = '2026-08-23T10:00:00.000Z') {
  return {
    id: `aaaaaaaa-aaaa-4aaa-8aaa-${String(i).padStart(12, '0')}`,
    organization_id: ORG,
    actor_user_id: 'user-1',
    surface: 'web',
    action: 'admin_policy_changed',
    resource_type: 'organization_admin_policy',
    resource_id: ORG,
    outcome: 'success',
    severity: 'info',
    metadata: {},
    created_at: at,
  };
}

function harness({
  destination = {
    endpoint_url: 'https://siem.example.test/hook',
    secret_ciphertext: SIGNING_CIPHERTEXT,
    last_delivered_at: null as string | null,
    last_delivered_id: null as string | null,
    last_delivered_position: null,
    consecutive_failures: 0,
  } as Record<string, unknown> | null,
  events = [event(1)],
  responseStatus = 202,
  fetchThrows = false,
} = {}) {
  const updates: unknown[][] = [];
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    const text = String(sql);
    if (/from public\.organization_audit_destinations/i.test(text)) {
      return destination ? [destination] : [];
    }
    if (/update public\.organization_audit_destinations/i.test(text)) {
      updates.push([text, ...(params ?? [])]);
      return [];
    }
    if (/from public\.enterprise_audit_events/i.test(text)) return events;
    return [];
  });

  const fetchImpl = vi.fn(async () => {
    if (fetchThrows) throw new Error('ECONNREFUSED');
    return {
      status: responseStatus,
      ok: responseStatus >= 200 && responseStatus < 300,
    } as Response;
  }) as unknown as typeof fetch;

  return {
    db: { query, execute: vi.fn() } as unknown as DatabaseAdapter,
    query,
    updates,
    fetchImpl,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockAssertPublic.mockResolvedValue(undefined);
  mockGetKeyValueStore.mockReturnValue(null);
});

describe('signing', () => {
  it('mints a secret that is returned once and stored only as a hash', () => {
    const minted = generateSigningSecret();
    expect(minted.secret).toHaveLength(64);
    expect(minted.hash).not.toBe(minted.secret);
    expect(minted.prefix).toBe(minted.secret.slice(0, 8));
  });

  it('binds the timestamp into the signature, not merely alongside it', () => {
    // Otherwise a captured delivery replays later with a fresh header.
    const a = signPayload('secret', '2026-08-23T12:00:00.000Z', '{}');
    const b = signPayload('secret', '2026-08-23T13:00:00.000Z', '{}');
    expect(a).not.toBe(b);
  });

  it('verifies a genuine signature and rejects a forged one', () => {
    const ts = NOW.toISOString();
    const sig = signPayload('secret', ts, '{"a":1}');
    expect(verifySignature('secret', ts, '{"a":1}', sig)).toBe(true);
    expect(verifySignature('secret', ts, '{"a":2}', sig)).toBe(false);
    expect(verifySignature('other', ts, '{"a":1}', sig)).toBe(false);
  });

  it('rejects a signature of the wrong length without throwing', () => {
    expect(verifySignature('secret', NOW.toISOString(), '{}', 'short')).toBe(false);
  });
});

describe('upsertAuditDestination', () => {
  it('refuses a URL that resolves to a private address', async () => {
    // A customer-supplied URL points wherever they say. Without this a
    // workspace could make the server fetch its own internal network.
    mockAssertPublic.mockRejectedValueOnce(new Error('blocked'));
    const h = harness();

    await expect(
      upsertAuditDestination(h.db, ORG, {
        endpointUrl: 'https://internal.test/hook',
        enabled: true,
        createdByUserId: 'user-1',
      }),
    ).rejects.toThrow();

    expect(h.query).not.toHaveBeenCalled();
  });

  it('stores a workspace-bound ciphertext and signs with the one-time secret it returns', async () => {
    const query = vi.fn(async (_sql: string, _params?: unknown[]) => [
      {
        organization_id: ORG,
        endpoint_url: 'https://siem.example.test/hook',
        secret_prefix: 'ignored',
        enabled: true,
        last_delivered_at: null,
        last_delivered_id: null,
        last_delivered_position: null,
        last_attempt_at: null,
        last_status: null,
        consecutive_failures: 0,
        created_at: NOW.toISOString(),
      },
    ]);
    const db = { query, execute: vi.fn() } as unknown as DatabaseAdapter;

    const saved = await upsertAuditDestination(db, ORG, {
      endpointUrl: 'https://siem.example.test/hook',
      enabled: true,
      createdByUserId: 'user-1',
    });

    const params = query.mock.calls[0]?.[1] ?? [];
    expect(params[2]).toBe(hashSecret(saved.secret));
    expect(params[3]).not.toBe(saved.secret);
    expect(String(params[3])).not.toContain(saved.secret);
  });

  it('resolves the ring and writes the ciphertext inside the sealing fence', async () => {
    const order: string[] = [];
    const tx = {
      query: vi.fn(async (sql: string) => {
        order.push(
          /insert into public\.organization_audit_destinations/i.test(sql) ? 'write' : 'other',
        );
        return [
          {
            organization_id: ORG,
            endpoint_url: 'https://siem.example.test/hook',
            secret_prefix: 'ignored',
            enabled: true,
            last_delivered_at: null,
            last_delivered_id: null,
            last_delivered_position: null,
            last_attempt_at: null,
            last_status: null,
            consecutive_failures: 0,
            created_at: NOW.toISOString(),
          },
        ];
      }),
    } as unknown as DatabaseAdapter;
    const db = { query: vi.fn(), execute: vi.fn() } as unknown as DatabaseAdapter;
    mockOrganizationKeyRing.mockImplementationOnce(async (resolvedAgainst: unknown) => {
      order.push(resolvedAgainst === tx ? 'ring-in-fence' : 'ring-outside-fence');
      return {
        ring: testKeyRing,
        source: 'platform_derived',
        descriptor: null,
        keyVersion: testKeyRing.active.id,
      };
    });
    mockKeyFence.mockImplementationOnce(async (_db, _org, mode, run) => {
      order.push(`fence:${mode}`);
      return run(tx);
    });

    await upsertAuditDestination(db, ORG, {
      endpointUrl: 'https://siem.example.test/hook',
      enabled: true,
      createdByUserId: 'user-1',
    });

    expect(order).toEqual(['fence:sealing', 'ring-in-fence', 'write']);
    expect(db.query).not.toHaveBeenCalled();
  });
});

describe('audit stream active-org redis marker', () => {
  function redisMock() {
    return { sadd: vi.fn(), srem: vi.fn(), scard: vi.fn() };
  }

  const insertRow = {
    organization_id: ORG,
    endpoint_url: 'https://siem.example.test/hook',
    secret_prefix: 'abcd1234',
    enabled: true,
    last_delivered_at: null,
    last_delivered_id: null,
    last_delivered_position: null,
    last_attempt_at: null,
    last_status: null,
    consecutive_failures: 0,
    created_at: NOW.toISOString(),
  };

  function upsertHarness() {
    const query = vi.fn(async () => [insertRow]);
    return { db: { query, execute: vi.fn() } as unknown as DatabaseAdapter, query };
  }

  it('marks the organization active in redis when enabling a destination', async () => {
    const redis = redisMock();
    mockGetKeyValueStore.mockReturnValue(asKeyValueStore(redis));
    const h = upsertHarness();

    await upsertAuditDestination(h.db, ORG, {
      endpointUrl: 'https://siem.example.test/hook',
      enabled: true,
      createdByUserId: 'user-1',
    });

    expect(redis.sadd).toHaveBeenCalledWith(AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY, ORG);
    expect(redis.srem).not.toHaveBeenCalled();
  });

  it('clears the organization from redis when disabling a destination', async () => {
    const redis = redisMock();
    mockGetKeyValueStore.mockReturnValue(asKeyValueStore(redis));
    const h = upsertHarness();

    await upsertAuditDestination(h.db, ORG, {
      endpointUrl: 'https://siem.example.test/hook',
      enabled: false,
      createdByUserId: 'user-1',
    });

    expect(redis.srem).toHaveBeenCalledWith(AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY, ORG);
    expect(redis.sadd).not.toHaveBeenCalled();
  });

  it('pauses a destination without minting a new secret, and clears the redis marker', async () => {
    const redis = redisMock();
    mockGetKeyValueStore.mockReturnValue(asKeyValueStore(redis));
    const query = vi.fn(async () => [{ ...insertRow, enabled: false }]);
    const db = { query, execute: vi.fn() } as unknown as DatabaseAdapter;

    const destination = await setAuditDestinationEnabled(db, ORG, false);

    expect(destination?.enabled).toBe(false);
    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).not.toMatch(/secret_hash/);
    expect(params).toEqual([ORG, false]);
    expect(redis.srem).toHaveBeenCalledWith(AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY, ORG);
  });

  it('answers null when there is no destination to pause', async () => {
    mockGetKeyValueStore.mockReturnValue(null);
    const db = { query: vi.fn(async () => []), execute: vi.fn() } as unknown as DatabaseAdapter;

    await expect(setAuditDestinationEnabled(db, ORG, true)).resolves.toBeNull();
  });

  it('clears the organization from redis on delete', async () => {
    const redis = redisMock();
    mockGetKeyValueStore.mockReturnValue(asKeyValueStore(redis));
    const query = vi.fn(async () => [{ organization_id: ORG }]);
    const db = { query, execute: vi.fn() } as unknown as DatabaseAdapter;

    const removed = await deleteAuditDestination(db, ORG);

    expect(removed).toBe(true);
    expect(redis.srem).toHaveBeenCalledWith(AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY, ORG);
  });

  it('does not block the save when redis is unavailable', async () => {
    mockGetKeyValueStore.mockReturnValue(null);
    const h = upsertHarness();

    await expect(
      upsertAuditDestination(h.db, ORG, {
        endpointUrl: 'https://siem.example.test/hook',
        enabled: true,
        createdByUserId: 'user-1',
      }),
    ).resolves.toBeDefined();
  });

  it('reports true when the active set is non-empty', async () => {
    const redis = redisMock();
    redis.scard.mockResolvedValue(2);
    mockGetKeyValueStore.mockReturnValue(asKeyValueStore(redis));

    await expect(hasActiveAuditStreamDestinations()).resolves.toBe(true);
  });

  it('reports none when the active set is empty or missing', async () => {
    const redis = redisMock();
    redis.scard.mockResolvedValue(0);
    mockGetKeyValueStore.mockReturnValue(asKeyValueStore(redis));

    await expect(hasActiveAuditStreamDestinations()).resolves.toBe(false);
  });

  it('saves an enabled destination whose redis marker write fails, and the next listing repairs it', async () => {
    const redis = redisMock();
    redis.sadd.mockRejectedValue(new Error('marker unavailable'));
    redis.scard.mockResolvedValue(0);
    mockGetKeyValueStore.mockReturnValue(asKeyValueStore(redis));
    const h = upsertHarness();

    const saved = await upsertAuditDestination(h.db, ORG, {
      endpointUrl: 'https://siem.example.test/hook',
      enabled: true,
      createdByUserId: 'user-1',
    });

    expect(saved.destination.enabled).toBe(true);
    expect(h.query).toHaveBeenCalledTimes(1);
    expect(redis.sadd).toHaveBeenCalledWith(AUDIT_STREAM_ACTIVE_ORGS_REDIS_KEY, ORG);

    redis.sadd.mockResolvedValue(1);
    await rememberActiveAuditStreams([ORG]);
    expect(redis.sadd).toHaveBeenCalledTimes(2);
  });

  it('reports null when redis is unavailable, so the caller falls through to Postgres', async () => {
    mockGetKeyValueStore.mockReturnValue(null);

    await expect(hasActiveAuditStreamDestinations()).resolves.toBeNull();
  });

  it('reports null instead of throwing when redis errors', async () => {
    const redis = redisMock();
    redis.scard.mockRejectedValue(new Error('redis down'));
    mockGetKeyValueStore.mockReturnValue(asKeyValueStore(redis));

    await expect(hasActiveAuditStreamDestinations()).resolves.toBeNull();
  });
});

/**
 * The cursor advances only through the event id: `last_delivered_at` is
 * resolved from that id inside the database, never sent as a parameter.
 */
function advancesCursor(sql: string): boolean {
  return /last_delivered_id = \$2/.test(sql);
}

describe('drainAuditDestination', () => {
  it('does nothing without an enabled destination', async () => {
    const h = harness({ destination: null });
    const result = await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    expect(result.status).toBe('skipped');
    expect(h.fetchImpl).not.toHaveBeenCalled();
  });

  it('skips a destination that has failed too many times running', async () => {
    // A dead endpoint retried forever would consume the drain and starve every
    // other workspace.
    const h = harness({
      destination: {
        endpoint_url: 'https://siem.example.test/hook',
        secret_ciphertext: SIGNING_CIPHERTEXT,
        last_delivered_at: null,
        last_delivered_id: null,
        last_delivered_position: null,
        consecutive_failures: AUDIT_STREAM_FAILURE_CEILING,
      },
    });
    const result = await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    expect(result.status).toBe('skipped');
    expect(h.fetchImpl).not.toHaveBeenCalled();
  });

  it('reports nothing due rather than sending an empty delivery', async () => {
    const h = harness({ events: [] });
    const result = await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    expect(result.status).toBe('nothing_due');
    expect(h.fetchImpl).not.toHaveBeenCalled();
  });

  it('fails closed until a pre-0269 destination rotates its signing secret', async () => {
    const h = harness({
      destination: {
        endpoint_url: 'https://siem.example.test/hook',
        secret_ciphertext: null,
        last_delivered_at: null,
        last_delivered_id: null,
        last_delivered_position: null,
        consecutive_failures: 0,
      },
    });

    const result = await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    expect(result).toMatchObject({ status: 'failed', delivered: 0 });
    expect(result.error).toMatch(/rotate its secret/i);
    expect(h.fetchImpl).not.toHaveBeenCalled();
    expect(h.updates.some((update) => String(update[0]).includes('consecutive_failures + 1'))).toBe(
      true,
    );
  });

  it('signs the delivery and advances the cursor on success', async () => {
    const h = harness();
    const result = await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    expect(result.status).toBe('delivered');
    expect(result.delivered).toBe(1);

    const [, init] = (h.fetchImpl as unknown as { mock: { calls: unknown[][] } }).mock.calls[0] as [
      string,
      RequestInit & { headers: Record<string, string> },
    ];
    expect(init.headers['X-AGI-Audit-Signature']).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(init.headers['X-AGI-Audit-Timestamp']).toBe(NOW.toISOString());
    expect(
      verifySignature(
        SIGNING_SECRET,
        NOW.toISOString(),
        String(init.body),
        init.headers['X-AGI-Audit-Signature']!.replace(/^sha256=/u, ''),
      ),
    ).toBe(true);

    const advanced = h.updates.find((u) => advancesCursor(String(u[0])));
    expect(advanced, 'the cursor must advance after a 2xx').toBeDefined();
  });

  it('names the schema on the envelope and on every exported record', async () => {
    const h = harness();
    await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    const [, init] = (h.fetchImpl as unknown as { mock: { calls: unknown[][] } }).mock.calls[0] as [
      string,
      RequestInit & { body: string },
    ];
    const payload = JSON.parse(init.body) as {
      schema: string;
      schemaVersion: number;
      events: Array<Record<string, unknown>>;
    };

    expect(payload.schema).toBe(AUDIT_STREAM_SCHEMA);
    expect(payload.schemaVersion).toBe(AUDIT_STREAM_SCHEMA_VERSION);
    expect(payload.events.length).toBeGreaterThan(0);
    for (const event of payload.events) {
      expect(event['schema_version']).toBe(AUDIT_STREAM_SCHEMA_VERSION);
    }
  });

  it('keeps the fields an already-configured receiver parses', async () => {
    const h = harness();
    await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    const [, init] = (h.fetchImpl as unknown as { mock: { calls: unknown[][] } }).mock.calls[0] as [
      string,
      RequestInit & { body: string },
    ];
    const payload = JSON.parse(init.body) as Record<string, unknown>;

    expect(payload['organizationId']).toBe(ORG);
    expect(payload['deliveredAt']).toBe(NOW.toISOString());
    expect(Array.isArray(payload['events'])).toBe(true);
  });

  it('HOLDS the cursor when delivery fails, so events are retried not dropped', async () => {
    // A stream that drops events on a transient error is worse than one that
    // repeats them: a receiver can deduplicate on the event id and cannot
    // recover what never arrived.
    const h = harness({ responseStatus: 500 });
    const result = await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    expect(result.status).toBe('failed');
    expect(h.updates.some((u) => advancesCursor(String(u[0])))).toBe(false);
    expect(h.updates.some((u) => String(u[0]).includes('consecutive_failures + 1'))).toBe(true);
  });

  it('holds the cursor when the endpoint is unreachable', async () => {
    const h = harness({ fetchThrows: true });
    const result = await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    expect(result.status).toBe('failed');
    expect(result.error).toContain('ECONNREFUSED');
    expect(h.updates.some((u) => advancesCursor(String(u[0])))).toBe(false);
  });

  it('re-validates the endpoint on every send, not only when it was saved', async () => {
    // A destination saved months ago may point at a hostname that now resolves
    // inward.
    const h = harness();
    await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });
    expect(mockAssertPublic).toHaveBeenCalledWith('https://siem.example.test/hook');
  });

  it('does not send when re-validation now refuses the endpoint', async () => {
    const h = harness();
    mockAssertPublic.mockRejectedValueOnce(new Error('blocked'));

    const result = await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });
    expect(h.fetchImpl).not.toHaveBeenCalled();
    expect(result.status).toBe('failed');
  });

  it('uses a keyset cursor with a tiebreak, not a timestamp alone', async () => {
    // created_at is not unique, and a burst sharing a millisecond is exactly
    // what a busy workspace produces.
    const h = harness({
      destination: {
        endpoint_url: 'https://siem.example.test/hook',
        secret_ciphertext: SIGNING_CIPHERTEXT,
        last_delivered_at: '2026-08-23T09:00:00.000Z',
        last_delivered_id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
        last_delivered_position: null,
        consecutive_failures: 0,
      },
    });
    await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    const read = h.query.mock.calls.find((c) =>
      /from public\.enterprise_audit_events/i.test(String(c[0])),
    );
    expect(String(read?.[0])).toContain(
      '(e.created_at, e.id) > (d.last_delivered_at, d.last_delivered_id)',
    );
    expect(String(read?.[0])).toContain('order by e.created_at asc, e.id asc');
  });

  it('never sends the cursor timestamp back as a parameter', async () => {
    // `timestamptz` holds microseconds; a JS Date holds milliseconds. Reading
    // the cursor out and passing it back truncates it, which lands the cursor
    // STRICTLY BEFORE the row it was taken from, so that row is selected
    // again on the next drain, and every drain after it, forever. Verified
    // against a real Postgres: a cursor written from `2026-08-24T00:11:25.812267Z`
    // came back as `.812`, and the same batch re-delivered on every run.
    const h = harness({
      destination: {
        endpoint_url: 'https://siem.example.test/hook',
        secret_ciphertext: SIGNING_CIPHERTEXT,
        last_delivered_at: new Date('2026-08-23T09:00:00.000Z'),
        last_delivered_id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
        last_delivered_position: null,
        consecutive_failures: 0,
      },
    });
    await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    const cursorParams = [
      ...h.query.mock.calls
        .filter((c) => /from public\.enterprise_audit_events/i.test(String(c[0])))
        .flatMap((c) => (c[1] as unknown[]) ?? []),
      ...h.updates.filter((u) => advancesCursor(String(u[0]))).flatMap((u) => u.slice(1)),
    ];

    expect(cursorParams.length).toBeGreaterThan(0);
    for (const param of cursorParams) {
      expect(param, 'a Date parameter has already lost the microseconds').not.toBeInstanceOf(Date);
      expect(
        typeof param === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(param),
        `an ISO timestamp parameter cannot carry microsecond precision: ${String(param)}`,
      ).toBe(false);
    }
  });

  it('bounds one delivery so a backlog cannot make a single POST enormous', async () => {
    const h = harness();
    await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    const read = h.query.mock.calls.find((c) =>
      /from public\.enterprise_audit_events/i.test(String(c[0])),
    );
    expect((read?.[1] as unknown[])[1]).toBe(AUDIT_STREAM_BATCH);
  });

  it('always binds the organization as the first parameter', async () => {
    const h = harness();
    await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });
    for (const [, params] of h.query.mock.calls) {
      expect((params as unknown[])[0]).toBe(ORG);
    }
  });
});

describe('audit continuity through a SIEM outage', () => {
  function continuityDb(rows: Record<string, unknown>[]): {
    db: DatabaseAdapter;
    query: ReturnType<typeof vi.fn>;
  } {
    const query = vi.fn(async () => rows);
    return { db: { query, execute: vi.fn() } as unknown as DatabaseAdapter, query };
  }

  it('reports the backlog a failing destination is holding rather than silence', async () => {
    const { db } = continuityDb([
      {
        organization_id: ORG,
        buffered: '250',
        oldest_undelivered_at: '2026-08-23T09:00:00.000Z',
        consecutive_failures: 7,
      },
    ]);

    const [continuity] = await auditStreamContinuity(db, NOW);

    expect(continuity?.buffered).toBe(250);
    expect(continuity?.eventsRetained).toBe(true);
    expect(continuity?.behindMinutes).toBe(180);
    expect(continuity?.alerting).toBe(true);
  });

  it('does not alert while the receiver is only briefly behind', async () => {
    const { db } = continuityDb([
      {
        organization_id: ORG,
        buffered: '3',
        oldest_undelivered_at: new Date(
          NOW.getTime() - (AUDIT_STREAM_CONTINUITY_ALERT_MINUTES - 5) * 60_000,
        ).toISOString(),
        consecutive_failures: 1,
      },
    ]);

    const [continuity] = await auditStreamContinuity(db, NOW);

    expect(continuity?.alerting).toBe(false);
  });

  it('reports a caught-up destination as holding nothing', async () => {
    const { db } = continuityDb([
      {
        organization_id: ORG,
        buffered: '0',
        oldest_undelivered_at: null,
        consecutive_failures: 0,
      },
    ]);

    const [continuity] = await auditStreamContinuity(db, NOW);

    expect(continuity?.buffered).toBe(0);
    expect(continuity?.behindMinutes).toBeNull();
    expect(continuity?.alerting).toBe(false);
  });

  it('counts only events past the destination cursor, not the whole audit log', async () => {
    const { db, query } = continuityDb([]);

    await auditStreamContinuity(db, NOW);

    const sql = String(query.mock.calls[0]?.[0]);
    expect(sql).toContain('d.last_delivered_at is null');
    expect(sql).toContain('(e.created_at, e.id) > (d.last_delivered_at, d.last_delivered_id)');
    expect(sql).toContain('d.enabled = true');
  });

  it('a failed delivery reports what it buffered instead of dropping it', async () => {
    const h = harness({ responseStatus: 503, events: [event(1), event(2), event(3)] });

    const result = await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });

    expect(result.status).toBe('failed');
    expect(result.buffered).toBe(3);
    expect(result.delivered).toBe(0);
  });
});

const SCHEMA_DOC = readFileSync(
  path.resolve(__dirname, '../../../../../docs/compliance/siem-event-schema.md'),
  'utf8',
);

const STREAM_EVENT_FIELDS = [
  'schema_version',
  'id',
  'organization_id',
  'actor_user_id',
  'surface',
  'action',
  'resource_type',
  'resource_id',
  'outcome',
  'severity',
  'metadata',
  'created_at',
];

describe('the published schema document', () => {
  it('names every field the streamed envelope actually carries', async () => {
    const h = harness();
    await drainAuditDestination(h.db, ORG, { now: NOW, fetchImpl: h.fetchImpl });
    const sent = JSON.parse(
      String((h.fetchImpl as unknown as Mock).mock.calls[0]?.[1]?.body),
    ) as Record<string, unknown> & { events: Record<string, unknown>[] };

    for (const field of Object.keys(sent)) {
      expect(SCHEMA_DOC, field).toContain(`\`${field}\``);
    }
    expect(Object.keys(sent.events[0]!).sort()).toEqual([...STREAM_EVENT_FIELDS].sort());
    for (const field of STREAM_EVENT_FIELDS) {
      expect(SCHEMA_DOC, field).toContain(`\`${field}\``);
    }
  });

  it('names every field the JSONL export carries, separately from the stream', () => {
    const exported = formatAuditEvent({
      id: 'id',
      organization_id: ORG,
      actor_user_id: null,
      surface: 'web',
      action: 'admin_policy_changed',
      resource_type: 'organization_admin_policy',
      resource_id: null,
      outcome: 'success',
      severity: 'info',
      metadata: null,
      created_at: '2026-08-23T10:00:00.000Z',
    });

    for (const field of Object.keys(exported)) {
      expect(SCHEMA_DOC, field).toContain(`\`${field}\``);
    }
    expect(SCHEMA_DOC).toContain('application/x-ndjson');
  });

  it('states the delivery limits that are declared in code', () => {
    expect(SCHEMA_DOC).toContain(AUDIT_STREAM_SCHEMA);
    expect(SCHEMA_DOC).toContain(`\`${AUDIT_STREAM_SCHEMA_VERSION}\``);
    expect(SCHEMA_DOC).toContain(String(AUDIT_STREAM_BATCH));
    expect(SCHEMA_DOC).toContain(String(AUDIT_STREAM_MAX_BODY_BYTES));
    expect(SCHEMA_DOC).toContain(String(AUDIT_STREAM_FAILURE_CEILING));
    expect(SCHEMA_DOC).toContain(String(AUDIT_STREAM_CONTINUITY_ALERT_MINUTES));
    expect(SCHEMA_DOC).toContain(AUDIT_TIMESTAMP_HEADER);
    expect(SCHEMA_DOC).toContain(AUDIT_SIGNATURE_HEADER);
  });
});

type ImportedModule0 = typeof import('@/lib/server/organization-encryption-keys');
