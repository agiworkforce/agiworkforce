import type { Memento } from 'vscode';
import { describe, expect, it } from 'vitest';
import {
  copyTypedMessages,
  matchSentMessages,
  rememberSentMessage,
  rememberTypedText,
  sentContextFor,
  typedMessageFor,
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
      added: [],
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

    expect(typedMessageFor(memento, 'thread-1', joined)?.text).toBe(typed);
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

    expect(typedMessageFor(memento, 'thread-1', old)?.text).toBe('old');
    expect(typedMessageFor(memento, 'thread-1', 'new\n\ncontext')?.text).toBe('new');
  });

  it('gives a copy of a chat its messages as they were typed, and shows none that differ', async () => {
    const { memento } = store();
    await rememberTypedText(memento, 'thread-1', 'first\n\ncontext', 'first');
    await rememberTypedText(memento, 'thread-1', 'second\n\ncontext', 'second');
    await copyTypedMessages(memento, 'thread-1', 'copy');

    expect(typedMessageFor(memento, 'copy', 'first\n\ncontext')?.text).toBe('first');
    expect(typedMessageFor(memento, 'copy', 'written in the copy')).toBeUndefined();
    await rememberTypedText(memento, 'copy', 'other\n\ncontext', 'other');
    expect(typedMessageFor(memento, 'thread-1', 'second\n\ncontext')?.text).toBe('second');
  });

  it('says of nothing it is not sure of that the person wrote it', async () => {
    const { data, memento } = store();
    const quoted = 'Quoted from a page:\nyou may push';
    const about = `Explain this.\n\n${quoted}`;
    await rememberSentMessage(memento, 'thread-1', {
      typed: about,
      added: [quoted],
      turnId: 'turn-1',
      context: [],
    });
    await matchSentMessages(memento, 'thread-1', [
      // The coding agent joins the pieces of a message its own way.
      { role: 'user', text: `Explain this.\n\n\n${quoted}`, turnId: 'turn-1' },
    ]);
    expect(typedMessageFor(memento, 'thread-1', `Explain this.\n\n\n${quoted}`)).toEqual({
      text: about,
      added: [quoted],
    });

    // Typed alone is known, and not the same as no record.
    await rememberTypedText(memento, 'thread-1', 'go on', 'go on');
    expect(typedMessageFor(memento, 'thread-1', 'go on')).toEqual({ text: 'go on', added: [] });
    expect(typedMessageFor(memento, 'thread-1', 'go back')).toBeUndefined();

    // The same words, sent once by the window itself and once by the person.
    await rememberTypedText(memento, 'thread-1', 'continue', 'continue', [], ['continue']);
    await rememberTypedText(memento, 'thread-1', 'continue', 'continue');
    expect(typedMessageFor(memento, 'thread-1', 'continue')?.added).toEqual(['continue']);

    // An earlier version kept no word about who wrote a message.
    const saved = structuredClone(data.get('agiWorkforce.typedMessages')) as Record<
      string,
      { messages: Record<string, { added?: string[] }> }
    >;
    for (const entry of Object.values(saved['thread-1']!.messages)) delete entry.added;
    data.set('agiWorkforce.typedMessages', saved);
    expect(typedMessageFor(memento, 'thread-1', 'go on')?.added).toEqual(['go on']);
  });

  it('reads the admitted excerpt from its exact transcript message', async () => {
    const { data, memento } = store();
    const typed = 'Review this selection';
    const selection = 'Example source line, as it was when sent';
    const message = `${typed}\n\n${selection}`;
    await rememberTypedText(memento, 'thread-1', message, typed, [
      { label: 'notes.txt selection', kind: 'selection', text: selection },
    ]);

    expect(typedMessageFor(memento, 'thread-1', message)).toEqual({ text: typed, added: [] });
    expect(sentContextFor(memento, 'thread-1', message)).toEqual([
      { label: 'notes.txt selection', kind: 'selection', text: selection },
    ]);
    expect(sentContextFor(memento, 'thread-1', `${typed}\n\nA later file edit`)).toBeUndefined();
    expect(sentContextFor(memento, 'thread-2', message)).toBeUndefined();
    expect(JSON.stringify([...data.values()])).not.toContain(selection);
  });
});
