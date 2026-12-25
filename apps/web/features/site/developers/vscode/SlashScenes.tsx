import type { ReactNode } from 'react';
import type { EditorLine } from '../EditorScene';

const GREET_MODULE = './greet';

export interface SlashScene {
  file: string;
  symbol?: string;
  lines: readonly EditorLine[];
  reply: ReactNode;
}

const SIGNATURE = 'export function greet(name: string): string {';
const BODY = '  return `Hello, ${name}`;';
const END = '}';

const SELECTED: readonly EditorLine[] = [
  { text: SIGNATURE, selected: true },
  { text: BODY, selected: true },
  { text: END, selected: true },
];

/** What each command does to the same three lines. Written by us, and shown on Auto. */
export const SLASH_SCENES: Record<string, SlashScene> = {
  '/explain': {
    file: 'greet.ts',
    symbol: 'greet',
    lines: SELECTED,
    reply: (
      <>
        <p>
          <code>greet</code> takes a name and returns a greeting for it.
        </p>
        <p>
          It puts the name straight into the string, so an empty name returns &ldquo;Hello, &rdquo;
          with a comma and a space at the end.
        </p>
      </>
    ),
  },
  '/fix': {
    file: 'greet.ts',
    symbol: 'greet',
    lines: [
      { text: SIGNATURE },
      { text: BODY, change: 'remove' },
      { text: '  const trimmed = name.trim();', change: 'add' },
      { text: "  return trimmed ? `Hello, ${trimmed}` : 'Hello';", change: 'add' },
      { text: END },
    ],
    reply: (
      <>
        <p>An empty name leaves a comma with nothing after it.</p>
        <p>
          The edit trims the name and falls back to a plain Hello. Accept or reject it in the diff.
        </p>
      </>
    ),
  },
  '/refactor': {
    file: 'greet.ts',
    symbol: 'greet',
    lines: [
      { text: "const GREETING = 'Hello';", change: 'add' },
      { text: '', change: 'add' },
      { text: SIGNATURE },
      { text: BODY, change: 'remove' },
      { text: '  return `${GREETING}, ${name}`;', change: 'add' },
      { text: END },
    ],
    reply: (
      <>
        <p>
          <strong>Name the greeting.</strong> The word sits in one constant, so a second language or
          a second function can share it.
        </p>
        <p>What the function returns does not change.</p>
      </>
    ),
  },
  '/tests': {
    file: 'greet.test.ts',
    lines: [
      { text: `import { greet } from '${GREET_MODULE}';`, change: 'add' },
      { text: '', change: 'add' },
      { text: "it('greets a person by name', () => {", change: 'add' },
      { text: "  expect(greet('Ada')).toBe('Hello, Ada');", change: 'add' },
      { text: '});', change: 'add' },
      { text: '', change: 'add' },
      { text: "it('greets without a name', () => {", change: 'add' },
      { text: "  expect(greet('')).toBe('Hello');", change: 'add' },
      { text: '});', change: 'add' },
    ],
    reply: (
      <>
        <p>Two tests: a name, and an empty name.</p>
        <p>
          The second one fails until the empty name is handled. Run <code>/fix</code> on the
          function next.
        </p>
      </>
    ),
  },
  '/docs': {
    file: 'greet.ts',
    symbol: 'greet',
    lines: [
      { text: '/**', change: 'add' },
      { text: ' * Greets a person by name.', change: 'add' },
      { text: ' *', change: 'add' },
      { text: ' * @param name - The name to greet.', change: 'add' },
      { text: ' * @returns The greeting, ready to show.', change: 'add' },
      { text: ' */', change: 'add' },
      { text: SIGNATURE },
      { text: BODY },
      { text: END },
    ],
    reply: (
      <p>
        A comment above the function says what it takes and what it returns. Your editor shows it
        wherever <code>greet</code> is used.
      </p>
    ),
  },
  '/model': {
    file: 'greet.ts',
    symbol: 'greet',
    lines: SELECTED.map(({ text }) => ({ text })),
    reply: <p>Model selector opened. Your next message will use the selected model.</p>,
  },
};
