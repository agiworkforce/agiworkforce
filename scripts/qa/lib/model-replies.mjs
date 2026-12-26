// What the test model answers. The words a tester types choose the answer, so
// the same step shows the same thing on every machine and costs nothing.

import {
  CHART,
  DIAGRAM,
  DOCUMENT,
  DRAWINGS,
  EMAIL,
  FORM,
  MAP,
  PLAN,
  QUESTIONS,
  RECIPE,
  RESEARCH_PLAN,
  SEVERAL,
  SHEET,
  SLIDES,
  STEPS,
  STUDY,
  SUM,
  WRITING,
} from './model-documents.mjs';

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

const notOffered = (name, tools) => ({
  text: `The tool ${name || '(none named)'} was not offered. Offered: ${tools.join(', ') || 'none'}.`,
});

/**
 * Calls the first of these tools the app offers. An agent with many tools offers only
 * some and `tool_search` for the rest, so there the search comes first.
 */
function callFirst(calls, { tools, called }, before, after) {
  const names = Object.keys(calls);
  if (names.some((name) => called.includes(name))) return { text: after };
  const name = names.find((candidate) => tools.includes(candidate));
  if (name) return { text: before, tool: { name, input: calls[name] } };
  if (tools.includes('tool_search') && !called.includes('tool_search')) {
    const input = { query: `select:${names.join(',')}` };
    return { text: 'I will look for the tool.', tool: { name: 'tool_search', input } };
  }
  return notOffered(names.join(' or '), tools);
}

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
  badsource: {
    shows:
      'an answer with two sources: example.com, and "Unsafe Example", whose address is refused, so it is no link (with a Google model)',
    reply: () => ({
      text: 'The first page is safe. The second page is not.',
      sources: [
        {
          url: 'https://example.com/',
          title: 'Example Domain',
          sentence: 'The first page is safe.',
        },
        {
          url: 'javascript:alert(1)',
          title: 'Unsafe Example',
          sentence: 'The second page is not.',
        },
      ],
    }),
  },
  document: {
    shows: 'a document titled "Test document" as a card that opens beside the chat',
    reply: () => ({ text: DOCUMENT }),
  },
  several: {
    shows:
      'five documents, "Test document one" to "five": three cards, "+2 more" and "Download all"',
    reply: () => ({ text: SEVERAL }),
  },
  slides: {
    shows: 'a deck titled "Test slides" with three slides',
    reply: () => ({ text: SLIDES }),
  },
  study: {
    shows: 'a study set titled "Test study set": a quiz with two questions and two flashcards',
    reply: () => ({ text: STUDY }),
  },
  sheet: {
    shows: 'a CSV block of 3 rows with the columns Item, Count, Price',
    reply: () => ({ text: SHEET }),
  },
  diagram: {
    shows: 'a diagram of three boxes: Start, Check, Done',
    reply: () => ({ text: DIAGRAM }),
  },
  chart: {
    shows: 'a bar chart titled "Fruit sold": Apple 12, Pear 7, Plum 3',
    reply: () => ({ text: CHART }),
  },
  email: {
    shows: 'an email draft to ada@example.com with the subject "Test email"',
    reply: () => ({ text: EMAIL }),
  },
  writing: {
    shows: 'a writing block of two lines',
    reply: () => ({ text: WRITING }),
  },
  recipe: {
    shows: 'a recipe card "Test pancakes" for 4 servings, two ingredients, two instructions',
    reply: () => ({ text: RECIPE }),
  },
  steps: {
    shows: 'a steps card "Set up a test lamp" with three steps',
    reply: () => ({ text: STEPS }),
  },
  sum: {
    shows: 'a calculation card with the result 4.80',
    reply: () => ({ text: SUM }),
  },
  form: {
    shows:
      'a form "Test form": a name, a size, two extras, a slider for cups and the button "Send it"',
    reply: () => ({ text: FORM }),
  },
  map: {
    shows: 'a map with three places: Chicago, Indianapolis, Louisville',
    reply: () => ({ text: MAP }),
  },
  drawings: {
    shows: 'three drawings to page through: a blue, a green and a red square',
    reply: () => ({ text: DRAWINGS }),
  },
  question: {
    shows:
      'two questions with choices, "Which colour do you want?" and "How many do you want?", where the app offers questions',
    reply: (request) =>
      callFirst(
        {
          ask_clarifying_questions: { questions: QUESTIONS },
          ask_user: { questions: QUESTIONS },
        },
        request,
        'I need to know two things.',
        'The questions are done.',
      ),
  },
  plan: {
    shows:
      'a plan of three steps, "Look at the files", "Make the change", "Check the result", where the agent can write a plan',
    reply: (request) =>
      callFirst(
        {
          update_plan: {
            steps: PLAN.map((description, index) => ({
              description,
              status: index === 0 ? 'in_progress' : 'pending',
            })),
          },
          todo_write: {
            todos: PLAN.map((content, index) => ({
              content,
              status: index === 0 ? 'in_progress' : 'pending',
            })),
          },
        },
        request,
        'I will write a plan.',
        'The plan is ready.',
      ),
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
    reply({ rest, tools, called }) {
      const [, name = '', json = ''] = rest.match(/^(\S+)\s*([\s\S]*)$/) ?? [];
      if (!name) return notOffered(name, tools);
      let input;
      try {
        input = json.trim() ? JSON.parse(json) : {};
      } catch {
        return { text: `The input after ${name} is not valid JSON.` };
      }
      return callFirst(
        { [name]: input },
        { tools, called },
        `I will use ${name}.`,
        `The tool ${name} answered. That is all.`,
      );
    },
  },
};

/** Work the product does behind a chat. It carries the tester's words, so it is told apart first. */
const BEHIND = [
  {
    // A made picture and a checked answer need a verdict, or the app refuses them.
    name: 'safety check',
    test: /\{"verdict":"allow"\|"block"/,
    reply: (ask) => ({
      text: JSON.stringify(
        /\bQA blocked\b/.test(ask)
          ? { verdict: 'block', categories: ['likeness'] }
          : { verdict: 'allow', categories: [] },
      ),
    }),
  },
  {
    name: 'task plan',
    test: /reply with ONLY a JSON array of \d+-\d+ short, concrete step strings/i,
    anywhere: true,
    reply: () => ({ text: JSON.stringify(PLAN) }),
  },
  {
    name: 'research plan',
    test: /^Planning phase: before searching, plan the web searches/i,
    reply: (_ask, earlier) => ({
      text: JSON.stringify({
        ...RESEARCH_PLAN,
        questions: /\bQA question\b/.test(earlier) ? QUESTIONS : [],
      }),
    }),
  },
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
 * The answer to one request. `ask` is the last message a person wrote, `earlier`
 * the ones before it and `system` the instructions around them.
 *
 * @param {{ ask: string, earlier?: string, system?: string, tools?: string[], called?: string[], received?: string, wantsJson?: boolean }} request
 * @returns {{ kind: string, text: string, tool?: { name: string, input: any }, status?: number, [field: string]: any }}
 */
export function replyTo({
  ask,
  earlier = '',
  system = '',
  tools = [],
  called = [],
  received = '',
  wantsJson = false,
}) {
  const behind = BEHIND.find(
    (kind) => kind.test.test(system) || kind.test.test(kind.anywhere ? ask : ask.slice(0, 400)),
  );
  if (behind) return { kind: behind.name, ...behind.reply(ask, earlier) };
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
    ...CUES[name].reply({ rest: last[2].trim(), tools, called, received }),
  };
}
