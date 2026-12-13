// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import {
  SCHEDULE_DRAFT_QUERY_PARAM,
  promptBeforeReply,
  readScheduleDraft,
  scheduleFromPromptHref,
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

  it('hands the request to the schedules page without putting it in the URL', () => {
    const href = scheduleFromPromptHref('Draft & send the payroll numbers');
    const target = new URL(href, 'https://agi.invalid');

    expect(target.pathname).toBe('/chat/schedules');
    expect(href).not.toContain('payroll');
    expect(readScheduleDraft(target.searchParams.get(SCHEDULE_DRAFT_QUERY_PARAM))).toBe(
      'Draft & send the payroll numbers',
    );
  });

  it('reads nothing for a draft id that was never stored or is malformed', () => {
    expect(readScheduleDraft('00000000-0000-4000-8000-000000000000')).toBeNull();
    expect(readScheduleDraft('../other-key')).toBeNull();
  });
});
