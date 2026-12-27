import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
// The member's stored memory switches are cleared on the service handle, never on the handle the
// caller holds, so the statements the credential cases scan below are exactly the ones they were.
const service = vi.hoisted(() => ({
  statements: [] as Array<{ sql: string; params: unknown[] }>,
  stillThere: false,
  failing: false,
  sharedAgents: [] as Array<{ id: string; successor: string }>,
  agentsMove: true,
}));
type NeonDbModule = typeof import('@/lib/server/neon-db');
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => {
    const query = async (sql: string, params: unknown[] = []) => {
      service.statements.push({ sql, params });
      if (/from public\.user_agents/i.test(sql)) return service.sharedAgents;
      if (/update public\.user_agents/i.test(sql)) {
        return service.agentsMove ? [{ id: params[0] }] : [];
      }
      if (service.failing) throw new Error('settings table unavailable');
      if (/^\s*select/i.test(sql) && service.stillThere) return [{ user_id: params[0] }];
      return [];
    };
    const execute = async (sql: string, params: unknown[] = []) => {
      service.statements.push({ sql, params });
      return 1;
    };
    return {
      query,
      execute,
      transaction: (work: (tx: unknown) => unknown) => work({ query, execute }),
    };
  },
}));

import { IdentityRequestRejectedError } from '@agiworkforce/identity';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { deprovisionMember } from '../deprovision-service';
import {
  orgSharedCatalogCache,
  orgSharedCacheKey,
} from '@/lib/connectors/org-shared-catalog-cache';

const USER = 'user-leaver';
const OTHER_USER = 'user-stays';
const ORG = '11111111-1111-4111-8111-111111111111';
const OTHER_ORG = '22222222-2222-4222-8222-222222222222';

interface ConnectorFixture {
  id: string;
  ownerUserId: string;
}

interface ShareFixture {
  organizationId: string;
  connectorRowId: string;
  sharedByUserId: string;
  orgShortId: string;
}

/** The leaver's own connector, shared into the workspace they are leaving. */
const LEAVER_SHARE: ShareFixture = {
  organizationId: ORG,
  connectorRowId: 'conn-leaver-this-org',
  sharedByUserId: USER,
  orgShortId: 'aaaaaaaaaa',
};

/** The leaver's own connector, shared into a workspace they are staying in. */
const LEAVER_OTHER_ORG_SHARE: ShareFixture = {
  organizationId: OTHER_ORG,
  connectorRowId: 'conn-leaver-other-org',
  sharedByUserId: USER,
  orgShortId: 'bbbbbbbbbb',
};

/**
 * A connector owned by someone who is staying, which reached this workspace
 * through the leaver. Ownership, not who pressed share, decides whose token is
 * about to be orphaned, so this one must survive.
 */
const COLLEAGUE_SHARE: ShareFixture = {
  organizationId: ORG,
  connectorRowId: 'conn-colleague',
  sharedByUserId: USER,
  orgShortId: 'cccccccccc',
};

const CONNECTORS: ConnectorFixture[] = [
  { id: LEAVER_SHARE.connectorRowId, ownerUserId: USER },
  { id: LEAVER_OTHER_ORG_SHARE.connectorRowId, ownerUserId: USER },
  { id: COLLEAGUE_SHARE.connectorRowId, ownerUserId: OTHER_USER },
];

const ALL_SHARES: ShareFixture[] = [LEAVER_SHARE, LEAVER_OTHER_ORG_SHARE, COLLEAGUE_SHARE];

function listed(id: string) {
  return {
    id,
    userId: USER,
    status: 'active',
    createdAt: null,
    lastActiveAt: null,
    expireAt: null,
    latestActivity: null,
  };
}

function identityStub({
  sessions: sessionIds = ['sess_1', 'sess_2'],
  totalCount = sessionIds.length,
  listThrows = false,
  failIds = [],
}: { sessions?: string[]; totalCount?: number; listThrows?: boolean; failIds?: string[] } = {}) {
  const revoked: string[] = [];
  return {
    revoked,
    identity: {
      listUserSessions: vi.fn(
        async (_userId: string, options: { offset?: number; limit?: number } = {}) => {
          if (listThrows) throw new Error('identity provider unavailable');
          const offset = options.offset ?? 0;
          const page = sessionIds.slice(offset, offset + (options.limit ?? 50)).map(listed);
          return { sessions: page, totalCount };
        },
      ),
      revokeSession: vi.fn(async (id: string) => {
        if (failIds.includes(id)) throw new Error('revoke failed');
        revoked.push(id);
      }),
    },
  };
}

