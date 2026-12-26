import type { Memento } from 'vscode';
import { describe, expect, it } from 'vitest';
import {
  copyTypedMessages,
  matchSentMessages,
  rememberSentMessage,
  rememberTypedText,
  sentContextFor,
  typedTextFor,
} from '../features/sidebar-webview/typedMessages';

function store(): { data: Map<string, unknown>; memento: Memento } {
  const data = new Map<string, unknown>();
  const memento = {
    get: (key: string) => data.get(key),
    update: async (key: string, value: unknown) => {
      data.set(key, structuredClone(value));
    },
    keys: () => [...data.keys()],
  } as Memento;
  return { data, memento };
}

describe('saved message context', () => {
  it('finds a message sent before the window reloaded, and keeps no copy of the file', async () => {
    const { data, memento } = store();
    const typed = 'What does this do?';
    const selection = 'const lighthouse = 7;\nconst harbour = 9;';
    await rememberSentMessage(memento, 'thread-1', {
      typed,
      turnId: 'turn-1',
      context: [
        { label: 'cart.js:4-5', kind: 'selection', text: selection },
        { label: 'cart.js', kind: 'active-file' },
      ],
    });
    expect(JSON.stringify([...data.values()])).not.toContain('lighthouse');

    // The turn had not reached the transcript yet; nothing is given up.
    await matchSentMessages(memento, 'thread-1', []);
    const joined = `Answer briefly.\n\n${typed}\n\nSelected in cart.js:\n${selection}\n(end)`;
    await matchSentMessages(memento, 'thread-1', [
      { role: 'user', text: 'What does this do?', index: 0, turnId: 'turn-0' },
      { role: 'assistant', text: 'It counts.', index: 1, turnId: 'turn-0' },
      { role: 'user', text: joined, index: 2, turnId: 'turn-1' },
    ]);

    expect(typedTextFor(memento, 'thread-1', joined)).toBe(typed);
    expect(sentContextFor(memento, 'thread-1', joined)).toEqual([
      { label: 'cart.js:4-5', kind: 'selection', text: selection },
      { label: 'cart.js', kind: 'active-file' },
    ]);
    expect(JSON.stringify([...data.values()])).not.toContain('unmatched');
  });

  it('knows a message again after a summary gave it another number, and one kept by number', async () => {
    const { data, memento } = store();
    const old = 'old\n\ncontext';
    await rememberTypedText(memento, 'thread-1', old, 'old');
    const saved = structuredClone(data.get('agiWorkforce.typedMessages')) as Record<
      string,
      { messages: Record<string, unknown> }
    >;
    const thread = saved['thread-1']!;
    thread.messages = { '4': Object.values(thread.messages)[0] };
    data.set('agiWorkforce.typedMessages', saved);
    await rememberTypedText(memento, 'thread-1', 'new\n\ncontext', 'new');

    expect(typedTextFor(memento, 'thread-1', old)).toBe('old');
    expect(typedTextFor(memento, 'thread-1', 'new\n\ncontext')).toBe('new');
  });

  it('gives a copy of a chat its messages as they were typed, and shows none that differ', async () => {
    const { memento } = store();
    await rememberTypedText(memento, 'thread-1', 'first\n\ncontext', 'first');
    await rememberTypedText(memento, 'thread-1', 'second\n\ncontext', 'second');
    await copyTypedMessages(memento, 'thread-1', 'copy');

    expect(typedTextFor(memento, 'copy', 'first\n\ncontext')).toBe('first');
    expect(typedTextFor(memento, 'copy', 'written in the copy')).toBeUndefined();
    await rememberTypedText(memento, 'copy', 'other\n\ncontext', 'other');
    expect(typedTextFor(memento, 'thread-1', 'second\n\ncontext')).toBe('second');
  });

  it('reads the admitted excerpt from its exact transcript message', async () => {
    const { data, memento } = store();
    const typed = 'Review this selection';
    const selection = 'Example source line, as it was when sent';
    const message = `${typed}\n\n${selection}`;
    await rememberTypedText(memento, 'thread-1', message, typed, [
      { label: 'notes.txt selection', kind: 'selection', text: selection },
    ]);

    expect(typedTextFor(memento, 'thread-1', message)).toBe(typed);
    expect(sentContextFor(memento, 'thread-1', message)).toEqual([
      { label: 'notes.txt selection', kind: 'selection', text: selection },
    ]);
    expect(sentContextFor(memento, 'thread-1', `${typed}\n\nA later file edit`)).toBeUndefined();
    expect(sentContextFor(memento, 'thread-2', message)).toBeUndefined();
    expect(JSON.stringify([...data.values()])).not.toContain(selection);
  });
});
