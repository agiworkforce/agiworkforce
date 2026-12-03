import { describe, expect, it } from 'vitest';

import { detectWorkTask } from '../work-task';

const STAYS_CHAT = [
  'What are autonomous agents?',
  'How do I use tools in LangChain?',
  'Use parallel agents to explain what a subagent is',
  'Make 3 separate images of a cat in a hat',
  'Write a poem about the sea',
  "What's the latest Python release?",
  'Make a CSV of fruits and prices: apple 1.20, banana 0.90, cherry 2.10',
  'Create a spreadsheet with my monthly budget: rent 1200, food 400.50',
  'Write 12 paragraphs about the history of Rome',
  'Explain end-to-end encryption in simple terms',
  'What is a background task in Celery?',
  "Don't run this as a task, just answer: what is 2 + 2?",
  'Summarize this article and list three takeaways',
  'Steps to bake bread: 1. mix the flour 2. knead the dough 3. bake for 40 minutes',
  '1. What is a report?\n2. What is a spreadsheet?\n3. What is a deck?',
  'How should I research competitors, compare their pricing and write a report?',
  'Write a story, create a title for it, and draft a short blurb for the back cover',
  'Fix this:\n```ts\nfunction a() { research(); compare(); write(); }\n```\nIt should build a report.',
  'hi',
  '',
];

const BECOMES_WORK: Array<[string, 'explicit_request' | 'multi_step_deliverable']> = [
  ['Run this as a task: gather the Q3 sales numbers from the files I shared', 'explicit_request'],
  ['Can you do it as a background task?', 'explicit_request'],
  ['Please work on this in the background and tell me when it is done', 'explicit_request'],
  [
    'Research the five biggest CRM vendors, compare their pricing and features, then build a spreadsheet and write a one-page summary report.',
    'multi_step_deliverable',
  ],
  [
    '1. Find the top 10 competitors in home solar\n2. Collect their pricing\n3. Compare their warranties\n4. Put it all in a spreadsheet',
    'multi_step_deliverable',
  ],
  [
    'Could you analyze the attached survey results, summarize the main complaints, and prepare a slide deck for Monday?',
    'multi_step_deliverable',
  ],
];

describe('detectWorkTask', () => {
  it.each(STAYS_CHAT)('keeps an ordinary chat as chat: %j', (message) => {
    expect(detectWorkTask(message)).toBeNull();
  });

  it.each(BECOMES_WORK)('treats a multi-step task as Work: %j', (message, reason) => {
    expect(detectWorkTask(message)).toBe(reason);
  });
});

describe('detectWorkTask on very long messages', () => {
  const task =
    'Research the market, compare the vendors and write the report in a spreadsheet, then prepare a deck.';

  it('still splits a long task into its steps', () => {
    expect(detectWorkTask(`${task}${' '.repeat(100_000)}`)).toBe('multi_step_deliverable');
    expect(detectWorkTask(`${task}  and  then  ${' '.repeat(50_000)}ship it`)).toBe(
      'multi_step_deliverable',
    );
  });

  it.each([
    ['spaces with no conjunction after them', `report ${'a'.repeat(5)}${' '.repeat(200_000)}x`],
    ['spaces before and after "and"', `report${' '.repeat(100_000)}and${' '.repeat(100_000)}x`],
    ['spaces before "then" glued to a word', `report${' '.repeat(100_000)}thenx`],
    ['spaces and newlines', `report${' \n'.repeat(100_000)}x`],
    ['many commas', `report${', '.repeat(100_000)}x`],
  ])('reads %s in linear time', (_name, message) => {
    const started = performance.now();
    detectWorkTask(`${task} ${message}`);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
