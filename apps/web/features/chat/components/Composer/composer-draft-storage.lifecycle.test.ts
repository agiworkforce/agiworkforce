import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createComposerDraftStorage } from './composer-draft-storage';

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => values.delete(key),
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
}

function draftKeys(storage: Storage): string[] {
  return Array.from({ length: storage.length }, (_, index) => storage.key(index) as string);
}

const DAY_MS = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-27T12:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('an emptied draft', () => {
  it('removes its key instead of storing an empty record', () => {
    const storage = memoryStorage();
    const drafts = createComposerDraftStorage(storage, 'owner', []);
    drafts.write(null, 'test');
    expect(draftKeys(storage)).toHaveLength(1);

    drafts.write(null, '');

    expect(draftKeys(storage)).toEqual([]);
    expect(drafts.read(null)).toBe('');
  });

  it('removes the copies this document inherited, so none can be read back', () => {
    const storage = memoryStorage();
    storage.setItem(
      'agi-composer-draft:v1:new-chat',
      JSON.stringify({ version: 1, text: 'legacy' }),
    );
    const earlier = createComposerDraftStorage(storage, 'earlier', []);
    earlier.write(null, 'test');
    const current = createComposerDraftStorage(storage, 'current', ['earlier']);
    expect(current.read(null)).toBe('test');

    current.clear(null);

    expect(draftKeys(storage).filter((key) => key.endsWith(':new-chat'))).toEqual([]);
    const next = createComposerDraftStorage(storage, 'next', ['current']);
    expect(next.read(null)).toBe('');
  });

  it('leaves another conversation and another tab alone', () => {
    const storage = memoryStorage();
    const first = createComposerDraftStorage(storage, 'first', []);
    const second = createComposerDraftStorage(storage, 'second', []);
    first.write('conv-1', 'first tab');
    first.write('conv-2', 'other chat');
    second.write('conv-1', 'second tab');

    first.clear('conv-1');

    expect(first.read('conv-2')).toBe('other chat');
    expect(second.read('conv-1')).toBe('second tab');
  });
});

describe('drafts across page loads', () => {
  it('stays bounded when every load gets its own owner', () => {
    const storage = memoryStorage();
    let previous: string[] = [];
    for (let load = 0; load < 40; load++) {
      const owner = `load-${load}`;
      const drafts = createComposerDraftStorage(storage, owner, previous);
      drafts.write(null, 'test');
      previous = [owner];
      vi.setSystemTime(Date.now() + DAY_MS);
    }

    expect(draftKeys(storage).length).toBeLessThanOrEqual(9);
  });

  it('keeps the draft readable from the one load before', () => {
    const storage = memoryStorage();
    createComposerDraftStorage(storage, 'before', []).write(null, 'unsent');

    const after = createComposerDraftStorage(storage, 'after', ['before']);

    expect(after.read(null)).toBe('unsent');
  });

  it('reaps another document’s empty and expired records and keeps a fresh one', () => {
    const storage = memoryStorage();
    storage.setItem(
      'agi-composer-draft:v2:gone-empty:new-chat',
      JSON.stringify({ version: 2, text: '', updatedAt: Date.now() }),
    );
    storage.setItem(
      'agi-composer-draft:v2:gone-unstamped-empty:new-chat',
      JSON.stringify({ version: 2, text: '' }),
    );
    storage.setItem(
      'agi-composer-draft:v2:gone-expired:new-chat',
      JSON.stringify({ version: 2, text: 'old', updatedAt: Date.now() - 8 * DAY_MS }),
    );
    storage.setItem(
      'agi-composer-draft:v2:other-tab:new-chat',
      JSON.stringify({ version: 2, text: 'live', updatedAt: Date.now() - DAY_MS }),
    );

    createComposerDraftStorage(storage, 'current', []);

    expect(draftKeys(storage)).toEqual(['agi-composer-draft:v2:other-tab:new-chat']);
  });

  it('keeps a legacy unstamped draft with text and starts its retention clock', () => {
    const storage = memoryStorage();
    const key = 'agi-composer-draft:v2:legacy-tab:new-chat';
    storage.setItem(key, JSON.stringify({ version: 2, text: 'unsent legacy text' }));

    createComposerDraftStorage(storage, 'current', []);

    const stamped = JSON.parse(storage.getItem(key) as string);
    expect(stamped.text).toBe('unsent legacy text');
    expect(stamped.updatedAt).toBe(Date.now());

    vi.setSystemTime(Date.now() + 8 * DAY_MS);
    createComposerDraftStorage(storage, 'later', []);
    expect(storage.getItem(key)).toBeNull();
  });

  it('never reaps the drafts it is about to inherit', () => {
    const storage = memoryStorage();
    storage.setItem(
      'agi-composer-draft:v2:before:new-chat',
      JSON.stringify({ version: 2, text: 'unsent' }),
    );

    const current = createComposerDraftStorage(storage, 'current', ['before']);

    expect(current.read(null)).toBe('unsent');
  });
});

