import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  activePathMessages,
  continuationSourceDigest,
  conversationContinuationSchemaReady,
  readConversationContinuation,
  resetConversationContinuationSchemaProbeForTests,
  resolveContinuedFrom,
  type StoredPathMessage,
} from './conversation-continuation';

const ORIGINAL = '0190a000-0000-7000-8000-0000000000aa';
const CONTINUATION = '0190a000-0000-7000-8000-0000000000cc';

/** A stub adapter that answers every statement with `rows`. */
function db(rows: unknown[]) {
  const query = vi.fn(async (..._args: unknown[]) => rows);
  return { query } as unknown as { query: typeof query } & Pick<DatabaseAdapter, 'query'>;
}

describe('conversationContinuationSchemaReady', () => {
  beforeEach(() => resetConversationContinuationSchemaProbeForTests());

  it('is ready only when all three 0464 columns exist', async () => {
    await expect(conversationContinuationSchemaReady(db([{ present: 3 }]))).resolves.toBe(true);
    await expect(conversationContinuationSchemaReady(db([{ present: '2' }]))).resolves.toBe(false);
    await expect(conversationContinuationSchemaReady(db([]))).resolves.toBe(false);
  });

  it('caches only when asked, so export and erasure can ask uncached', async () => {
    const absent = db([{ present: 0 }]);
    await conversationContinuationSchemaReady(absent, { cached: true });
    await conversationContinuationSchemaReady(absent, { cached: true });
    expect(absent.query).toHaveBeenCalledTimes(1);

    const present = db([{ present: 3 }]);
    await expect(conversationContinuationSchemaReady(present)).resolves.toBe(true);
    expect(present.query).toHaveBeenCalledTimes(1);
  });
});

describe('resolveContinuedFrom', () => {
  it('reads every link in one owner-scoped statement and hides a deleted original', async () => {
    const reader = db([
      { id: CONTINUATION, visible_id: ORIGINAL, visible_title: 'Trip planning' },
      { id: 'gone', visible_id: null, visible_title: 'stale title' },
    ]);

    const links = await resolveContinuedFrom(reader, {
      userId: 'user-1',
      conversationIds: [CONTINUATION, 'gone', 'plain'],
    });

    expect(reader.query).toHaveBeenCalledTimes(1);
    const [sql, values] = reader.query.mock.calls[0] as unknown as [string, unknown[]];
    expect(sql).toMatch(/o\.deleted_at is null/);
    expect(sql).toMatch(/o\.user_id = \$2/);
    expect(values).toEqual([[CONTINUATION, 'gone', 'plain'], 'user-1']);
    expect(links.get(CONTINUATION)).toEqual({ conversation_id: ORIGINAL, title: 'Trip planning' });
    expect(links.get('gone')).toEqual({ conversation_id: null, title: null });
    expect(links.has('plain')).toBe(false);
  });

  it('counts a continuation whose original was purged, by the summary it kept', async () => {
    const reader = db([{ id: CONTINUATION, visible_id: null, visible_title: null }]);
    const links = await resolveContinuedFrom(reader, {
      userId: 'user-1',
      conversationIds: [CONTINUATION],
    });

    const [sql] = reader.query.mock.calls[0] as unknown as [string];
    expect(sql).toMatch(
      /c\.continued_from_conversation_id is not null or nullif\(btrim\(c\.continuation_summary\), ''\) is not null/,
    );
    expect(links.get(CONTINUATION)).toEqual({ conversation_id: null, title: null });
  });

  it('asks nothing for an empty page', async () => {
    const reader = db([]);
    await resolveContinuedFrom(reader, { userId: 'user-1', conversationIds: [] });
    expect(reader.query).not.toHaveBeenCalled();
  });
});

