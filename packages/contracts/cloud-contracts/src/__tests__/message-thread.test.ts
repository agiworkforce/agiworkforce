import { describe, expect, it } from 'vitest';
import {
  EMPTY_VARIANT_INFO,
  appendToThread,
  compareThreadOrder,
  deepestDescendant,
  lineAfterRemoval,
  questionLeftUnanswered,
  readsInLine,
  resolveLeafForSibling,
  resolveSurvivingLeaf,
  resolveVisibleThread,
  sameVariantInfoMap,
  siblingGroup,
  stampLinearParents,
  subtreeIds,
  threadEnd,
  variantInfoByMessage,
  type ThreadedMessage,
} from '../message-thread';

const BASE_TIME = Date.parse('2026-09-01T10:00:00.000Z');
const MINUTE_MS = 60_000;

interface SurfaceMessage extends ThreadedMessage {
  role: 'user' | 'assistant';
  content: string;
}

function message(
  id: string,
  options: { parentId?: string | null; minute?: number; role?: SurfaceMessage['role'] } = {},
): SurfaceMessage {
  return {
    id,
    role: options.role ?? 'user',
    content: id,
    createdAt: new Date(BASE_TIME + (options.minute ?? 0) * MINUTE_MS).toISOString(),
    ...(options.parentId === undefined ? {} : { parentId: options.parentId }),
  };
}

/** u1 -> a1 -> u2 -> a2, with a2b as a second answer to u2. */
function threadedRows(): SurfaceMessage[] {
  return [
    message('u1', { parentId: null, minute: 0 }),
    message('a1', { parentId: 'u1', minute: 1, role: 'assistant' }),
    message('u2', { parentId: 'a1', minute: 2 }),
    message('a2', { parentId: 'u2', minute: 3, role: 'assistant' }),
    message('a2b', { parentId: 'u2', minute: 4, role: 'assistant' }),
  ];
}

