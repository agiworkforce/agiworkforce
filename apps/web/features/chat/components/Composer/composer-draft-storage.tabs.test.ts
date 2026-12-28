import { UNSENT_WORK_KEPT_DAYS } from '@agiworkforce/cloud-contracts/account-security';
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

describe('per-document crash copies', () => {
  it('does not let one tab clear the other tab’s unsent text', () => {
    const sharedLocalStorage = memoryStorage();
    const firstTab = createComposerDraftStorage(sharedLocalStorage, 'first-tab', []);
    const secondTab = createComposerDraftStorage(sharedLocalStorage, 'second-tab', []);

    expect(firstTab.write('conv-1', 'first unsent text')).toBe(true);
    expect(secondTab.write('conv-1', 'second unsent text')).toBe(true);
    firstTab.clear('conv-1');

    expect(firstTab.read('conv-1')).toBe('');
    expect(secondTab.read('conv-1')).toBe('second unsent text');
  });

  describe('the copy a closed tab left of a draft that is open here', () => {
    const DRAFT = 'words typed in the closed tab';
    const openWithDraft = () => {
      const storage = memoryStorage();
      const closedTab = createComposerDraftStorage(storage, 'closed-tab', []);
      closedTab.write('conv-1', DRAFT);
      const here = createComposerDraftStorage(storage, 'here', []);
      here.write('conv-1', DRAFT);
      return { storage, closedTab, here };
    };

    it('goes when the draft is sent or deleted in one go', () => {
      const { closedTab, here } = openWithDraft();
      here.clear('conv-1');
      expect(closedTab.read('conv-1')).toBe('');
    });

    it('goes when the draft is deleted letter by letter', () => {
      const { closedTab, here } = openWithDraft();
      for (let end = DRAFT.length - 1; end >= 0; end -= 1) {
        here.write('conv-1', DRAFT.slice(0, end));
      }
      expect(closedTab.read('conv-1')).toBe('');
    });

    it('goes when it was added to before it was sent', () => {
      const { closedTab, here } = openWithDraft();
      here.write('conv-1', `${DRAFT}, and more`);
      expect(closedTab.read('conv-1')).toBe(DRAFT);
      here.clear('conv-1');
      expect(closedTab.read('conv-1')).toBe('');
    });

    it('goes when this page was reloaded in between', () => {
      const { storage, closedTab } = openWithDraft();
      createComposerDraftStorage(storage, 'here-reloaded', ['here'], true).clear('conv-1');
      expect(closedTab.read('conv-1')).toBe('');
    });

    it('leaves the messages that were waiting there', () => {
      const { closedTab, here } = openWithDraft();
      closedTab.writeQueued('conv-1', [{ id: 'queued-1', text: 'next question' }]);
      here.clear('conv-1');
      expect(closedTab.read('conv-1')).toBe('');
      expect(closedTab.readQueued('conv-1')).toEqual([{ id: 'queued-1', text: 'next question' }]);
    });

    it('stays when it was changed after this page took the words in', () => {
      const { closedTab, here } = openWithDraft();
      closedTab.write('conv-1', 'something else, unsent');
      here.clear('conv-1');
      expect(closedTab.read('conv-1')).toBe('something else, unsent');
    });

    it('stays when its words were never here, in another chat, or in a new chat', () => {
      const storage = memoryStorage();
      const closedTab = createComposerDraftStorage(storage, 'closed-tab', []);
      closedTab.write('conv-1', 'yes');
      closedTab.write('conv-2', DRAFT);
      closedTab.write(null, DRAFT);
      const here = createComposerDraftStorage(storage, 'here', []);
      for (const text of ['n', 'no', 'no, ', 'no, yes', 'no, yes please']) {
        here.write('conv-1', text);
      }
      here.clear('conv-1');
      here.write(null, DRAFT);
      here.clear(null);

      expect(closedTab.read('conv-1')).toBe('yes');
      expect(closedTab.read('conv-2')).toBe(DRAFT);
      expect(closedTab.read(null)).toBe(DRAFT);
    });
  });

  it('copies a prior document’s crash text to a fresh owner on reload', () => {
    const sharedLocalStorage = memoryStorage();
    const beforeReload = createComposerDraftStorage(sharedLocalStorage, 'before-reload', []);
    expect(beforeReload.write('conv-1', 'recover me')).toBe(true);

    const afterReload = createComposerDraftStorage(sharedLocalStorage, 'after-reload', [
      'before-reload',
    ]);
    expect(afterReload.read('conv-1')).toBe('recover me');
    afterReload.clear('conv-1');

    const nextReload = createComposerDraftStorage(sharedLocalStorage, 'next-reload', [
      'after-reload',
    ]);
    expect(nextReload.read('conv-1')).toBe('');
  });

  it('carries drafts for conversations not opened during an intermediate reload', () => {
    const sharedLocalStorage = memoryStorage();
    const first = createComposerDraftStorage(sharedLocalStorage, 'first', []);
    expect(first.write('conv-1', 'first conversation')).toBe(true);
    expect(first.write('conv-2', 'second conversation')).toBe(true);

    const second = createComposerDraftStorage(sharedLocalStorage, 'second', ['first'], true);
    expect(second.read('conv-1')).toBe('first conversation');
    const third = createComposerDraftStorage(sharedLocalStorage, 'third', ['second'], true);

    expect(third.read('conv-2')).toBe('second conversation');
  });

  it('keeps a duplicated tab’s copy separate from later original-tab edits', () => {
    const sharedLocalStorage = memoryStorage();
    const original = createComposerDraftStorage(sharedLocalStorage, 'original', []);
    expect(original.write('conv-1', 'before duplicate')).toBe(true);

    const duplicate = createComposerDraftStorage(sharedLocalStorage, 'duplicate', ['original']);
    expect(duplicate.read('conv-1')).toBe('before duplicate');
    expect(original.write('conv-1', 'original later')).toBe(true);

    expect(duplicate.read('conv-1')).toBe('before duplicate');
    expect(original.read('conv-1')).toBe('original later');
  });

  it('retires the previous document’s key after a reload has copied it', () => {
    const sharedLocalStorage = memoryStorage();
    const beforeReload = createComposerDraftStorage(sharedLocalStorage, 'before', []);
    expect(beforeReload.write('conv-1', 'keep me')).toBe(true);

    const afterReload = createComposerDraftStorage(sharedLocalStorage, 'after', ['before'], true);

    expect(afterReload.read('conv-1')).toBe('keep me');
    expect(
      [...Array(sharedLocalStorage.length).keys()]
        .map((index) => sharedLocalStorage.key(index))
        .some((key) => key?.includes(':before:')),
    ).toBe(false);
  });

  it('migrates an earlier shared crash copy before removing its legacy key', () => {
    const sharedLocalStorage = memoryStorage();
    sharedLocalStorage.setItem(
      'agi-composer-draft:v1:conv-1',
      JSON.stringify({ version: 1, text: 'legacy unsent text' }),
    );
    const current = createComposerDraftStorage(sharedLocalStorage, 'current', []);

    expect(current.read('conv-1')).toBe('legacy unsent text');
    expect(sharedLocalStorage.getItem('agi-composer-draft:v1:conv-1')).toBeNull();
    expect(current.read('conv-1')).toBe('legacy unsent text');
  });

  it('does not resurrect an older copy when the current record is corrupt', () => {
    const sharedLocalStorage = memoryStorage();
    const previous = createComposerDraftStorage(sharedLocalStorage, 'previous', []);
    expect(previous.write('conv-1', 'stale text')).toBe(true);
    const current = createComposerDraftStorage(sharedLocalStorage, 'current', ['previous']);
    sharedLocalStorage.setItem('agi-composer-draft:v2:current:conv-1', '{not json');

    expect(current.read('conv-1')).toBe('');
  });
});

