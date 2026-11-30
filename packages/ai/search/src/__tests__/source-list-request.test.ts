import { describe, expect, it } from 'vitest';

import { asksForSourceList } from '../source-list-request';

describe('asksForSourceList', () => {
  it.each([
    'Write a concise report with inline citations, and list every source with its URL at the end.',
    'Summarise the findings and put the sources at the end.',
    'Give me the links below the answer.',
    'Include a references section.',
    'List all the sources with their URLs.',
    'Finish with a bibliography.',
  ])('reads %j as asking for a source list', (text) => {
    expect(asksForSourceList(text)).toBe(true);
  });

  it.each([
    'What did the ECB decide at its last meeting? Cite your sources.',
    'Compare Asana, monday.com and ClickUp in a table with citations.',
    'Plan a three-day trip to Lisbon.',
    'Summarize this: "the report lists every source with its URL at the end"',
    '',
  ])('does not read %j as asking for one', (text) => {
    expect(asksForSourceList(text)).toBe(false);
  });
});
