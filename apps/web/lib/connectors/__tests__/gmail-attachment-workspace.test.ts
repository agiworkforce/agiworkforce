import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StoredObjectTooLargeError } from '@/lib/server/object-storage';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  activeOrganization: vi.fn(),
  membership: vi.fn(),
  asset: vi.fn(),
  read: vi.fn(),
  fetch: vi.fn(),
  call: vi.fn(),
  db: {},
}));

vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  resolveConnectorAccessToken: mocks.access,
}));
vi.mock('@/lib/services/active-workspace-service', async () => ({
  ...(await vi.importActual<ActiveWorkspaceServiceModule>(
    '@/lib/services/active-workspace-service',
  )),

  resolveActiveOrganizationId: mocks.activeOrganization,
  resolveOrganizationMembershipId: mocks.membership,
}));
vi.mock('@/lib/server/media-assets', async () => ({
  ...(await vi.importActual<MediaAssetsModule>('@/lib/server/media-assets')),

  getActiveWorkspaceMediaAssetById: mocks.asset,
}));
vi.mock('@/lib/server/media-storage', async () => ({
  ...(await vi.importActual<MediaStorageModule>('@/lib/server/media-storage')),
  readStoredMedia: mocks.read,
}));
vi.mock('@/lib/server/neon-db', async () => ({
  ...(await vi.importActual<NeonDbModule>('@/lib/server/neon-db')),
  getNeonDb: () => mocks.db,
}));
vi.mock('@/lib/url-fetch/guarded-fetch', async () => ({
  ...(await vi.importActual<GuardedFetchModule>('@/lib/url-fetch/guarded-fetch')),

  createDeadline: () => ({ release: vi.fn() }),
  credentialedFetch: mocks.fetch,
}));

import {
  executeGmailAction,
  GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
  GMAIL_READ_ATTACHMENTS_ACTION,
  GMAIL_SEND_DRAFT_ACTION,
} from '../gmail-actions';
type ActiveWorkspaceServiceModule = typeof import('@/lib/services/active-workspace-service');
type MediaAssetsModule = typeof import('@/lib/server/media-assets');
type MediaStorageModule = typeof import('@/lib/server/media-storage');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type GuardedFetchModule = typeof import('@/lib/url-fetch/guarded-fetch');

const USER_ID = 'user-owner';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ORGANIZATION_ID = '22222222-2222-4222-8222-222222222222';
const ASSET_ID = '33333333-3333-4333-8333-333333333333';
const args = {
  to: ['recipient@example.com'],
  subject: 'Fixture',
  body: 'Fixture attachment',
  files: [`/api/files/${ASSET_ID}`],
};

function asset(organizationId: string | null = ORGANIZATION_ID) {
  return {
    id: ASSET_ID,
    userId: USER_ID,
    organizationId,
    deletedAt: null,
    storagePathname: 'media/fixture.txt',
    mimeType: 'text/plain',
    metadata: { filename: 'fixture.txt' },
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({
    status: 'ready',
    accessToken: 'fixture-token',
    tokenType: 'Bearer',
  });
  mocks.activeOrganization.mockResolvedValue(OTHER_ORGANIZATION_ID);
  mocks.membership.mockImplementation(async (_db, _userId, organizationId) => organizationId);
  mocks.asset.mockResolvedValue(asset());
  mocks.read.mockResolvedValue({ data: Buffer.from('fixture contents') });
  mocks.fetch.mockResolvedValue({
    ok: true,
    response: { ok: true, json: async () => ({ payload: {} }) },
  });
  mocks.call.mockResolvedValue({
    kind: 'result',
    result: { structuredContent: { id: 'fixture-draft' }, content: [] },
  });
});

