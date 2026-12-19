import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  ConnectorToolUnsavedLevelsResponseSchema,
  unsavedConnectorToolLevel,
} from '@agiworkforce/cloud-contracts';

const { mockGetUserScopedDb, mockQuery } = vi.hoisted(() => ({
  mockGetUserScopedDb: vi.fn(),
  mockQuery: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/server/rls-db', () => ({ getUserScopedDb: mockGetUserScopedDb }));

import { GET } from '../route';

function storedPolicy(defaultPolicy: string | undefined) {
  mockQuery.mockImplementation(async (sql: string) =>
    sql.includes('from public.user_settings')
      ? [{ settings: defaultPolicy ? { 'tool-approvals': { defaultPolicy } } : {} }]
      : [],
  );
}

async function levels() {
  const response = await GET(
    new NextRequest('http://localhost:3000/api/connectors/permissions/unsaved-levels'),
  );
  expect(response.status).toBe(200);
  return ConnectorToolUnsavedLevelsResponseSchema.parse(await response.json());
}

beforeEach(() => {
  mockQuery.mockReset();
  mockGetUserScopedDb.mockResolvedValue({
    db: { query: mockQuery },
    userId: 'user-1',
    organizationId: null,
  });
});

describe('GET /api/connectors/permissions/unsaved-levels', () => {
  it('shows declared reads as running unasked under read-only auto-approval', async () => {
    storedPolicy('auto_approve_read_only');
    const body = await levels();
    for (const [connectorId, toolName] of [
      ['google-calendar', 'list_events'],
      ['google-drive', 'search_files'],
      ['google-contacts', 'search_contacts'],
      ['gmail', 'get_draft'],
      ['gmail', 'list_filters'],
    ] as const) {
      expect(unsavedConnectorToolLevel(body, connectorId, toolName), toolName).toBe('allow');
    }
  });

  it('keeps sends, connector writes and undeclared tools asking', async () => {
    storedPolicy('auto_approve_read_only');
    const body = await levels();
    for (const [connectorId, toolName] of [
      ['gmail', 'send_message'],
      ['gmail', 'create_draft'],
      ['google-calendar', 'create_event'],
      ['google-drive', 'create_file'],
      ['google-drive', 'trash_file'],
      ['fixture-custom', 'search'],
    ] as const) {
      expect(unsavedConnectorToolLevel(body, connectorId, toolName), toolName).toBe('ask');
    }
  });

  it('shows every tool asking under Ask every time', async () => {
    storedPolicy('ask_every_time');
    expect((await levels()).runsUnasked).toEqual({});
  });
});
