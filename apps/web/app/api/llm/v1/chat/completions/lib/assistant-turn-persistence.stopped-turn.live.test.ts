// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { INSERT_ASSISTANT_TURN_SQL } from './assistant-turn-persistence';

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live = isLoopbackDatabase(liveDatabaseUrl);
const database = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;

afterAll(async () => {
  await database?.dispose();
});

class RollBack extends Error {}

const ON_SCREEN = 'The lighthouse keeper climbed';
const RUN_KEPT_GOING = `${ON_SCREEN} the stairs, lit the lamp and watched the ships pass all night.`;

interface StoredTurn {
  content: string;
  metadata: Record<string, unknown>;
}

async function serverWriteOver(
  stored: StoredTurn,
  write: { content: string; metadata: Record<string, unknown>; extendsStoppedTurn: boolean },
): Promise<StoredTurn> {
  let result: StoredTurn | undefined;
  const userId = `qa-stopped-turn-${randomUUID()}`;
  await database!
    .transaction(async (tx) => {
      const conversationId = randomUUID();
      const messageId = randomUUID();
      await tx.execute(`insert into public.web_conversations (id, user_id) values ($1, $2)`, [
        conversationId,
        userId,
      ]);
      await tx.execute(
        `insert into public.web_messages (id, conversation_id, role, content, metadata)
         values ($1, $2, 'assistant', $3, $4::jsonb)`,
        [messageId, conversationId, stored.content, JSON.stringify(stored.metadata)],
      );
      await tx.execute(INSERT_ASSISTANT_TURN_SQL, [
        messageId,
        conversationId,
        write.content,
        'fixture-model',
        'fixture-provider',
        10,
        20,
        JSON.stringify(write.metadata),
        userId,
        null,
        null,
        write.extendsStoppedTurn,
      ]);
      const [row] = await tx.query<StoredTurn>(
        `select content, metadata from public.web_messages where id = $1`,
        [messageId],
      );
      result = row;
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
  return result!;
}

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case rolls its transaction back.
describe.skipIf(!live)('the server write of a turn the reader stopped', () => {
  it('keeps the text the reader had when the run goes on writing after Stop', async () => {
    const row = await serverWriteOver(
      { content: ON_SCREEN, metadata: { finishReason: 'stopped' } },
      {
        content: RUN_KEPT_GOING,
        metadata: { serverPersisted: true, truncated: true },
        extendsStoppedTurn: false,
      },
    );

    expect(row.content).toBe(ON_SCREEN);
    expect(row.metadata).toMatchObject({
      serverPersisted: true,
      finishReason: 'stopped',
      truncated: true,
    });
  });

  it('keeps the stop when the run finished before it read the stop', async () => {
    const row = await serverWriteOver(
      { content: ON_SCREEN, metadata: { finishReason: 'stopped' } },
      {
        content: RUN_KEPT_GOING,
        metadata: { truncated: false, finishReason: 'stop' },
        extendsStoppedTurn: false,
      },
    );

    expect(row.content).toBe(ON_SCREEN);
    expect(row.metadata).toMatchObject({ finishReason: 'stopped', truncated: true });
  });

  it('takes the text of a Continue that ran to its end', async () => {
    const row = await serverWriteOver(
      { content: ON_SCREEN, metadata: { finishReason: 'stopped' } },
      {
        content: RUN_KEPT_GOING,
        metadata: { truncated: false, finishReason: 'stop' },
        extendsStoppedTurn: true,
      },
    );

    expect(row.content).toBe(RUN_KEPT_GOING);
    expect(row.metadata).toMatchObject({ finishReason: 'stop', truncated: false });
  });

  it('writes the run’s text over a turn nobody stopped', async () => {
    const row = await serverWriteOver(
      { content: ON_SCREEN, metadata: {} },
      {
        content: RUN_KEPT_GOING,
        metadata: { truncated: false, finishReason: 'stop' },
        extendsStoppedTurn: false,
      },
    );

    expect(row.content).toBe(RUN_KEPT_GOING);
    expect(row.metadata).toMatchObject({ finishReason: 'stop' });
  });
});
