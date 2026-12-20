import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  ConnectorToolUnsavedLevelsResponseSchema,
  connectorToolUnsavedLevelsPath,
  unsavedConnectorToolLevel,
} from '@agiworkforce/cloud-contracts';

const { mockGetUserScopedDb, mockQuery, mockLoadPermissions } = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockQuery: vi.fn(),
  mockLoadPermissions: vi.fn(),
}));

type RateLimitModule = typeof import('@/lib/rate-limit');
type RlsDbModule = typeof import('@/lib/server/rls-db');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: mockGetUserScopedDb,
}));
vi.mock('@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions', async (actual) => ({
  ...(await actual<PermissionsModule>()),
  loadConnectorToolPermissions: mockLoadPermissions,
}));

import {
  EMPTY_CONNECTOR_TOOL_PERMISSIONS,
  LOCKED_DOWN_CONNECTOR_TOOL_PERMISSIONS,
  withWorkspaceToolRules,
} from '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions';
import { GET } from '../route';

type PermissionsModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions');

function storedPolicy(defaultPolicy: string) {
  mockQuery.mockImplementation(async (sql: string) =>
    sql.includes('from public.user_settings')
      ? [{ settings: { 'tool-approvals': { defaultPolicy } } }]
      : [],
  );
}

async function levelsFor(connectorId: string, toolNames: string[]) {
  const response = await GET(
    new NextRequest(
      `http://localhost:3000${connectorToolUnsavedLevelsPath(connectorId, toolNames)}`,
    ),
  );
  expect(response.status).toBe(200);
  const body = ConnectorToolUnsavedLevelsResponseSchema.parse(await response.json());
  return (toolName: string) => unsavedConnectorToolLevel(body, connectorId, toolName);
}

beforeEach(() => {
  mockQuery.mockReset();
  mockLoadPermissions.mockReset();
  mockLoadPermissions.mockResolvedValue(EMPTY_CONNECTOR_TOOL_PERMISSIONS);
  mockGetUserScopedDb.mockResolvedValue({
    db: { query: mockQuery },
    userId: 'user-1',
    organizationId: 'org-1',
  });
});

describe('GET /api/connectors/permissions/unsaved-levels', () => {
  it('shows declared reads as allowed and the rest as asking under read-only auto-approval', async () => {
    storedPolicy('auto_approve_read_only');
    const level = await levelsFor('gmail', [
      'get_draft',
      'list_filters',
      'search_threads',
      'create_draft',
      'send_message',
      'trash_thread',
    ]);
    expect(level('get_draft')).toBe('allow');
    expect(level('list_filters')).toBe('allow');
    expect(level('search_threads')).toBe('allow');
    expect(level('create_draft')).toBe('ask');
    expect(level('send_message')).toBe('ask');
    expect(level('trash_thread')).toBe('ask');
    expect(mockLoadPermissions).toHaveBeenCalledWith(expect.anything(), 'user-1', 'org-1');
  });

  it('follows a workspace rule over the approval level', async () => {
    storedPolicy('auto_approve_read_only');
    mockLoadPermissions.mockResolvedValue(
      withWorkspaceToolRules(EMPTY_CONNECTOR_TOOL_PERMISSIONS, [
        { connectorId: 'google-drive', toolName: 'search_files', level: 'ask' },
        { connectorId: 'google-drive', toolName: 'read_file_content', level: 'deny' },
      ]),
    );
    const level = await levelsFor('google-drive', [
      'search_files',
      'read_file_content',
      'list_recent_files',
    ]);
    expect(level('search_files')).toBe('ask');
    expect(level('read_file_content')).toBe('deny');
    expect(level('list_recent_files')).toBe('allow');
  });

  it('shows every tool denied while connector tools are locked down', async () => {
    storedPolicy('auto_approve_read_only');
    mockLoadPermissions.mockResolvedValue(LOCKED_DOWN_CONNECTOR_TOOL_PERMISSIONS);
    const level = await levelsFor('google-calendar', ['list_events', 'create_event']);
    expect(level('list_events')).toBe('deny');
    expect(level('create_event')).toBe('deny');
  });

  it('shows every tool asking under Ask every time', async () => {
    storedPolicy('ask_every_time');
    const level = await levelsFor('google-calendar', ['list_events', 'search_events']);
    expect(level('list_events')).toBe('ask');
    expect(level('search_events')).toBe('ask');
  });

  it('refuses a request without a connector', async () => {
    const response = await GET(
      new NextRequest('http://localhost:3000/api/connectors/permissions/unsaved-levels?tool=x'),
    );
    expect(response.status).toBe(400);
  });
});