describe('messages waiting in the queue', () => {
  const waiting = { id: 'q1', text: 'after this answer', invertFollowUp: true };

  it('outlive the draft beside them and go when they are taken away', () => {
    const storage = memoryStorage();
    const drafts = createComposerDraftStorage(storage, 'owner', []);
    drafts.write('conv-1', 'half typed');
    drafts.writeQueued('conv-1', [waiting]);

    drafts.write('conv-1', '');
    drafts.clear('conv-1');
    expect(drafts.readQueued('conv-1')).toEqual([waiting]);
    expect(drafts.read('conv-1')).toBe('');

    drafts.writeQueued('conv-1', []);
    expect(draftKeys(storage)).toEqual([]);
  });

  it('come back as they were after a reload', () => {
    const storage = memoryStorage();
    createComposerDraftStorage(storage, 'earlier', []).writeQueued('conv-1', [waiting]);
    const reloaded = createComposerDraftStorage(storage, 'current', ['earlier'], true);
    expect(reloaded.readQueued('conv-1')).toEqual([waiting]);
  });

  it('wait for the person in a copied tab, whose original may still send them', () => {
    const storage = memoryStorage();
    createComposerDraftStorage(storage, 'original', []).writeQueued('conv-1', [waiting]);
    const copy = createComposerDraftStorage(storage, 'copy', ['original']);
    expect(copy.readQueued('conv-1')).toEqual([{ ...waiting, held: true }]);
  });

  it('skip entries a damaged record holds', () => {
    const storage = memoryStorage();
    const drafts = createComposerDraftStorage(storage, 'owner', []);
    drafts.writeQueued('conv-1', [waiting, { id: 7 } as never]);
    expect(drafts.readQueued('conv-1')).toEqual([waiting]);
  });
});

describe('a message the server has not been seen to hold', () => {
  const lost = { id: 'q1', text: 'lost send?' };

  it('stays when the box is emptied or filled, and follows a reload', () => {
    const storage = memoryStorage();
    const drafts = createComposerDraftStorage(storage, 'before', []);
    drafts.write('conv-1', 'lost send?');
    drafts.writeUnsent('conv-1', [lost]);
    drafts.clear('conv-1');
    expect(drafts.read('conv-1')).toBe('');
    drafts.write('conv-1', 'the next one');
    drafts.writeAttachments('conv-1', []);
    drafts.writeQueued('conv-1', []);

    const reloaded = createComposerDraftStorage(storage, 'after', ['before'], true);
    expect(reloaded.readUnsent('conv-1')).toEqual([lost]);
    expect(reloaded.read('conv-1')).toBe('the next one');
  });

  it('leaves nothing behind once it is taken away', () => {
    const storage = memoryStorage();
    const drafts = createComposerDraftStorage(storage, 'owner', []);
    drafts.writeUnsent('conv-1', [lost]);
    drafts.writeUnsent('conv-1', []);
    expect(draftKeys(storage)).toEqual([]);
  });

  it('is shown to the account that wrote it and to no other', () => {
    const storage = memoryStorage();
    const as = (id: string) => ({ author: () => id, reader: () => id });
    createComposerDraftStorage(storage, 'one', [], false, as('user-1')).writeUnsent('conv-1', [
      lost,
    ]);
    const other = createComposerDraftStorage(storage, 'two', ['one'], true, as('user-2'));
    expect(other.readUnsent('conv-1')).toEqual([]);
  });
});