/**
 * Reads the value a statement binds to a column, or null when the statement
 * does not constrain it at all. The share fixtures are filtered by exactly the
 * predicates the statement carries, the way Postgres would: a widened or
 * dropped bound returns the extra rows here too, instead of the stub quietly
 * answering with the rows the test hoped for.
 */
function boundValue(text: string, column: string, params: unknown[]): { value: unknown } | null {
  const match = new RegExp(`${column}\\s*=\\s*\\$(\\d+)`).exec(text);
  return match ? { value: params[Number(match[1]) - 1] } : null;
}

/**
 * A credential row and the workspace it was issued in. `null` is personal
 * scope, which no workspace admin may revoke.
 */
interface CredentialFixture {
  id: string;
  organizationId: string | null;
}

const DEVICE_TOKENS: CredentialFixture[] = [
  { id: 'd-this-org', organizationId: ORG },
  { id: 'd-other-org', organizationId: OTHER_ORG },
  { id: 'd-personal', organizationId: null },
];

const API_KEYS: CredentialFixture[] = [
  { id: 'k-this-org', organizationId: ORG },
  { id: 'k-personal', organizationId: null },
];

function dbStub({
  deviceRows = DEVICE_TOKENS,
  keyRows = API_KEYS,
  deviceThrows = false,
  keyThrows = false,
  activeWorkspace = ORG as string | null,
  settingsThrows = false,
  connectors = [] as ConnectorFixture[],
  shares = [] as ShareFixture[],
  discoveryThrows = false,
  unshareThrows = false,
  otherMembership = false,
} = {}) {
  const statements: string[] = [];
  /** Share rows still in the table, mutated by the unshare DELETE below. */
  const live: ShareFixture[] = [...shares];
  const ownerOf = (rowId: string) => connectors.find((c) => c.id === rowId)?.ownerUserId;

  /**
   * Applies the statement's own organization bound the way Postgres would, so
   * a revocation that drops or widens it revokes the extra rows here too
   * instead of the stub answering with the rows the test hoped for.
   */
  const revoked = (rows: CredentialFixture[], text: string, params: unknown[]) => {
    const bound = boundValue(text, 'organization_id', params);
    return rows
      .filter((row) => (bound ? row.organizationId === bound.value : true))
      .map((row) => ({ id: row.id }));
  };

  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    const text = String(sql);
    statements.push(text);
    if (/user_settings/.test(text)) {
      if (settingsThrows) throw new Error('settings table unavailable');
      return [{ organization_id: activeWorkspace }];
    }
    if (/organization_members/.test(text)) {
      return otherMembership ? [{ organization_id: OTHER_ORG }] : [];
    }
    if (/device_refresh_tokens/.test(text)) {
      if (deviceThrows) throw new Error('device table unavailable');
      return revoked(deviceRows, text, params);
    }
    if (/api_keys/.test(text)) {
      if (keyThrows) throw new Error('api key table unavailable');
      return revoked(keyRows, text, params);
    }
    if (/^\s*select/i.test(text) && /organization_shared_connectors/.test(text)) {
      if (discoveryThrows) throw new Error('share table unavailable');
      const org = boundValue(text, 's\\.organization_id', params);
      const owner = boundValue(text, 'c\\.user_id', params);
      const sharer = boundValue(text, 's\\.shared_by_user_id', params);
      return (
        live
          // The join to user_custom_connectors drops shares whose connector row
          // no longer exists.
          .filter((share) => ownerOf(share.connectorRowId) !== undefined)
          .filter((share) => (org ? share.organizationId === org.value : true))
          .filter((share) => (owner ? ownerOf(share.connectorRowId) === owner.value : true))
          .filter((share) => (sharer ? share.sharedByUserId === sharer.value : true))
          .map((share) => ({ connector_row_id: share.connectorRowId }))
      );
    }
    if (/^\s*delete\s+from\s+public\.organization_shared_connectors/i.test(text)) {
      if (unshareThrows) throw new Error('unshare failed');
      const [organizationId, connectorRowId] = params as [string, string];
      const index = live.findIndex(
        (share) =>
          share.organizationId === organizationId && share.connectorRowId === connectorRowId,
      );
      if (index === -1) return [];
      const [removed] = live.splice(index, 1);
      return [{ org_short_id: removed!.orgShortId }];
    }
    return [];
  });
  const execute = vi.fn(async (sql: string, _params: unknown[] = []) => {
    statements.push(String(sql));
  });
  const intentCalls = () =>
    [...query.mock.calls, ...execute.mock.calls].filter(([sql]) =>
      /mobile_intent_tokens/.test(String(sql)),
    );
  return {
    db: { query, execute } as unknown as DatabaseAdapter,
    query,
    statements,
    live,
    intentCalls,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  orgSharedCatalogCache.clear();
});

