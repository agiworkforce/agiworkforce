import { describe, expect, it } from 'vitest';
import {
  FEEDBACK_LONGEST_WAIT_MS,
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  feedbackAnswer,
  feedbackWaitUntil,
  isFeedbackWaitOver,
  keptReportSince,
} from '../feedback-report';

const NOW = Date.parse('2026-12-26T12:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;
const at = (ms: number) => new Date(ms).toISOString();

describe('what an answer means for a report', () => {
  it('takes only our own yes for one', () => {
    expect(feedbackAnswer(200, { success: true })).toBe('stored');
    for (const body of [null, '<html>', {}, { success: 'true' }, { success: false }]) {
      expect(feedbackAnswer(200, body)).toBe('unconfirmed');
    }
    expect(feedbackAnswer(204, null)).toBe('unconfirmed');
  });

  it.each([400, 413, 415, 422])('ends the attempts at %i', (status) => {
    expect(feedbackAnswer(status, { success: true })).toBe('refused');
  });

  it('asks for one more attempt without the picture when the report was too large with it', () => {
    expect(feedbackAnswer(413, null, true)).toBe('picture-refused');
    expect(feedbackAnswer(400, null, true)).toBe('refused');
  });

  it.each([302, 401, 403, 404, 409, 425, 429])('waits after %i, which stored nothing', (status) => {
    expect(feedbackAnswer(status, null)).toBe('waits');
  });

  it.each([408, 500, 502, 503, 504])('waits after %i, which may have stored it', (status) => {
    expect(feedbackAnswer(status, null)).toBe('unconfirmed');
  });
});

describe('a clock that was wrong', () => {
  it('counts a report from a clock that was ahead from now on', () => {
    expect(keptReportSince(at(NOW + 30 * DAY_MS), NOW)).toBe(at(NOW));
    expect(keptReportSince(at(NOW - DAY_MS), NOW)).toBe(at(NOW - DAY_MS));
  });

  it('ends a report once its days are over', () => {
    const limit = FEEDBACK_REPORT_MAX_AGE_DAYS * DAY_MS;
    expect(keptReportSince(at(NOW - limit + 1), NOW)).not.toBeNull();
    expect(keptReportSince(at(NOW - limit), NOW)).toBeNull();
  });

  it('never waits longer than the longest wait, nor for a time no wait can end at', () => {
    expect(feedbackWaitUntil(DAY_MS, NOW)).toBe(NOW + FEEDBACK_LONGEST_WAIT_MS);
    expect(isFeedbackWaitOver(feedbackWaitUntil(60_000, NOW), NOW)).toBe(false);
    expect(isFeedbackWaitOver(NOW, NOW)).toBe(true);
    expect(isFeedbackWaitOver(NOW + 3 * DAY_MS, NOW)).toBe(true);
  });
});
