import { describe, expect, it } from 'vitest';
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