describe('resolveVisibleThread', () => {
  it('returns a legacy conversation by identity so no memo downstream sees a change', () => {
    const rows = [message('m1'), message('m2', { minute: 1 })];

    expect(resolveVisibleThread(rows, null)).toBe(rows);
    expect(resolveVisibleThread(rows, undefined)).toBe(rows);
  });

  it('hands the caller back its own message shape, not the structural minimum', () => {
    const visible = resolveVisibleThread(threadedRows(), 'a2b');

    expect(visible.map((row) => row.content)).toEqual(['u1', 'a1', 'u2', 'a2b']);
  });

  it('returns the ancestors of the leaf, root first', () => {
    expect(resolveVisibleThread(threadedRows(), 'a2b').map((m) => m.id)).toEqual([
      'u1',
      'a1',
      'u2',
      'a2b',
    ]);
  });

  it('leaves the other variant off the path entirely', () => {
    expect(resolveVisibleThread(threadedRows(), 'a2').map((m) => m.id)).not.toContain('a2b');
  });

  it('reads a row whose parent is not loaded as a root rather than dropping it', () => {
    const rows = [
      message('orphan', { parentId: 'missing', minute: 0 }),
      message('child', { parentId: 'orphan', minute: 1 }),
    ];

    expect(resolveVisibleThread(rows, 'child').map((m) => m.id)).toEqual(['orphan', 'child']);
  });

  it('stops at the repeat instead of walking a cycle forever', () => {
    const rows = [
      message('a', { parentId: 'b', minute: 0 }),
      message('b', { parentId: 'a', minute: 1 }),
    ];

    expect(resolveVisibleThread(rows, 'a').map((m) => m.id)).toEqual(['b', 'a']);
  });

  /**
   * A leaf written by another device, or left behind by a delete, must cost the
   * reader their selection, never the transcript.
   */
  it('falls back to the newest chain when the leaf names a row it cannot see', () => {
    expect(resolveVisibleThread(threadedRows(), 'deleted-elsewhere').map((m) => m.id)).toEqual([
      'u1',
      'a1',
      'u2',
      'a2b',
    ]);
  });

  it('shows the rows in order when every one of them claims a parent', () => {
    const rows = [
      message('b', { parentId: 'gone', minute: 1 }),
      message('a', { parentId: 'gone', minute: 0 }),
    ];

    expect(resolveVisibleThread(rows, 'nowhere').map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('has nothing to show for an empty conversation with a stale leaf', () => {
    expect(resolveVisibleThread([], 'anything')).toEqual([]);
  });
});

describe('sibling ordering', () => {
  it('orders a group by created_at then id, matching the server pager', () => {
    const rows = [
      message('parent', { parentId: null, minute: 0 }),
      message('zzz', { parentId: 'parent', minute: 1 }),
      message('aaa', { parentId: 'parent', minute: 1 }),
      message('mid', { parentId: 'parent', minute: 2 }),
    ];

    expect(siblingGroup(rows, rows[1]!).ids).toEqual(['aaa', 'zzz', 'mid']);
    expect(siblingGroup(rows, rows[1]!).index).toBe(1);
    expect(siblingGroup(rows, rows[1]!).total).toBe(3);
  });

  it('reports a message that is not in the rows as having no position', () => {
    expect(siblingGroup(threadedRows(), message('elsewhere')).index).toBe(-1);
  });

  it('breaks a created_at tie by id, both directions', () => {
    const earlier = message('a', { minute: 1 });
    const later = message('b', { minute: 1 });

    expect(compareThreadOrder(earlier, later)).toBeLessThan(0);
    expect(compareThreadOrder(later, earlier)).toBeGreaterThan(0);
    expect(compareThreadOrder(earlier, earlier)).toBe(0);
  });

  /** unified-chat's message shape leaves createdAt optional. */
  it('keeps a total order over rows that carry no timestamp', () => {
    const undated: ThreadedMessage[] = [{ id: 'b' }, { id: 'a' }];

    expect(compareThreadOrder(undated[0]!, undated[1]!)).toBeGreaterThan(0);
    expect(compareThreadOrder(undated[0]!, message('z', { minute: 0 }))).toBeLessThan(0);
    expect(threadEnd(undated, null)).toBe('b');
  });
});

describe('deepestDescendant', () => {
  it('descends by newest child, which is what the pager defaults to', () => {
    const rows = [
      ...threadedRows(),
      message('u3', { parentId: 'a2', minute: 5 }),
      message('a3', { parentId: 'u3', minute: 6, role: 'assistant' }),
    ];

    expect(deepestDescendant(rows, 'a2')).toBe('a3');
    expect(resolveLeafForSibling(rows, 'a2')).toBe('a3');
  });

  it('answers with the row itself when it has no children', () => {
    expect(deepestDescendant(threadedRows(), 'a2b')).toBe('a2b');
  });

  it('terminates on a cycle', () => {
    const rows = [
      message('a', { parentId: 'b', minute: 0 }),
      message('b', { parentId: 'a', minute: 1 }),
    ];

    expect(['a', 'b']).toContain(deepestDescendant(rows, 'a'));
  });
});

describe('stampLinearParents', () => {
  it('chains by (created_at, id), the same key the server backfills on', () => {
    const rows = [
      message('third', { minute: 2 }),
      message('first', { minute: 0 }),
      message('second', { minute: 1 }),
    ];

    const stamped = stampLinearParents(rows, null);

    expect(stamped.map((m) => [m.id, m.parentId ?? null])).toEqual([
      ['third', 'second'],
      ['first', null],
      ['second', 'first'],
    ]);
  });

  it('leaves the versions of an opening message side by side once there is a tree', () => {
    const rows = [
      message('q1', { minute: 0 }),
      message('a1', { parentId: 'q1', minute: 1 }),
      message('q1b', { parentId: null, minute: 2 }),
      message('a1b', { parentId: 'q1b', minute: 3 }),
    ];

    expect(stampLinearParents(rows, 'a1b')).toBe(rows);
    expect(stampLinearParents(rows, null)).toBe(rows);
  });

  it('counts a recorded leaf as a tree while no row names a parent', () => {
    const rows = [message('q1', { minute: 0 }), message('q1b', { parentId: null, minute: 1 })];

    expect(stampLinearParents(rows, 'q1b')).toBe(rows);
    expect(resolveVisibleThread(rows, 'q1b').map((row) => row.id)).toEqual(['q1b']);
  });

  it('returns the same array when there is nothing to stamp', () => {
    const alreadyThreaded = threadedRows();
    const empty: SurfaceMessage[] = [];

    expect(stampLinearParents(alreadyThreaded, null)).toBe(alreadyThreaded);
    expect(stampLinearParents(empty, null)).toBe(empty);
  });

  it('carries the surface fields it does not know about onto a stamped row', () => {
    const stamped = stampLinearParents(
      [message('a', { minute: 0 }), message('b', { minute: 1 })],
      null,
    );

    expect(stamped[1]).toEqual({
      id: 'b',
      role: 'user',
      content: 'b',
      createdAt: new Date(BASE_TIME + MINUTE_MS).toISOString(),
      parentId: 'a',
    });
  });

  it('leaves the first row parentless, so the conversation keeps one root', () => {
    const stamped = stampLinearParents(
      [message('a', { minute: 0 }), message('b', { minute: 1 })],
      null,
    );

    expect(stamped[0]?.parentId ?? null).toBeNull();
  });
});

describe('threadEnd', () => {
  it('names the last row in thread order, not in array order', () => {
    expect(threadEnd([message('b', { minute: 5 }), message('a', { minute: 0 })], null)).toBe('b');
  });

  it('has no end for an empty conversation', () => {
    expect(threadEnd([], null)).toBeNull();
  });

  it('is where the reader stands, or the newest version when nobody recorded it', () => {
    const versions = [
      message('q1', { minute: 0 }),
      message('a1', { parentId: 'q1', minute: 1, role: 'assistant' }),
      message('q1b', { minute: 2 }),
      message('a1b', { parentId: 'q1b', minute: 3, role: 'assistant' }),
      message('q2', { parentId: 'a1', minute: 4 }),
    ];

    expect(threadEnd(versions, 'q2')).toBe('q2');
    expect(threadEnd(versions, null)).toBe('a1b');
  });
});

describe('a chat started through Siri and continued without parents', () => {
  const siri = { metadata: { source: 'siri' } };
  /** Siri writes the question and its answer in one transaction, so both have one time. */
  const start = (): SurfaceMessage[] => [
    { ...message('z-q1', { minute: 0 }), ...siri },
    { ...message('a1', { parentId: 'z-q1', minute: 0, role: 'assistant' }), ...siri },
  ];
  const continued = () => [
    ...start(),
    message('q2', { minute: 2 }),
    message('a2', { minute: 3, role: 'assistant' }),
  ];
  const parents = (rows: SurfaceMessage[]) => rows.map((row) => [row.id, row.parentId ?? null]);
  const chained = [
    ['z-q1', null],
    ['a1', 'z-q1'],
    ['q2', 'a1'],
    ['a2', 'q2'],
  ];

  it('reads as turns, not as versions of the first message', () => {
    expect(readsInLine(continued(), null)).toBe(true);
    expect(readsInLine(start(), null)).toBe(false);
    expect(parents(stampLinearParents(continued(), null))).toEqual(chained);
  });

  it('keeps every turn on the path when a message is added', () => {
    const next = appendToThread(continued(), null, [message('q3', { minute: 4 })]);

    expect(parents(next.rows)).toEqual([...chained, ['q3', 'a2']]);
    expect(resolveVisibleThread(next.rows, next.activeLeafId)).toHaveLength(5);
  });

  it('knows a follow-up that has no answer yet, but not an edited first message', () => {
    const waiting = [...start(), message('q2', { minute: 2 })];
    const edited = [
      ...waiting,
      message('a2', { parentId: 'q2', minute: 3, role: 'assistant' as const }),
    ];

    expect(readsInLine(waiting, null)).toBe(true);
    expect(readsInLine(edited, null)).toBe(false);
  });

  it('names the question of a deleted answer that has no parent', () => {
    expect(questionLeftUnanswered(continued(), 'a2', null)).toBe('q2');
  });
});

describe('variantInfoByMessage', () => {
  it('gives a conversation with no leaf the shared empty map', () => {
    const rows = [message('a'), message('b', { minute: 1 })];

    expect(variantInfoByMessage(rows, null)).toBe(EMPTY_VARIANT_INFO);
    expect(variantInfoByMessage([], 'leaf')).toBe(EMPTY_VARIANT_INFO);
  });

  it('gives a threaded conversation with no branch the shared empty map', () => {
    const rows = [
      message('u1', { parentId: null, minute: 0 }),
      message('a1', { parentId: 'u1', minute: 1, role: 'assistant' }),
    ];

    expect(variantInfoByMessage(rows, 'a1')).toBe(EMPTY_VARIANT_INFO);
  });

  it('reports the position of the selected variant and where paging leads', () => {
    const info = variantInfoByMessage(threadedRows(), 'a2b');

    expect(info['a2b']).toEqual({ index: 1, total: 2, previousId: 'a2', nextId: null });
    expect(info['u2']).toBeUndefined();
  });

  it('says nothing about a variant that is not on the visible path', () => {
    expect(variantInfoByMessage(threadedRows(), 'a2b')['a2']).toBeUndefined();
  });

  it('counts root siblings, which are edits of the opening message', () => {
    const rows = [
      message('u1', { parentId: null, minute: 0 }),
      message('u1b', { parentId: null, minute: 1 }),
      message('a1b', { parentId: 'u1b', minute: 2, role: 'assistant' }),
    ];

    expect(variantInfoByMessage(rows, 'a1b')['u1b']).toEqual({
      index: 1,
      total: 2,
      previousId: 'u1',
      nextId: null,
    });
  });
});

describe('sameVariantInfoMap', () => {
  it('holds the previous identity when a streamed frame says nothing new', () => {
    const rows = threadedRows();
    const before = variantInfoByMessage(rows, 'a2b');
    const after = variantInfoByMessage(
      rows.map((row) => (row.id === 'a2b' ? { ...row, content: 'more text' } : row)),
      'a2b',
    );

    expect(after).not.toBe(before);
    expect(sameVariantInfoMap(before, after)).toBe(true);
  });

  it('sees the regenerate that turns a one-answer turn into two', () => {
    const before = variantInfoByMessage(threadedRows().slice(0, 4), 'a2');
    const after = variantInfoByMessage(threadedRows(), 'a2');

    expect(sameVariantInfoMap(before, after)).toBe(false);
  });

  it('sees a switch that moves the reader between siblings', () => {
    expect(
      sameVariantInfoMap(
        variantInfoByMessage(threadedRows(), 'a2'),
        variantInfoByMessage(threadedRows(), 'a2b'),
      ),
    ).toBe(false);
  });

  it('is true for the same map compared with itself', () => {
    expect(sameVariantInfoMap(EMPTY_VARIANT_INFO, EMPTY_VARIANT_INFO)).toBe(true);
  });
});

describe('subtreeIds', () => {
  it('takes the variant and the exchange that continued from it', () => {
    const rows = [
      ...threadedRows(),
      message('u3', { parentId: 'a2b', minute: 5 }),
      message('a3', { parentId: 'u3', minute: 6, role: 'assistant' }),
    ];

    expect(subtreeIds(rows, 'a2b').sort()).toEqual(['a2b', 'a3', 'u3']);
  });

  it('leaves the siblings of the deleted variant alone', () => {
    expect(subtreeIds(threadedRows(), 'a2')).toEqual(['a2']);
  });

  it('takes the whole conversation when the root goes', () => {
    expect(subtreeIds(threadedRows(), 'u1').sort()).toEqual(['a1', 'a2', 'a2b', 'u1', 'u2']);
  });

  it('answers for nothing when the id is not a row in this conversation', () => {
    expect(subtreeIds(threadedRows(), 'not-here')).toEqual([]);
  });

  it('answers the same for a legacy conversation with no parents at all', () => {
    const rows = [message('m1'), message('m2', { minute: 1 })];

    expect(subtreeIds(rows, 'm1')).toEqual(['m1']);
  });

  it('terminates on a row that points back into its own ancestry', () => {
    const rows = [
      message('a', { parentId: 'c', minute: 0 }),
      message('b', { parentId: 'a', minute: 1 }),
      message('c', { parentId: 'b', minute: 2 }),
    ];

    expect(subtreeIds(rows, 'a').sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('appendToThread', () => {
  const pair = () => [
    message('u3', { minute: 5 }),
    message('a3', { minute: 6, role: 'assistant' }),
  ];

  it('continues the version the reader is on, not the newest one', () => {
    const next = appendToThread(threadedRows(), 'a2', pair());

    expect(next.activeLeafId).toBe('a3');
    expect(resolveVisibleThread(next.rows, next.activeLeafId).map((row) => row.id)).toEqual([
      'u1',
      'a1',
      'u2',
      'a2',
      'u3',
      'a3',
    ]);
  });

  it('continues a tree that never recorded an end from its last row', () => {
    const next = appendToThread(threadedRows().slice(0, 2), null, pair());

    expect(next.rows.slice(2).map((row) => row.parentId)).toEqual(['a1', 'u3']);
    expect(next.activeLeafId).toBe('a3');
  });

  it('leaves a chat that has never branched without parents', () => {
    const next = appendToThread([message('u1'), message('a1', { minute: 1 })], undefined, pair());

    expect(next.rows.every((row) => row.parentId === undefined)).toBe(true);
    expect(next.activeLeafId).toBeNull();
  });
});

describe('lineAfterRemoval', () => {
  const rows = [
    message('u1', { parentId: null, minute: 0 }),
    message('a1', { parentId: 'u1', minute: 1, role: 'assistant' }),
    message('u2', { parentId: null, minute: 2 }),
    message('a2', { parentId: null, minute: 3, role: 'assistant' }),
  ];
  const without = (id: string) => rows.filter((row) => row.id !== id);

  it('keeps every turn on the path once the answer that showed the line is gone', () => {
    const line = lineAfterRemoval(rows, null, without('a2'));
    expect(line?.activeLeafId).toBe('u2');
    expect(resolveVisibleThread(line?.rows ?? [], line?.activeLeafId).map((row) => row.id)).toEqual(
      ['u1', 'a1', 'u2'],
    );
  });

  it('leaves versions, a recorded end and a chat that never branched alone', () => {
    const versions = [rows[0]!, rows[1]!, rows[2]!];
    expect(lineAfterRemoval(versions, null, versions.slice(0, 2))).toBeNull();
    expect(lineAfterRemoval(rows, 'a2', without('a2'))).toBeNull();
    const plain = rows.map(({ parentId: _parentId, ...row }) => row);
    expect(lineAfterRemoval(plain, null, plain.slice(0, 3))).toBeNull();
  });
});

describe('questionLeftUnanswered', () => {
  const linear = () => [
    message('u1'),
    message('a1', { minute: 1, role: 'assistant' }),
    message('u2', { minute: 2 }),
    message('a2', { minute: 3, role: 'assistant' }),
  ];

  it('names the question right before the answer in a chat that never branched', () => {
    expect(questionLeftUnanswered(linear(), 'a1', null)).toBe('u1');
    expect(questionLeftUnanswered(linear(), 'a2', null)).toBe('u2');
  });

  it('names nothing while the question has another answer', () => {
    expect(questionLeftUnanswered(threadedRows(), 'a2', 'a2')).toBeNull();
    expect(
      questionLeftUnanswered(
        [...linear(), message('a2 again', { minute: 4, role: 'assistant' })],
        'a2',
        null,
      ),
    ).toBeNull();
  });

  it('names the question once its last answer goes, whatever hung under that answer', () => {
    expect(questionLeftUnanswered(threadedRows(), 'a1', 'a2')).toBe('u1');
  });

  it('names nothing when a question is deleted', () => {
    expect(questionLeftUnanswered(linear(), 'u2', null)).toBeNull();
  });
});

describe('resolveSurvivingLeaf', () => {
  it('lands on the end of the newest surviving sibling own tail', () => {
    const rows = [
      ...threadedRows(),
      message('u3', { parentId: 'a2', minute: 5 }),
      message('a3', { parentId: 'u3', minute: 6, role: 'assistant' }),
    ];

    expect(resolveSurvivingLeaf(rows, 'a2b')).toBe('a3');
  });

  it('falls back to the branch point when the deleted variant was the last one', () => {
    const rows = [
      message('u1', { parentId: null, minute: 0 }),
      message('a1', { parentId: 'u1', minute: 1, role: 'assistant' }),
    ];

    expect(resolveSurvivingLeaf(rows, 'a1')).toBe('u1');
  });

  it('goes back to linear when the deleted root was the whole conversation', () => {
    expect(resolveSurvivingLeaf([message('u1', { parentId: null, minute: 0 })], 'u1')).toBeNull();
  });

  it('never lands inside the subtree that is about to go', () => {
    const rows = [
      ...threadedRows(),
      message('u3', { parentId: 'a2b', minute: 5 }),
      message('a3', { parentId: 'u3', minute: 6, role: 'assistant' }),
    ];

    expect(subtreeIds(rows, 'a2b')).not.toContain(resolveSurvivingLeaf(rows, 'a2b'));
  });

  it('answers for nothing when the id is not a row in this conversation', () => {
    expect(resolveSurvivingLeaf(threadedRows(), 'not-here')).toBeNull();
  });
});