describe('Gmail draft attachment workspace authority', () => {
  it('keeps the admitted organization despite a different saved selection', async () => {
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      args,
      ORGANIZATION_ID,
      mocks.call,
    );
    expect(result.isError).toBe(false);
    expect(mocks.activeOrganization).not.toHaveBeenCalled();
    expect(mocks.membership).toHaveBeenCalledWith(mocks.db, USER_ID, ORGANIZATION_ID);
    expect(mocks.asset).toHaveBeenCalledWith(USER_ID, ASSET_ID, mocks.db, {
      organizationId: ORGANIZATION_ID,
    });
    expect(mocks.read).toHaveBeenCalledWith('media/fixture.txt', 20_971_520);
    expect(mocks.call).toHaveBeenCalledOnce();
  });

  it('keeps explicit Personal authority without consulting saved selection', async () => {
    mocks.asset.mockResolvedValue(asset(null));
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      args,
      null,
      mocks.call,
    );
    expect(result.isError).toBe(false);
    expect(mocks.activeOrganization).not.toHaveBeenCalled();
    expect(mocks.membership).not.toHaveBeenCalled();
    expect(mocks.asset).toHaveBeenCalledWith(USER_ID, ASSET_ID, mocks.db, { organizationId: null });
  });

  it('resolves omitted legacy context once for the entire draft', async () => {
    mocks.asset.mockResolvedValue(asset(OTHER_ORGANIZATION_ID));
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      { ...args, files: [...args.files, ...args.files] },
      undefined,
      mocks.call,
    );
    expect(result.isError).toBe(false);
    expect(mocks.activeOrganization).toHaveBeenCalledExactlyOnceWith(mocks.db, USER_ID);
    expect(mocks.asset).toHaveBeenCalledTimes(2);
    expect(mocks.asset).toHaveBeenNthCalledWith(2, USER_ID, ASSET_ID, mocks.db, {
      organizationId: OTHER_ORGANIZATION_ID,
    });
  });

  it.each([
    ['foreign owner', { ...asset(), userId: 'another-owner' }],
    ['other workspace', asset(OTHER_ORGANIZATION_ID)],
    ['Personal asset', asset(null)],
    ['deleted asset', { ...asset(), deletedAt: '2026-11-01T00:00:00.000Z' }],
    ['missing storage path', { ...asset(), storagePathname: null }],
    ['missing asset', null],
  ])('refuses %s before reading bytes or creating a draft', async (_label, row) => {
    mocks.asset.mockResolvedValue(row);
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      args,
      ORGANIZATION_ID,
      mocks.call,
    );
    expect(result.isError).toBe(true);
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it('does not attach an organization asset to a Personal draft', async () => {
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      args,
      null,
      mocks.call,
    );
    expect(result.isError).toBe(true);
    expect(mocks.activeOrganization).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it.each(['revoked', 'unavailable'])('fails closed when membership is %s', async (failure) => {
    if (failure === 'revoked') mocks.membership.mockResolvedValue(null);
    else mocks.membership.mockRejectedValue(new Error('membership unavailable'));
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      args,
      ORGANIZATION_ID,
      mocks.call,
    );
    expect(result.isError).toBe(true);
    expect(mocks.activeOrganization).not.toHaveBeenCalled();
    expect(mocks.asset).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it.each([
    [GMAIL_SEND_DRAFT_ACTION, { draft_id: 'fixture-draft' }, 1, 0],
    [GMAIL_READ_ATTACHMENTS_ACTION, { message_id: 'fixture-message' }, 0, 1],
  ])('leaves %s independent of local attachment scope', async (action, input, calls, fetches) => {
    mocks.membership.mockRejectedValue(new Error('must not run'));
    const result = await executeGmailAction(USER_ID, action, input, ORGANIZATION_ID, mocks.call);
    expect(result.isError).toBe(false);
    expect(mocks.activeOrganization).not.toHaveBeenCalled();
    expect(mocks.membership).not.toHaveBeenCalled();
    expect(mocks.asset).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.call).toHaveBeenCalledTimes(calls);
    expect(mocks.fetch).toHaveBeenCalledTimes(fetches);
  });
});