describe('the names of files a draft held', () => {
  it('are not read by another tab, which cannot clear them', () => {
    const sharedLocalStorage = memoryStorage();
    const holder = createComposerDraftStorage(sharedLocalStorage, 'holder', []);
    expect(holder.writeAttachments(null, ['photo.png'])).toBe(true);

    const otherTab = createComposerDraftStorage(sharedLocalStorage, 'other-tab', []);
    expect(otherTab.readAttachments(null)).toEqual([]);
    expect(otherTab.writeAttachments(null, [])).toBe(true);

    expect(holder.readAttachments(null)).toEqual(['photo.png']);
  });

  it('are named once to a duplicated tab without clearing the tab it was copied from', () => {
    const sharedLocalStorage = memoryStorage();
    const original = createComposerDraftStorage(sharedLocalStorage, 'original', []);
    expect(original.writeAttachments(null, ['photo.png'])).toBe(true);

    const duplicate = createComposerDraftStorage(sharedLocalStorage, 'duplicate', ['original']);
    expect(duplicate.readAttachments(null)).toEqual(['photo.png']);
    expect(duplicate.writeAttachments(null, [])).toBe(true);

    expect(duplicate.readAttachments(null)).toEqual([]);
    expect(duplicate.read(null)).toBe('');
    expect(original.readAttachments(null)).toEqual(['photo.png']);
  });

  it('are gone after a reload once the reloaded page has named them', () => {
    const sharedLocalStorage = memoryStorage();
    const beforeReload = createComposerDraftStorage(sharedLocalStorage, 'before', []);
    expect(beforeReload.writeAttachments('conv-1', ['photo.png'])).toBe(true);

    const afterReload = createComposerDraftStorage(sharedLocalStorage, 'after', ['before'], true);
    expect(afterReload.readAttachments('conv-1')).toEqual(['photo.png']);
    expect(afterReload.writeAttachments('conv-1', [])).toBe(true);

    const nextReload = createComposerDraftStorage(sharedLocalStorage, 'next', ['after'], true);
    expect(nextReload.readAttachments('conv-1')).toEqual([]);
  });
});

