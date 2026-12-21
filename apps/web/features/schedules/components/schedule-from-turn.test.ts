import { afterEach, describe, expect, it } from 'vitest';

import {
  SCHEDULE_DRAFT_QUERY_PARAM,
  promptBeforeReply,
  scheduleFromPromptHref,
  takeScheduleDraftPrompt,
} from './schedule-from-turn';

describe('turning a finished chat turn into a schedule', () => {
  const messages = [
    { id: 'u1', role: 'user', content: 'First question' },
    { id: 'a1', role: 'assistant', content: 'First answer' },
    { id: 'u2', role: 'user', content: '  Draft the Monday status email  ' },
    { id: 't1', role: 'tool', content: '{}' },
    { id: 'a2', role: 'assistant', content: 'Here is the draft.' },
  ];

  it('takes the request that produced the reply, skipping tool rows', () => {
    expect(promptBeforeReply(messages, 'a2')).toBe('Draft the Monday status email');
    expect(promptBeforeReply(messages, 'a1')).toBe('First question');
    expect(promptBeforeReply(messages, 'missing')).toBeNull();
  });

  afterEach(() => window.sessionStorage.clear());

  // WEB-SCHEDULE-PROMPT-IN-URL-01: the prompt is handed over in session
  // storage; the address carries only an opaque key.
  it('hands the request to the schedules page without putting it in the address', () => {
    const prompt = 'Draft & send the payroll summary to finance';
    const href = scheduleFromPromptHref(prompt);
    const target = new URL(href, 'https://agi.invalid');

    expect(target.pathname).toBe('/chat/schedules');
    expect(href).not.toContain('payroll');
    expect(href).not.toContain(encodeURIComponent(prompt));
    expect([...target.searchParams.keys()]).toEqual([SCHEDULE_DRAFT_QUERY_PARAM]);

    const key = target.searchParams.get(SCHEDULE_DRAFT_QUERY_PARAM);
    expect(takeScheduleDraftPrompt(key)).toBe(prompt);
    expect(takeScheduleDraftPrompt(key)).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
  });

  it('reads nothing when the address carries no key', () => {
    expect(takeScheduleDraftPrompt(null)).toBeNull();
    expect(takeScheduleDraftPrompt('')).toBeNull();
  });

  it('reads nothing for a well-formed UUID that was never stored', () => {
    expect(takeScheduleDraftPrompt('00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it.each(['../other-key', 'short', 'a'.repeat(65), 'has space in it'])(
    'reads nothing for the malformed key %s and leaves storage untouched',
    (key) => {
      window.sessionStorage.setItem(`agi:schedule-draft:${key}`, 'kept');

      expect(takeScheduleDraftPrompt(key)).toBeNull();
      expect(window.sessionStorage.getItem(`agi:schedule-draft:${key}`)).toBe('kept');
    },
  );
});