// CONNECTOR-GMAIL-DIRECT-REST-01: the draft is created by the Gmail MCP server's create_draft,
// with each file in the server's attachment item shape.
describe('Gmail create_draft_with_attachments through the server', () => {
  it('passes each file as filename, MIME type and standard base64 content', async () => {
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      { ...args, cc: ['copy@example.com'] },
      ORGANIZATION_ID,
      mocks.call,
    );
    expect(JSON.parse(result.content)).toEqual({
      created: true,
      draftId: 'fixture-draft',
      attached: ['fixture.txt'],
    });
    expect(mocks.call).toHaveBeenCalledExactlyOnceWith('create_draft', {
      to: ['recipient@example.com'],
      cc: ['copy@example.com'],
      subject: 'Fixture',
      body: 'Fixture attachment',
      attachments: [
        {
          filename: 'fixture.txt',
          mimeType: 'text/plain',
          content: Buffer.from('fixture contents').toString('base64'),
        },
      ],
    });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('falls back to a generic MIME type for an unusable stored type', async () => {
    mocks.asset.mockResolvedValue({ ...asset(), mimeType: 'not a type' });
    await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      args,
      ORGANIZATION_ID,
      mocks.call,
    );
    const sent = mocks.call.mock.calls[0]?.[1] as { attachments: { mimeType: string }[] };
    expect(sent.attachments[0]?.mimeType).toBe('application/octet-stream');
  });

  it.each([
    [
      { kind: 'authorization', reason: 'insufficient_scope' },
      /agi_connector_authorization_required/,
    ],
    [{ kind: 'unreachable' }, /^Couldn't reach Gmail just now/],
    [{ kind: 'refused', content: 'Connector tool error: x' }, /^Connector tool error: x$/],
  ])('renders the server outcome %o in the tool error contract', async (outcome, pattern) => {
    mocks.call.mockResolvedValue(outcome);
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      args,
      ORGANIZATION_ID,
      mocks.call,
    );
    expect(result.isError).toBe(true);
    expect(result.content).toMatch(pattern);
  });
});

describe('Gmail aggregate attachment read budget', () => {
  const limit = 20_971_520;
  const twoFiles = { ...args, files: [...args.files, ...args.files] };

  it('passes the remaining aggregate budget to each read', async () => {
    mocks.read.mockResolvedValueOnce({ data: Buffer.from('first') });
    mocks.read.mockResolvedValueOnce({ data: Buffer.from('second') });
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      twoFiles,
      ORGANIZATION_ID,
      mocks.call,
    );
    expect(result.isError).toBe(false);
    expect(mocks.read).toHaveBeenNthCalledWith(1, 'media/fixture.txt', limit);
    expect(mocks.read).toHaveBeenNthCalledWith(2, 'media/fixture.txt', limit - 5);
    expect(mocks.call).toHaveBeenCalledOnce();
  });

  it.each([undefined, limit + 1])(
    'refuses unknown or oversized storage without posting: %s',
    async (size) => {
      mocks.read.mockRejectedValue(new StoredObjectTooLargeError('media/fixture.txt', limit, size));
      const result = await executeGmailAction(
        USER_ID,
        GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
        twoFiles,
        ORGANIZATION_ID,
        mocks.call,
      );
      expect(result.isError).toBe(true);
      expect(result.content).toContain(`${limit}-byte limit`);
      expect(result.content).not.toContain('add up to');
      expect(mocks.read).toHaveBeenCalledOnce();
      expect(mocks.call).not.toHaveBeenCalled();
    },
  );

  it('stops on cumulative overflow without loading subsequent files or posting', async () => {
    mocks.read.mockResolvedValueOnce({ data: Buffer.from('first') });
    mocks.read.mockRejectedValueOnce(new StoredObjectTooLargeError('media/fixture.txt', limit - 5));
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      {
        ...args,
        files: [...twoFiles.files, ...args.files],
      },
      ORGANIZATION_ID,
      mocks.call,
    );
    expect(result.isError).toBe(true);
    expect(mocks.read).toHaveBeenCalledTimes(2);
    expect(mocks.read).toHaveBeenNthCalledWith(2, 'media/fixture.txt', limit - 5);
    expect(mocks.call).not.toHaveBeenCalled();
  });

  it('allows an exact-cap attachment followed by an empty attachment', async () => {
    mocks.read.mockResolvedValueOnce({ data: Buffer.alloc(limit) });
    mocks.read.mockResolvedValueOnce({ data: Buffer.alloc(0) });
    const result = await executeGmailAction(
      USER_ID,
      GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
      twoFiles,
      ORGANIZATION_ID,
      mocks.call,
    );
    expect(result.isError).toBe(false);
    expect(mocks.read).toHaveBeenNthCalledWith(2, 'media/fixture.txt', 0);
    expect(mocks.call).toHaveBeenCalledOnce();
  });
});

type ImportedModule0 = typeof import('@/lib/connectors/oauth-access');