describe('deprovisionMember', () => {
  it('evicts the removed share from the same cache used for discovery, preserving other workspaces', async () => {
    const removedKey = orgSharedCacheKey(ORG, LEAVER_SHARE.connectorRowId);
    const retainedKey = orgSharedCacheKey(OTHER_ORG, LEAVER_OTHER_ORG_SHARE.connectorRowId);
    orgSharedCatalogCache.set(removedKey, { catalog: null, expiresAt: Date.now() + 60_000 });
    orgSharedCatalogCache.set(retainedKey, { catalog: null, expiresAt: Date.now() + 60_000 });
    const db = dbStub({ connectors: CONNECTORS, shares: ALL_SHARES });

    const result = await deprovisionMember(db.db, identityStub().identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.errors).toEqual([]);
    expect(result.sharedConnectorsUnshared).toBe(1);
    expect(orgSharedCatalogCache.has(removedKey)).toBe(false);
    expect(orgSharedCatalogCache.has(retainedKey)).toBe(true);
  });

  it('revokes the live session, device token, and API key this workspace issued', async () => {
    const identity = identityStub();
    const db = dbStub();

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.sessionsRevoked).toBe(2);
    expect(result.deviceTokensRevoked).toBe(1);
    expect(result.apiKeysRevoked).toBe(1);
    expect(result.errors).toEqual([]);
    expect(identity.revoked).toEqual(['sess_1', 'sess_2']);
  });

  describe('provider session page validation', () => {
    const invalidPages: [string, unknown][] = [
      ['missing page', undefined],
      ['null page', null],
      ['non-array page', { 0: listed('sess_invalid'), length: 1 }],
      ['sparse page', new Array(1)],
      ['null row', [null]],
      ['undefined row', [undefined]],
      ['primitive row', ['sess_invalid']],
      ['missing owner', [{ ...listed('sess_invalid'), userId: undefined }]],
      ['empty owner', [{ ...listed('sess_invalid'), userId: '' }]],
      ['non-string owner', [{ ...listed('sess_invalid'), userId: 123 }]],
      ['foreign owner', [{ ...listed('sess_invalid'), userId: OTHER_USER }]],
      ['padded owner', [{ ...listed('sess_invalid'), userId: ` ${USER} ` }]],
      ['inactive row', [{ ...listed('sess_invalid'), status: 'revoked' }]],
      ['missing status', [{ ...listed('sess_invalid'), status: undefined }]],
      ['wrong-case status', [{ ...listed('sess_invalid'), status: 'Active' }]],
      ['missing ID', [{ ...listed('sess_invalid'), id: undefined }]],
      ['non-string ID', [{ ...listed('sess_invalid'), id: 123 }]],
      ['empty ID', [listed('')]],
      ['blank ID', [listed('   ')]],
      ['padded ID', [listed(' sess_invalid ')]],
      ['duplicate ID', [listed('sess_duplicate'), listed('sess_duplicate')]],
      [
        'valid row before foreign row',
        [listed('sess_valid'), { ...listed('sess_foreign'), userId: OTHER_USER }],
      ],
    ];

    describe.each([0, 50])('invalid page at offset %i', (invalidOffset) => {
      it.each(invalidPages)('refuses %s without abandoning scoped cleanup', async (_name, rows) => {
        const identity = identityStub({
          sessions: Array.from({ length: 51 }, (_, index) => `sess_${index}`),
        });
        const list = identity.identity.listUserSessions.getMockImplementation()!;
        identity.identity.listUserSessions.mockImplementation(async (userId, options = {}) => {
          if (options.offset === invalidOffset) {
            return { sessions: rows as ReturnType<typeof listed>[], totalCount: 51 };
          }
          return list(userId, options);
        });
        const db = dbStub({
          otherMembership: true,
          connectors: CONNECTORS,
          shares: ALL_SHARES,
        });

        const result = await deprovisionMember(db.db, identity.identity, {
          userId: USER,
          organizationId: ORG,
        });

        expect(identity.identity.listUserSessions).toHaveBeenCalledTimes(
          invalidOffset === 0 ? 1 : 2,
        );
        expect(identity.identity.revokeSession).not.toHaveBeenCalled();
        expect(identity.revoked).toEqual([]);
        expect(result).toEqual({
          userId: USER,
          organizationId: ORG,
          sessionsRevoked: 0,
          sessionsFailed: 0,
          deviceTokensRevoked: 1,
          apiKeysRevoked: 1,
          sharedConnectorsUnshared: 1,
          errors: [
            'Could not list sessions, so none were revoked: Identity provider returned an invalid active session page',
          ],
        });
        expect(db.intentCalls()).toHaveLength(1);
        expect(db.intentCalls()[0]![1]).toEqual([USER, ORG]);
        expect(db.live).toEqual([LEAVER_OTHER_ORG_SHARE, COLLEAGUE_SHARE]);
      });
    });

    it.each([{ sessions: [] }, { sessions: ['opaque-provider-session'] }])(
      'preserves exact valid IDs and empty results $sessions',
      async ({ sessions }) => {
        const identity = identityStub({ sessions });
        const db = dbStub();

        const result = await deprovisionMember(db.db, identity.identity, {
          userId: USER,
          organizationId: ORG,
        });

        expect(identity.identity.listUserSessions).toHaveBeenCalledExactlyOnceWith(USER, {
          status: 'active',
          limit: 50,
          offset: 0,
        });
        expect(identity.identity.revokeSession.mock.calls).toEqual(sessions.map((id) => [id]));
        expect(result).toEqual({
          userId: USER,
          organizationId: ORG,
          sessionsRevoked: sessions.length,
          sessionsFailed: 0,
          deviceTokensRevoked: 1,
          apiKeysRevoked: 1,
          sharedConnectorsUnshared: 0,
          errors: [],
        });
      },
    );
  });

  it('revokes only the Ask from Siri tokens issued in the workspace being left', async () => {
    const db = dbStub({ activeWorkspace: OTHER_ORG, otherMembership: true });

    await deprovisionMember(db.db, identityStub().identity, { userId: USER, organizationId: ORG });

    const calls = db.intentCalls();
    expect(calls).toHaveLength(1);
    expect(String(calls[0]![0])).toMatch(/user_id = \$1 and organization_id = \$2/);
    expect(calls[0]![1]).toEqual([USER, ORG]);
  });

  it('revokes every Ask from Siri token when the sessions end and no other workspace remains', async () => {
    const db = dbStub();

    await deprovisionMember(db.db, identityStub().identity, { userId: USER, organizationId: ORG });

    const calls = db.intentCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0]![1]).toEqual([USER, null]);
  });

  it('keeps personal Ask from Siri tokens when the sessions end but another workspace remains', async () => {
    const db = dbStub({ otherMembership: true });

    await deprovisionMember(db.db, identityStub().identity, { userId: USER, organizationId: ORG });

    const calls = db.intentCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0]![1]).toEqual([USER, ORG]);
  });

  describe('credentials outside the workspace being left', () => {
    /**
     * WEB-SEC-SCAN-2026-09-09-F21. The authorization proved before this call is
     * owner or admin of ONE organization. Revoking every credential on the
     * account reached past it: an admin of any workspace the member had joined
     * could permanently revoke the developer keys and device credentials that
     * member uses for their personal account and for unrelated tenants. Without
     * the organization bound in each statement, every row below is revoked.
     */
    it('leaves the member’s personal and other-tenant credentials live', async () => {
      const identity = identityStub();
      const db = dbStub({ otherMembership: true });

      const result = await deprovisionMember(db.db, identity.identity, {
        userId: USER,
        organizationId: ORG,
      });

      expect(result.deviceTokensRevoked).toBe(1);
      expect(result.apiKeysRevoked).toBe(1);
      for (const sql of db.statements.filter((text) => /^\s*update/i.test(text))) {
        expect(sql, 'a revocation with no organization bound revokes the whole account').toMatch(
          /organization_id = \$2/,
        );
      }
    });

    it('does not sign the member out when they were working in another workspace', async () => {
      // A browser session carries no workspace, so revoking one on a removal
      // from an organization the member was not in signs them out of their own
      // account. The membership delete is what cuts this workspace off.
      const identity = identityStub();
      const db = dbStub({ activeWorkspace: OTHER_ORG });

      const result = await deprovisionMember(db.db, identity.identity, {
        userId: USER,
        organizationId: ORG,
      });

      expect(result.sessionsRevoked).toBe(0);
      expect(identity.revoked).toEqual([]);
      expect(identity.identity.listUserSessions).not.toHaveBeenCalled();
    });

    it('signs the member out when this workspace is the one they were working in', async () => {
      const identity = identityStub();
      const db = dbStub({ activeWorkspace: ORG });

      const result = await deprovisionMember(db.db, identity.identity, {
        userId: USER,
        organizationId: ORG,
      });

      expect(result.sessionsRevoked).toBe(2);
    });

    it('revokes sessions and says so when the active workspace cannot be read', async () => {
      const identity = identityStub();
      const db = dbStub({ settingsThrows: true });

      const result = await deprovisionMember(db.db, identity.identity, {
        userId: USER,
        organizationId: ORG,
      });

      expect(result.sessionsRevoked).toBe(2);
      expect(result.errors.join(' ')).toMatch(/without confirming/i);
    });
  });

  it('does not report zero sessions when it could not list them', async () => {
    // Reporting zero would read as "this user had no sessions", which is the
    // opposite of the truth and would let an administrator believe the leaver
    // was cut off.
    const identity = identityStub({ listThrows: true });
    const db = dbStub();

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.sessionsRevoked).toBe(0);
    expect(result.errors.join(' ')).toMatch(/could not list sessions/i);
  });

  it('still revokes local credentials when the identity provider is unavailable', async () => {
    // A provider outage must not leave the leaver's developer keys live as well.
    const identity = identityStub({ listThrows: true });
    const db = dbStub();

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.deviceTokensRevoked).toBe(1);
    expect(result.apiKeysRevoked).toBe(1);
  });

  it('still revokes sessions when the device table is unreachable', async () => {
    const identity = identityStub();
    const db = dbStub({ deviceThrows: true });

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.sessionsRevoked).toBe(2);
    expect(result.apiKeysRevoked).toBe(1);
    expect(result.errors.join(' ')).toMatch(/device tokens were not revoked/i);
  });

  it('reports sessions it failed to revoke rather than counting them as done', async () => {
    const identity = identityStub({ failIds: ['sess_2'] });
    const db = dbStub();

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.sessionsRevoked).toBe(1);
    expect(result.sessionsFailed).toBe(1);
    expect(result.errors.join(' ')).toMatch(/may still be live/i);
  });

  it('only touches credentials that are still live', async () => {
    const identity = identityStub();
    const db = dbStub({ otherMembership: true });
    await deprovisionMember(db.db, identity.identity, { userId: USER, organizationId: ORG });

    // Scoped to the credential-revocation writes this policed from the start.
    // The shared-connector steps run against a table that has no revoked_at
    // column and are asserted by behaviour in the cases below; re-revoking an
    // already-revoked token is what this one exists to catch.
    const revocations = db.statements.filter((sql) => /^\s*update/i.test(sql));
    expect(revocations).toHaveLength(3);
    for (const sql of revocations) {
      expect(sql).toMatch(/revoked_at is null/);
      expect(sql).toMatch(/user_id = \$1/);
      expect(sql).toMatch(/organization_id = \$2/);
    }
  });

  it('never deletes the account, only its credentials', async () => {
    // Removing a member from one workspace must not destroy their personal
    // account. They sign in again and land in personal scope.
    const identity = identityStub();
    const db = dbStub();
    await deprovisionMember(db.db, identity.identity, { userId: USER, organizationId: ORG });

    for (const sql of db.statements) {
      expect(sql).not.toMatch(/delete from/i);
      expect(sql).not.toMatch(/profiles/i);
    }
  });

  it.each([0, NaN, Infinity, -1])(
    'keeps direct deprovision enumeration independent of count %j',
    async (totalCount) => {
      const identity = identityStub({ sessions: ['sess_1'], totalCount });
      const db = dbStub();
      const result = await deprovisionMember(db.db, identity.identity, {
        userId: USER,
        organizationId: ORG,
      });
      expect(result.sessionsRevoked).toBe(1);
      expect(result.errors).toEqual([]);
      expect(identity.revoked).toEqual(['sess_1']);
    },
  );

  it('pages through more sessions than one request returns', async () => {
    const many = Array.from({ length: 51 }, (_, i) => `sess_${i}`);
    const identity = identityStub({ sessions: many });
    const db = dbStub();

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.sessionsRevoked).toBe(51);
    expect(identity.revoked).toEqual(many);
    expect(result.errors).toEqual([]);
    expect(identity.identity.listUserSessions).toHaveBeenCalledTimes(2);
    expect(identity.identity.listUserSessions).toHaveBeenNthCalledWith(2, USER, {
      status: 'active',
      limit: 50,
      offset: 50,
    });
  });

  it('accepts an exhausted final page within the session listing bound', async () => {
    const many = Array.from({ length: 499 }, (_, i) => `sess_${i}`);
    const identity = identityStub({ sessions: many });
    const db = dbStub();

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(identity.identity.listUserSessions).toHaveBeenCalledTimes(10);
    expect(result.sessionsRevoked).toBe(499);
    expect(result.sessionsFailed).toBe(0);
    expect(result.errors).toEqual([]);
    expect(identity.revoked).toEqual(many);
  });

  it.each([500, 501])(
    'reports uncertain session coverage after ten full pages with %i listed sessions',
    async (count) => {
      const many = Array.from({ length: count }, (_, i) => `sess_${i}`);
      const identity = identityStub({ sessions: many });
      const db = dbStub();

      const result = await deprovisionMember(db.db, identity.identity, {
        userId: USER,
        organizationId: ORG,
      });

      expect(identity.identity.listUserSessions).toHaveBeenCalledTimes(10);
      expect(identity.identity.listUserSessions).toHaveBeenNthCalledWith(10, USER, {
        status: 'active',
        limit: 50,
        offset: 450,
      });
      expect(identity.revoked).toEqual(many.slice(0, 500));
      expect(result.sessionsRevoked).toBe(500);
      expect(result.sessionsFailed).toBe(0);
      expect(result.errors).toEqual([
        'Session listing reached its limit; additional sessions may still be live.',
      ]);
      expect(result.deviceTokensRevoked).toBe(1);
      expect(result.apiKeysRevoked).toBe(1);
    },
  );

  it('preserves the listing-failure refusal after an earlier full page', async () => {
    const identity = identityStub({
      sessions: Array.from({ length: 51 }, (_, i) => `sess_${i}`),
    });
    const list = identity.identity.listUserSessions.getMockImplementation()!;
    identity.identity.listUserSessions.mockImplementation(async (userId, options = {}) => {
      if (options.offset === 50) throw new Error('second page unavailable');
      return list(userId, options);
    });
    const db = dbStub();

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(identity.identity.listUserSessions).toHaveBeenCalledTimes(2);
    expect(identity.identity.revokeSession).not.toHaveBeenCalled();
    expect(result.sessionsRevoked).toBe(0);
    expect(result.errors).toEqual([
      'Could not list sessions, so none were revoked: second page unavailable',
    ]);
    expect(result.deviceTokensRevoked).toBe(1);
    expect(result.apiKeysRevoked).toBe(1);
  });

  it('does not treat an underreported total count as proof of complete coverage', async () => {
    const identity = identityStub({
      sessions: Array.from({ length: 501 }, (_, i) => `sess_${i}`),
      totalCount: 1,
    });
    const db = dbStub();

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(identity.identity.listUserSessions).toHaveBeenCalledTimes(10);
    expect(result.sessionsRevoked).toBe(500);
    expect(result.errors).toEqual([
      'Session listing reached its limit; additional sessions may still be live.',
    ]);
  });

  it('reports both incomplete listing and attempted revocation failures', async () => {
    const identity = identityStub({
      sessions: Array.from({ length: 501 }, (_, i) => `sess_${i}`),
      failIds: ['sess_1'],
    });
    const db = dbStub();

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(identity.identity.listUserSessions).toHaveBeenCalledTimes(10);
    expect(identity.identity.revokeSession).toHaveBeenCalledTimes(500);
    expect(result.sessionsRevoked).toBe(499);
    expect(result.sessionsFailed).toBe(1);
    expect(result.errors).toEqual([
      'Session listing reached its limit; additional sessions may still be live.',
      '1 session(s) could not be revoked and may still be live.',
    ]);
  });

  it('does not report a session that is already gone as one that may still be live', async () => {
    const identity = identityStub({ sessions: ['sess_1', 'sess_2'] });
    identity.identity.revokeSession.mockRejectedValueOnce(
      new IdentityRequestRejectedError('Session not found', 'resource_not_found', true),
    );

    const result = await deprovisionMember(dbStub().db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result).toMatchObject({ sessionsRevoked: 1, sessionsFailed: 0, errors: [] });
  });

  it('does not list a large session set when another workspace is selected', async () => {
    const identity = identityStub({
      sessions: Array.from({ length: 501 }, (_, i) => `sess_${i}`),
    });
    const db = dbStub({ activeWorkspace: OTHER_ORG });

    const result = await deprovisionMember(db.db, identity.identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(identity.identity.listUserSessions).not.toHaveBeenCalled();
    expect(identity.identity.revokeSession).not.toHaveBeenCalled();
    expect(result.sessionsRevoked).toBe(0);
    expect(result.sessionsFailed).toBe(0);
    expect(result.errors).toEqual([]);
    expect(result.deviceTokensRevoked).toBe(1);
    expect(result.apiKeysRevoked).toBe(1);
  });

  describe('connectors the leaver shared with the workspace', () => {
    function run(overrides: Parameters<typeof dbStub>[0] = {}) {
      const identity = identityStub();
      const db = dbStub({ connectors: CONNECTORS, shares: ALL_SHARES, ...overrides });
      return {
        db,
        result: deprovisionMember(db.db, identity.identity, { userId: USER, organizationId: ORG }),
      };
    }

    /**
     * Every share row the discovery step decided to remove. Asserted directly
     * because the DELETE is itself organization-scoped: a discovery query that
     * had lost its organization bound would still leave the other workspace's
     * row in place, and only the attempt reveals it.
     */
    function unshareAttempts(db: ReturnType<typeof dbStub>) {
      return db.query.mock.calls
        .filter(([sql]) =>
          /^\s*delete\s+from\s+public\.organization_shared_connectors/i.test(String(sql)),
        )
        .map(([, params]) => params);
    }

    it('unshares the connector they own and shared with this workspace', async () => {
      // Their bearer token is the credential the session and key revocations
      // cannot reach: the org keeps invoking the tool with it until the share
      // row is gone.
      const { db, result } = run();

      expect((await result).sharedConnectorsUnshared).toBe(1);
      expect(db.live.map((share) => share.connectorRowId)).not.toContain(
        LEAVER_SHARE.connectorRowId,
      );
      expect(unshareAttempts(db)).toEqual([[ORG, LEAVER_SHARE.connectorRowId]]);
    });

    it('leaves the connector they share with a different workspace alone', async () => {
      // They are still a member there. Removing that share would deprovision a
      // workspace nobody asked about.
      const { db, result } = run();
      await result;

      expect(db.live).toContainEqual(LEAVER_OTHER_ORG_SHARE);
      expect(unshareAttempts(db)).not.toContainEqual([ORG, LEAVER_OTHER_ORG_SHARE.connectorRowId]);
    });

    it("leaves another member's connector shared with this workspace alone", async () => {
      // The leaver pressed share, but the token belongs to a colleague who is
      // staying, unsharing it would cut the workspace off from a live
      // connector for no reason.
      const { db, result } = run();

      expect((await result).sharedConnectorsUnshared).toBe(1);
      expect(db.live).toContainEqual(COLLEAGUE_SHARE);
      expect(unshareAttempts(db)).not.toContainEqual([ORG, COLLEAGUE_SHARE.connectorRowId]);
    });

    it('still reports the earlier revocations when unsharing fails', async () => {
      const { result } = run({ unshareThrows: true });
      const settled = await result;

      expect(settled.sessionsRevoked).toBe(2);
      expect(settled.deviceTokensRevoked).toBe(1);
      expect(settled.apiKeysRevoked).toBe(1);
      expect(settled.sharedConnectorsUnshared).toBe(0);
      expect(settled.errors.join(' ')).toMatch(/were not unshared/i);
    });

    it('still reports the earlier revocations when the shares cannot be listed', async () => {
      const { result } = run({ discoveryThrows: true });
      const settled = await result;

      expect(settled.sessionsRevoked).toBe(2);
      expect(settled.deviceTokensRevoked).toBe(1);
      expect(settled.apiKeysRevoked).toBe(1);
      expect(settled.errors.join(' ')).toMatch(/were not unshared/i);
    });
  });
});

