// What the test model answers. The words a tester types choose the answer, so
// the same step shows the same thing on every machine and costs nothing.

const COLUMNS = ['Item', 'Count', 'Price'];
const LONG_LINES = 120;

const TABLE = [
  '| Item | Count | Price |',
  '| --- | ---: | ---: |',
  '| Pencil | 12 | $0.40 |',
  '| Notebook | 3 | $2.50 |',
  '| Eraser | 7 | $0.25 |',
].join('\n');

const CODE = [
  'Here is a small function.',
  '',
  '```javascript',
  'export function add(a, b) {',
  '  return a + b;',
  '}',
  '```',
  '',
  'It adds two numbers.',
].join('\n');

const MARKDOWN = [
  '## Test heading',
  '',
  'A paragraph with **bold**, *italic*, `code` and a [link](https://example.com/).',
  '',
  '1. First step',
  '2. Second step',
  '',
  '- A point',
  '- Another point',
  '',
  '> A quoted line.',
].join('\n');

const HTML = [
  'Here is a page.',
  '',
  '```html',
  '<!doctype html>',
  '<html lang="en">',
  '  <head><title>Test page</title></head>',
  '  <body>',
  '    <h1>Test page</h1>',
  '    <button onclick="this.textContent = \'Pressed\'">Press me</button>',
  '  </body>',
  '</html>',
  '```',
].join('\n');

const long = () =>
  Array.from(
    { length: LONG_LINES },
    (_, index) => `Line ${index + 1} of ${LONG_LINES}. This answer is long on purpose.`,
  ).join('\n\n');

/**
 * Every cue, what it does, and nothing hidden: docs/qa/README.md shows this list
 * and scripts/check-qa-coverage.test.mjs keeps the two the same.
 */
export const CUES = {
  short: {
    shows: 'one sentence: "Short answer from the test model."',
    reply: () => ({ text: 'Short answer from the test model.' }),
  },
  long: {
    shows: `${LONG_LINES} numbered lines, about 40 seconds, for Stop and for leaving mid-answer`,
    reply: () => ({ text: long(), wordMs: 40 }),
  },
  markdown: {
    shows: 'a heading, a paragraph with a link, two lists and a quote',
    reply: () => ({ text: MARKDOWN }),
  },
  table: {
    shows: `a table of 3 rows with the columns ${COLUMNS.join(', ')}`,
    reply: () => ({ text: TABLE }),
  },
  code: {
    shows: 'a JavaScript code block of 3 lines between two sentences',
    reply: () => ({ text: CODE }),
  },
  html: {
    shows: 'a small web page titled "Test page" with a button "Press me"',
    reply: () => ({ text: HTML }),
  },
  think: {
    shows: 'thinking first, then "I thought about it, and the answer is 42."',
    reply: () => ({
      thinking: 'The question asks for a number. I check it twice.',
      text: 'I thought about it, and the answer is 42.',
    }),
  },
  wait: {
    shows: 'nothing for 10 seconds, then the short answer',
    reply: () => ({ delayMs: 10_000, text: 'Short answer from the test model.' }),
  },
  stall: {
    shows: 'three words, then nothing more until you stop it',
    reply: () => ({ text: 'This answer stalls', stall: true }),
  },
  cut: {
    shows: 'half a sentence, then the connection breaks',
    reply: () => ({ text: 'This answer breaks off in the middle of', cut: true }),
  },
  empty: { shows: 'an answer with no words in it', reply: () => ({ text: '' }) },
  refuse: {
    shows: 'a polite refusal',
    reply: () => ({ text: 'I cannot help with that request.' }),
  },
  error: {
    shows: 'the provider fails with status 500',
    reply: () => ({ status: 500, message: 'The test model failed on purpose.' }),
  },
  limit: {
    shows: 'the provider refuses with status 429, retry after 30 seconds',
    reply: () => ({
      status: 429,
      message: 'The test model is over its limit on purpose.',
      retryAfter: 30,
    }),
  },
  search: {
    shows: 'an answer with two sources, example.com and example.org (with a Google model)',
    reply: () => ({
      text: 'The first page says yes. The second page says no.',
      sources: [
        {
          url: 'https://example.com/',
          title: 'Example Domain',
          sentence: 'The first page says yes.',
        },
        {
          url: 'https://example.org/',
          title: 'Second Example',
          sentence: 'The second page says no.',
        },
      ],
    }),
  },
  files: {
    shows: 'how many pictures, files and characters reached the model',
    reply: ({ received }) => ({ text: received }),
  },
  echo: {
    shows: 'the rest of your line, word for word',
    reply: ({ rest }) => ({ text: rest || 'Nothing to repeat.' }),
  },
  tool: {
    shows:
      'a call of the tool you name, for example: QA tool write_file {"path":"a.txt","content":"hi"}',
    reply({ rest, tools, toolResults }) {
      const [, name = '', json = ''] = rest.match(/^(\S+)\s*([\s\S]*)$/) ?? [];
      if (toolResults > 0) return { text: `The tool ${name} answered. That is all.` };
      if (!tools.includes(name)) {
        return {
          text: `The tool ${name || '(none named)'} was not offered. Offered: ${tools.join(', ') || 'none'}.`,
        };
      }
      let input;
      try {
        input = json.trim() ? JSON.parse(json) : {};
      } catch {
        return { text: `The input after ${name} is not valid JSON.` };
      }
      return { text: `I will use ${name}.`, tool: { name, input } };
    },
  },
};

/** Work the product does behind a chat. It carries the tester's words, so it is told apart first. */
const BEHIND = [
  {
    name: 'title',
    test: /write a short title|name this (conversation|session|thread)|generate a (short |concise )?title/i,
    reply: (ask) => {
      const words = (ask.match(/<message>([\s\S]*?)<\/message>/)?.[1] ?? ask)
        .trim()
        .split(/\s+/)
        .slice(0, 4)
        .join(' ');
      return { text: `Test chat ${words}`.replace(/[^\p{L}\p{N} ]/gu, '').trim() };
    },
  },
  {
    name: 'follow-ups',
    test: /follow-up questions a reader would ask/i,
    reply: () => ({
      text: 'What is the first detail?\nWhat is the second detail?\nWhat is the third detail?',
    }),
  },
];

/**
 * The answer to one request. `ask` is the last message a person wrote, `system`
 * the instructions around it.
 */
export function replyTo({
  ask,
  system = '',
  tools = [],
  toolResults = 0,
  received = '',
  wantsJson = false,
}) {
  const behind = BEHIND.find((kind) => kind.test.test(system) || kind.test.test(ask.slice(0, 400)));
  if (behind) return { kind: behind.name, ...behind.reply(ask) };
  if (wantsJson) return { kind: 'json', text: '{}' };
  const cues = [...ask.matchAll(/\bQA (\w+)\b[ \t]*([^\n]*)/g)].filter(([, name]) =>
    Object.hasOwn(CUES, name.toLowerCase()),
  );
  const last = cues.at(-1);
  if (!last) {
    const start = ask.replace(/\s+/g, ' ').trim().slice(0, 60);
    return { kind: 'answer', text: `Test model answer to: ${start || 'an empty message'}` };
  }
  const name = last[1].toLowerCase();
  return {
    kind: `QA ${name}`,
    ...CUES[name].reply({ rest: last[2].trim(), tools, toolResults, received }),
  };
}
