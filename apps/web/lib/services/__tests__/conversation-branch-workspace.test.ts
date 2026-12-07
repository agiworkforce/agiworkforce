import { describe, expect, it, vi } from 'vitest';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { StatementScanPostgres, type Row } from './statement-scan-postgres';

type IndexArtifactsModule =
  typeof import('@/app/api/chat/conversations/[id]/messages/lib/index-artifacts');

vi.mock(
  '@/app/api/chat/conversations/[id]/messages/lib/index-artifacts',
  async (importOriginal) => ({
    ...(await importOriginal<IndexArtifactsModule>()),
    scheduleArtifactIndexing: vi.fn(),
  }),
);

const { forkConversation, listConversationBranchGroups } =
  await import('../conversation-branch-service');

const USER = 'user_owner';
const WORKSPACE = '77777777-7777-4777-8777-777777777777';
const OTHER_WORKSPACE = '88888888-8888-4888-8888-888888888888';
const SOURCE = '11111111-1111-4111-8111-111111111111';
const FORK_POINT = '22222222-2222-4222-8222-222222222222';
const REQUEST = '44444444-4444-4444-8444-444444444444';

function conversation(id: string, organizationId: string | null): Row {
  return {
    id,
    user_id: USER,
    organization_id: organizationId,
    title: 'Source',
    model: 'model',
    project_id: null,
    pinned: false,
    starred: false,
    archived: false,
    is_temporary: false,
    created_at: '2026-09-01T00:00:00.000Z',
    updated_at: '2026-09-01T00:00:00.000Z',
    deleted_at: null,
  };
}

/** A conversation held in WORKSPACE, read through a connection admitted to `claimed`. */
function connection(claimed: string | null) {
  return new StatementScanPostgres(
    {
      web_conversations: [conversation(SOURCE, WORKSPACE)],
      web_messages: [
        {
          id: FORK_POINT,
          conversation_id: SOURCE,
          role: 'user',
          content: 'the turn being forked',
          model: 'model',
          provider: 'provider',
          input_tokens: 1,
          output_tokens: 1,
          cost_cents: 0,
          metadata: null,
          created_at: '2026-09-01T00:00:00.000Z',
          deleted_at: null,
        },
      ],
      media_assets: [],
      conversation_branches: [],
      conversation_branch_messages: [],
    },
    claimed,
  );
}

function fork(db: StatementScanPostgres) {
  return forkConversation(db as unknown as DatabaseAdapter, USER, {
    sourceConversationId: SOURCE,
    messageId: FORK_POINT,
    requestId: REQUEST,
  });
}

describe('conversation branches stay in the workspace they were made in', () => {
  it('forks a conversation of the admitted workspace into that workspace', async () => {
    const db = connection(WORKSPACE);

    const target = await fork(db);

    const stored = db.rowsIn('web_conversations').find((row) => row['id'] === target.id);
    expect(stored?.['organization_id']).toBe(WORKSPACE);
  });

  it.each([
    ['Personal', null],
    ['another workspace', OTHER_WORKSPACE],
  ])('does not fork a conversation of a different workspace from %s', async (_label, admitted) => {
    const db = connection(admitted);

    await expect(fork(db)).rejects.toThrow(/Conversation not found/);
    expect(db.rowsIn('web_conversations')).toHaveLength(1);
  });

  it('does not list the branches of a conversation held in another workspace', async () => {
    const db = connection(OTHER_WORKSPACE);

    await expect(
      listConversationBranchGroups(db as unknown as DatabaseAdapter, USER, SOURCE),
    ).rejects.toThrow(/Conversation not found/);
  });
});
