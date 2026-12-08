import { describe, expect, it } from 'vitest';

import {
  CONTEXT_WINDOW_NOTICE_HEADER,
  addContextWindowNoticeHeader,
  readContextWindowNoticeHeader,
  type ContextWindowNotice,
} from '../context-window-notice';

const NOTICE: ContextWindowNotice = {
  stage: 'almost_full',
  continue_with_summary: true,
  show_upgrade_cta: false,
};

describe('the almost-full notice header', () => {
  it('round-trips the notice an admitted turn carries', () => {
    const headers: Record<string, string> = {};
    addContextWindowNoticeHeader(headers, { contextWindowNotice: NOTICE });

    expect(Object.keys(headers)).toEqual([CONTEXT_WINDOW_NOTICE_HEADER]);
    expect(readContextWindowNoticeHeader(headers[CONTEXT_WINDOW_NOTICE_HEADER])).toEqual(NOTICE);
  });

  it('adds nothing for a turn that is not close to its cap', () => {
    const headers: Record<string, string> = {};
    addContextWindowNoticeHeader(headers, {});
    addContextWindowNoticeHeader(headers, { contextWindowNotice: undefined });

    expect(headers).toEqual({});
  });

  it('reads nothing from an absent or malformed header', () => {
    for (const value of [
      null,
      undefined,
      '',
      'almost_full',
      '{',
      JSON.stringify({ stage: 'full', continue_with_summary: true, show_upgrade_cta: true }),
      JSON.stringify({
        stage: 'almost_full',
        continue_with_summary: 'yes',
        show_upgrade_cta: true,
      }),
      JSON.stringify({ stage: 'almost_full' }),
    ]) {
      expect(readContextWindowNoticeHeader(value), String(value)).toBeNull();
    }
  });
});
