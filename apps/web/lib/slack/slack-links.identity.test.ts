import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

vi.mock('server-only', () => ({}));
vi.mock('./slack-runs', async (importOriginal) => ({
  ...(await importOriginal<SlackRunsModule>()),
  stopParkedSlackTasks: vi.fn(),
}));

import {
  consumeSlackLinkRequest,
  decodeSlackLinkState,
  encodeSlackLinkState,
  resolveSlackRunOwner,
} from './slack-links';
type SlackRunsModule = typeof import('./slack-runs');

const TOKEN = 'a'.repeat(43);

function database(rows: unknown[]) {
  const query = vi.fn(async () => rows);
  return { db: { query } as unknown as DatabaseAdapter, query };
}

describe('consuming a Slack link request', () => {
  it('uses the request up only for the Slack user and workspace that signed in', async () => {
    const { db, query } = database([]);

    await expect(
      consumeSlackLinkRequest(db, TOKEN, { teamId: 'T1', slackUserId: 'U1' }),
    ).resolves.toBeNull();

    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toMatch(/request\.slack_user_id = \$2/);
    expect(sql).toMatch(/installation\.team_id = \$3/);
    expect(params.slice(1)).toEqual(['U1', 'T1']);
  });
});

describe('the Slack link state', () => {
  const state = {
    state: 's'.repeat(43),
    nonce: 'n'.repeat(43),
    token: TOKEN,
    organizationId: null,
  };

  it('round-trips through a host cookie value', () => {
    const encoded = encodeSlackLinkState(state);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]{1,512}$/);
    expect(decodeSlackLinkState(encoded)).toEqual(state);
  });

  it('reads nothing from a value it did not write', () => {
    expect(decodeSlackLinkState(null)).toBeNull();
    expect(decodeSlackLinkState('not-json')).toBeNull();
    const extra = Buffer.from(JSON.stringify({ ...state, admin: true })).toString('base64url');
    expect(decodeSlackLinkState(extra)).toBeNull();
  });
});

describe('the owner of a parked Slack run', () => {
  it('reads account and workspace standing for the run and its link', async () => {
    const { db, query } = database([
      { link_id: 'link-1', organization_id: null, account_may_act: true, member_may_act: true },
    ]);

    await expect(resolveSlackRunOwner(db, { runId: 'run-1', userId: 'user-1' })).resolves.toEqual({
      status: 'linked',
      linkId: 'link-1',
      userId: 'user-1',
      organizationId: null,
    });
    const [sql, params] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toContain('erasure_tombstones');
    expect(sql).toContain('organization_members');
    expect(sql).toContain('run.organization_id');
    expect(params.slice(0, 2)).toEqual(['run-1', 'user-1']);
  });

  it.each([
    [{ link_id: null, account_may_act: true, member_may_act: true }, 'unlinked'],
    [{ link_id: 'link-1', account_may_act: false, member_may_act: true }, 'account_unavailable'],
    [{ link_id: 'link-1', account_may_act: true, member_may_act: false }, 'workspace_left'],
  ])('refuses %j as %s', async (row, status) => {
    const { db } = database([{ organization_id: null, ...row }]);
    await expect(resolveSlackRunOwner(db, { runId: 'run-1', userId: 'user-1' })).resolves.toEqual({
      status,
    });
  });

  it('answers nothing for a run the user does not own', async () => {
    const { db } = database([]);
    await expect(
      resolveSlackRunOwner(db, { runId: 'run-1', userId: 'user-1' }),
    ).resolves.toBeNull();
  });
});
