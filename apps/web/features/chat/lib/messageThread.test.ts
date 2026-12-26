import { describe, expect, it } from 'vitest';
import type { Message } from '@/shared/stores/web-chat-store';
import {
  EMPTY_VARIANT_INFO,
  compareThreadOrder,
  deepestDescendant,
  resolveLeafForSibling,
  resolveVisibleThread,
  sameVariantInfoMap,
  siblingGroup,
  stampLinearParents,
  threadEnd,
  variantInfoByMessage,
} from './messageThread';

const BASE_TIME = Date.parse('2026-09-01T10:00:00.000Z');

function message(
  id: string,
  options: { parentId?: string | null; minute?: number; role?: Message['role'] } = {},
): Message {
  return {
    id,
    role: options.role ?? 'user',
    content: id,
    createdAt: new Date(BASE_TIME + (options.minute ?? 0) * 60_000).toISOString(),
    ...(options.parentId === undefined ? {} : { parentId: options.parentId }),
  };
}

/** u1 -> a1 -> u2 -> a2, with a2b as a second answer to u2. */
function threadedRows(): Message[] {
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
    const empty: Message[] = [];

    expect(stampLinearParents(alreadyThreaded, null)).toBe(alreadyThreaded);
    expect(stampLinearParents(empty, null)).toBe(empty);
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