describe('agents the leaver shared with the workspace', () => {
  const AGENT = '33333333-3333-4333-8333-333333333333';

  beforeEach(() => {
    service.statements.length = 0;
    service.sharedAgents = [{ id: AGENT, successor: OTHER_USER }];
    service.agentsMove = true;
  });
  afterEach(() => {
    service.sharedAgents = [];
    service.agentsMove = true;
  });

  it('move to the workspace owner on the service handle, limited to this workspace', async () => {
    const result = await deprovisionMember(dbStub().db, identityStub().identity, {
      userId: USER,
      organizationId: ORG,
    });

    const listed = service.statements.find((entry) => /from public\.user_agents/i.test(entry.sql));
    expect(listed?.params).toEqual([USER, ORG]);
    const moved = service.statements.find((entry) => /update public\.user_agents/i.test(entry.sql));
    expect(moved?.params).toEqual([AGENT, OTHER_USER, USER]);
    expect(result.errors).toEqual([]);
  });

  it('are reported when one could not be moved', async () => {
    service.agentsMove = false;

    const result = await deprovisionMember(dbStub().db, identityStub().identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.errors).toEqual([
      'Agents shared with the workspace were not all moved to its owner.',
    ]);
    expect(result.apiKeysRevoked).toBe(1);
  });
});