describe('readConversationContinuation', () => {
  it('reads a chat with a summary but no link as continued from an earlier chat', async () => {
    const reader = db([
      {
        continuation_summary: 'Lisbon in May.',
        continued: true,
        visible_id: null,
        visible_title: null,
      },
    ]);
    await expect(
      readConversationContinuation(reader, {
        conversationId: CONTINUATION,
        userId: 'user-1',
        organizationId: null,
      }),
    ).resolves.toEqual({
      continued_from: { conversation_id: null, title: null },
      continuation_summary: 'Lisbon in May.',
    });
    const [sql] = reader.query.mock.calls[0] as unknown as [string];
    expect(sql).toMatch(
      /\(c\.continued_from_conversation_id is not null or nullif\(btrim\(c\.continuation_summary\), ''\) is not null\) as continued/,
    );
  });

  it('returns the summary and a live link, null once the original is gone', async () => {
    await expect(
      readConversationContinuation(
        db([
          {
            continuation_summary: 'Lisbon in May.',
            continued: true,
            visible_id: ORIGINAL,
            visible_title: 'Trip planning',
          },
        ]),
        { conversationId: CONTINUATION, userId: 'user-1', organizationId: null },
      ),
    ).resolves.toEqual({
      continued_from: { conversation_id: ORIGINAL, title: 'Trip planning' },
      continuation_summary: 'Lisbon in May.',
    });

    await expect(
      readConversationContinuation(
        db([
          { continuation_summary: 'x', continued: true, visible_id: null, visible_title: 'old' },
        ]),
        { conversationId: CONTINUATION, userId: 'user-1', organizationId: null },
      ),
    ).resolves.toEqual({
      continued_from: { conversation_id: null, title: null },
      continuation_summary: 'x',
    });

    await expect(
      readConversationContinuation(
        db([
          { continuation_summary: null, continued: false, visible_id: null, visible_title: null },
        ]),
        { conversationId: CONTINUATION, userId: 'user-1', organizationId: null },
      ),
    ).resolves.toEqual({ continued_from: null, continuation_summary: null });
  });
});

describe('activePathMessages', () => {
  const row = (
    id: string,
    parent: string | null,
    role: StoredPathMessage['role'],
    content = id,
  ): StoredPathMessage => ({ id, parent_id: parent, role, content });

  it('reads a linear chat oldest first', () => {
    expect(
      activePathMessages([row('a2', null, 'assistant'), row('u1', null, 'user')], null),
    ).toEqual([
      { role: 'user', content: 'u1' },
      { role: 'assistant', content: 'a2' },
    ]);
  });

  it('follows the active branch, not a sibling', () => {
    const newestFirst = [
      row('a2b', 'u2b', 'assistant'),
      row('u2b', 'a1', 'user'),
      row('a2a', 'u2a', 'assistant'),
      row('u2a', 'a1', 'user'),
      row('a1', 'u1', 'assistant'),
      row('u1', null, 'user'),
    ];
    expect(activePathMessages(newestFirst, 'a2a').map((message) => message.content)).toEqual([
      'u1',
      'a1',
      'u2a',
      'a2a',
    ]);
  });

  it('replays a stored system row as an assistant turn and skips empty rows', () => {
    expect(
      activePathMessages(
        [
          row('s2', null, 'system', 'notice'),
          row('e', null, 'assistant', '  '),
          row('u1', null, 'user'),
        ],
        null,
      ),
    ).toEqual([
      { role: 'user', content: 'u1' },
      { role: 'assistant', content: 'notice' },
    ]);
  });
});

describe('continuationSourceDigest', () => {
  it('changes when the source gains a message', () => {
    const one = [{ id: 'u1', parent_id: null, role: 'user' as const, content: 'x' }];
    const two = [{ id: 'a1', parent_id: null, role: 'assistant' as const, content: 'y' }, ...one];
    expect(continuationSourceDigest(ORIGINAL, one)).not.toBe(
      continuationSourceDigest(ORIGINAL, two),
    );
    expect(continuationSourceDigest(ORIGINAL, one)).toBe(continuationSourceDigest(ORIGINAL, one));
  });
});
