import type { Memento } from 'vscode';
import { describe, expect, it } from 'vitest';
import {
  copyTypedMessages,
  forgetSentMessages,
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

  describe('a message the CLI refused before it kept it', () => {
    const user = (text: string, index?: number, turnId?: string) => ({
      role: 'user',
      text,
      ...(index === undefined ? {} : { index }),
      ...(turnId === undefined ? {} : { turnId }),
    });
    const refused = (memento: Memento, typed: string, turnId: string, after: number) =>
      rememberSentMessage(memento, 'thread-1', {
        typed,
        turnId,
        after,
        context: [{ label: 'cart.js', kind: 'active-file' }],
      });

    it('names no summarized message, whether or not it was a command', async () => {
      const { data, memento } = store();
      const stored = [user('Explain the parser'), user('Now the lexer'), user('A summary', 0)];
      await refused(memento, '/review src', 'turn-3', 0);
      await matchSentMessages(memento, 'thread-1', stored, 'turn-3');
      await refused(memento, 'Now the lexer', 'turn-4', 0);
      await matchSentMessages(memento, 'thread-1', stored, 'turn-4');

      for (const { text } of stored) {
        expect(typedTextFor(memento, 'thread-1', text)).toBeUndefined();
        expect(sentContextFor(memento, 'thread-1', text)).toBeUndefined();
      }
      expect(JSON.stringify([...data.values()])).not.toContain('unmatched');
    });

    it.each(['test', '/review src', 'Explain the parser'])(
      'is forgotten with its turn in a folder without git: %s',
      async (typed) => {
        const { memento } = store();
        const earlier = user('Explain the parser', 0);
        const answer = { role: 'assistant', text: 'It reads.', index: 1 };
        await refused(memento, typed, 'turn-2', 1);
        await matchSentMessages(memento, 'thread-1', [earlier, answer], 'turn-2');

        const later = 'test the parser with unicode names';
        await rememberSentMessage(memento, 'thread-1', {
          typed: later,
          turnId: 'turn-3',
          after: 1,
          context: [],
        });
        const stored = [earlier, answer, user(later, 2)];
        await matchSentMessages(memento, 'thread-1', stored, 'turn-3');
        const third = [...stored, user('and one more', 3)];
        await matchSentMessages(memento, 'thread-1', third, 'turn-4');

        for (const { text } of third) {
          expect(typedTextFor(memento, 'thread-1', text)).toBeUndefined();
          expect(sentContextFor(memento, 'thread-1', text)).toBeUndefined();
        }
      },
    );

    it('never takes the place of what a kept message was typed as', async () => {
      const { memento } = store();
      const joined = 'Look here\n\ntest\n\nIn cart.js';
      await rememberTypedText(memento, 'thread-1', joined, 'Look here');
      await rememberSentMessage(memento, 'thread-1', { typed: 'test', turnId: 'x', context: [] });
      await matchSentMessages(memento, 'thread-1', [user(joined, 0)]);
      expect(typedTextFor(memento, 'thread-1', joined)).toBe('Look here');
    });
  });

  it('still knows a message in a folder without git, also after a summary renumbered the chat', async () => {
    const { memento } = store();
    const context = [{ label: 'cart.js', kind: 'active-file' as const }];
    for (const [turn, typed, after, index] of [
      [1, 'first', 6, 7],
      [2, 'second', 7, 2],
      [3, '/review src', 2, 3],
    ] as const) {
      const text = typed.startsWith('/') ? 'Review it.' : `${typed}\n\nIn cart.js`;
      await rememberSentMessage(memento, 'thread-1', {
        typed,
        turnId: `turn-${turn}`,
        after,
        context,
      });
      await matchSentMessages(memento, 'thread-1', [{ role: 'user', text, index }], `turn-${turn}`);
      expect(typedTextFor(memento, 'thread-1', text)).toBe(typed);
      expect(sentContextFor(memento, 'thread-1', text)).toEqual(context);
    }
  });

  it('forgets only as many of the newest messages of a turn as it never read', async () => {
    const { data, memento } = store();
    for (const typed of ['the question', 'read by the model', 'never read']) {
      await rememberSentMessage(memento, 'thread-1', { typed, turnId: 'turn-1', context: [] });
    }
    await forgetSentMessages(memento, 'thread-1', 'turn-1', 0);
    expect(JSON.stringify([...data.values()])).toContain('never read');
    await forgetSentMessages(memento, 'thread-1', 'turn-1', 1);
    const kept = JSON.stringify([...data.values()]);
    expect(kept).not.toContain('never read');
    expect(kept).toContain('the question');
    expect(kept).toContain('read by the model');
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