describe('the leaver’s stored memory switches for the workspace', () => {
  beforeEach(() => {
    service.statements.length = 0;
    service.stillThere = false;
    service.failing = false;
  });

  it('are deleted with the membership, for this member and this workspace only', async () => {
    const db = dbStub();

    const result = await deprovisionMember(db.db, identityStub().identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.errors).toEqual([]);
    const update = service.statements.find((entry) => /^\s*update/i.test(entry.sql));
    expect(update).toBeDefined();
    expect(update?.sql).toMatch(/update public\.user_settings/);
    expect(update?.sql).toMatch(/settings #- array\['workspace_memory', \$2::text\]/);
    expect(update?.sql).toMatch(/where user_id = \$1/);
    expect(update?.params).toEqual([USER, ORG]);
  });

  it('are deleted on the service handle, never on the handle the caller holds', async () => {
    const db = dbStub();

    await deprovisionMember(db.db, identityStub().identity, { userId: USER, organizationId: ORG });

    expect(db.statements.filter((sql) => /workspace_memory/.test(sql))).toEqual([]);
    expect(service.statements.some((entry) => /workspace_memory/.test(entry.sql))).toBe(true);
  });

  it('are reported, not hidden, when the record is still there after the delete', async () => {
    service.stillThere = true;
    const db = dbStub();

    const result = await deprovisionMember(db.db, identityStub().identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.errors.join(' ')).toMatch(/Memory switches for this workspace were not cleared/);
    expect(result.errors.join(' ')).toMatch(/still there/);
    expect(result.apiKeysRevoked).toBe(1);
  });

  it('are reported when the delete fails, and the other revocations still run', async () => {
    service.failing = true;
    const db = dbStub();

    const result = await deprovisionMember(db.db, identityStub().identity, {
      userId: USER,
      organizationId: ORG,
    });

    expect(result.errors.join(' ')).toMatch(/Memory switches for this workspace were not cleared/);
    expect(result.apiKeysRevoked).toBe(1);
    expect(result.deviceTokensRevoked).toBe(1);
  });

  it('are deleted on every path that ends a membership, because each one reaches deprovisionMember', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const callers = [
      'app/api/settings/organization/members/[userId]/route.ts',
      'app/api/settings/organization/leave/route.ts',
      'app/api/settings/team/[memberId]/route.ts',
      'lib/server/scim/scim-provisioning-service.ts',
      'lib/services/directory-sync-revocation.ts',
    ];
    for (const file of callers) {
      expect(readFileSync(join(process.cwd(), file), 'utf8'), file).toMatch(/deprovisionMember/);
    }
  });
});