describe('words that wait in a tab that is closed', () => {
  const WORDS = { id: 'refused-1', text: 'refused words' };

  /** Every tab has its own manager over one table of locks, and closing it lets go of its own. */
  function browser() {
    const storage = memoryStorage();
    const held = new Map<string, string>();
    const tab = (name: string, account: string | null, previous: string[] = []) => {
      const locks = {
        request: async (
          lock: string,
          ...rest: [LockOptions, LockGrantedCallback<unknown>] | [LockGrantedCallback<unknown>]
        ) => {
          await Promise.resolve();
          const callback = rest.at(-1) as LockGrantedCallback<unknown>;
          if (held.has(lock)) return callback(null);
          const isShared = typeof rest[0] === 'object' && rest[0].mode === 'shared';
          if (isShared) return callback({ name: lock, mode: 'shared' });
          held.set(lock, name);
          const result = await callback({ name: lock, mode: 'exclusive' });
          held.delete(lock);
          return result;
        },
      } as unknown as LockManager;
      const identity = { author: () => account, reader: () => account };
      return createComposerDraftStorage(storage, name, previous, false, identity, locks);
    };
    const close = (name: string) => {
      for (const [lock, holder] of held) if (holder === name) held.delete(lock);
    };
    return { storage, tab, close };
  }

  it('go to the next page of the account in that chat, once', async () => {
    const { tab, close } = browser();
    const closing = tab('closing', 'account-1');
    closing.write('conv-1', 'next words');
    closing.writeUnsent('conv-1', [WORDS]);
    await Promise.resolve();
    close('closing');

    const next = tab('next', 'account-1');
    const other = tab('other', 'account-1');
    const claims = await Promise.all([
      next.claimUnsentOfClosedPages('conv-1'),
      other.claimUnsentOfClosedPages('conv-1'),
    ]);

    expect(claims).toEqual([true, false]);
    expect(next.readUnsent('conv-1')).toEqual([WORDS]);
    expect(other.readUnsent('conv-1')).toEqual([]);
    expect(await other.claimUnsentOfClosedPages('conv-1')).toBe(false);
    expect(closing.read('conv-1')).toBe('next words');
  });

  it('go to whichever page opens their chat, for every chat of the closed one', async () => {
    const { tab, close } = browser();
    const closing = tab('closing', 'account-1');
    const others = ['conv-2', 'conv-3'].map((chat) => ({ chat, words: { ...WORDS, id: chat } }));
    closing.writeUnsent('conv-1', [WORDS]);
    for (const { chat, words } of others) closing.writeUnsent(chat, [words]);
    await Promise.resolve();
    close('closing');

    const first = tab('first', 'account-1');
    const second = tab('second', 'account-1');
    expect(await first.claimUnsentOfClosedPages('conv-1')).toBe(true);
    expect(await first.claimUnsentOfClosedPages('conv-2')).toBe(true);
    expect(await second.claimUnsentOfClosedPages('conv-3')).toBe(true);
    expect(second.readUnsent('conv-3')).toEqual([others[1]?.words]);
  });

  it('stay with a tab that is still open, also when it is duplicated', async () => {
    const { tab } = browser();
    const open = tab('open', 'account-1');
    open.writeUnsent('conv-1', [WORDS]);
    await Promise.resolve();
    const copy = tab('copy', 'account-1', ['open']);

    expect(copy.readUnsent('conv-1')).toEqual([]);
    expect(await copy.claimUnsentOfClosedPages('conv-1')).toBe(false);
    expect(open.readUnsent('conv-1')).toEqual([WORDS]);
  });

  it('go along to the next page of the tab in a new chat', () => {
    const { tab } = browser();
    tab('before', 'account-1').writeUnsent(null, [WORDS]);
    expect(tab('after', 'account-1', ['before']).readUnsent(null)).toEqual([WORDS]);
  });

  describe('leave the rest of its record', () => {
    const DAY_MS = 24 * 60 * 60 * 1000;
    const KEY = 'agi-composer-draft:v2:closing:conv-1';
    const later = (days: number) => vi.setSystemTime(Date.now() + days * DAY_MS);

    beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
    afterEach(() => void vi.useRealTimers());

    const closed = async (draft: string) => {
      const { storage, tab, close } = browser();
      const closing = tab('closing', 'account-1');
      closing.write('conv-1', draft);
      closing.writeUnsent('conv-1', [WORDS]);
      await Promise.resolve();
      close('closing');
      return { storage, tab };
    };

    it('to go on the day it would have gone without them', async () => {
      const { storage, tab } = await closed('next words');

      later(UNSENT_WORK_KEPT_DAYS - 1);
      expect(await tab('next', 'account-1').claimUnsentOfClosedPages('conv-1')).toBe(true);
      expect(storage.getItem(KEY)).toContain('next words');

      later(2);
      tab('later', 'account-1');
      expect(storage.getItem(KEY)).toBeNull();
    });

    it('to go on that day too when only its draft was sent elsewhere', async () => {
      const { storage, tab } = await closed('next words');

      later(UNSENT_WORK_KEPT_DAYS - 1);
      const next = tab('next', 'account-1');
      next.write('conv-1', 'next words');
      next.clear('conv-1');
      expect(storage.getItem(KEY)).toContain(WORDS.text);
      expect(storage.getItem(KEY)).not.toContain('next words');

      later(2);
      tab('later', 'account-1');
      expect(storage.getItem(KEY)).toBeNull();
    });
  });

  it('are nobody else’s, and not those of another chat', async () => {
    const { tab, close } = browser();
    tab('closing', 'account-1').writeUnsent('conv-1', [WORDS]);
    tab('visitor', null).writeUnsent('conv-1', [{ id: 'visitor-1', text: 'a visitor' }]);
    await Promise.resolve();
    close('closing');
    close('visitor');

    const stranger = tab('stranger', 'account-2');
    expect(await stranger.claimUnsentOfClosedPages('conv-1')).toBe(false);
    expect(await tab('nobody', null).claimUnsentOfClosedPages('conv-1')).toBe(false);
    const same = tab('same', 'account-1');
    expect(await same.claimUnsentOfClosedPages('conv-2')).toBe(false);
    expect(await same.claimUnsentOfClosedPages('conv-1')).toBe(true);
    expect(same.readUnsent('conv-1')).toEqual([WORDS]);
  });
});
