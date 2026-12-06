import { describe, expect, it } from 'vitest';

import {
  completeSummary,
  EXCERPT_GAP,
  excerptEvenly,
  SHORTENED_SUMMARY_MARK,
  stoppedAtOutputCap,
} from './compaction-summary-text';

describe('completeSummary', () => {
  it('keeps a finished summary that fits whole', () => {
    expect(completeSummary('  They chose Lisbon.  ', 'stop', 100)).toEqual({
      summary: 'They chose Lisbon.',
      shortened: false,
    });
  });

  it('cuts a summary stopped at the output cap back to its last complete sentence', () => {
    const result = completeSummary('They chose Lisbon. The code is KEST', 'length', 200);
    expect(result).toEqual({
      summary: `They chose Lisbon. ${SHORTENED_SUMMARY_MARK}`,
      shortened: true,
    });
  });

  it('treats an Anthropic max_tokens stop like length', () => {
    expect(stoppedAtOutputCap('max_tokens')).toBe(true);
    expect(stoppedAtOutputCap('stop')).toBe(false);
    expect(stoppedAtOutputCap(undefined)).toBe(false);
  });

  it('keeps an over-long finished summary within the bound, mark included', () => {
    const text = `${'One sentence here. '.repeat(20)}Tail`;
    const result = completeSummary(text, 'stop', 120);
    expect(result.shortened).toBe(true);
    expect(result.summary.length).toBeLessThanOrEqual(120);
    expect(result.summary.endsWith(`here. ${SHORTENED_SUMMARY_MARK}`)).toBe(true);
  });

  it('does not take a decimal point at the edge for the end of a sentence', () => {
    const room = 60 - SHORTENED_SUMMARY_MARK.length - 1;
    // The cut lands right after "3.", which is a decimal point, not a full stop.
    const text = `Budget set. ${'x'.repeat(room - 'Budget set. '.length - 2)}3.5 more`;
    const result = completeSummary(text, 'length', 60);
    expect(result.summary).toBe(`Budget set. ${SHORTENED_SUMMARY_MARK}`);
  });

  it('falls back to the last whole word when no sentence ended', () => {
    const result = completeSummary('alpha bravo charlie delta echo', 'length', 45);
    expect(result.summary).toBe(`alpha bravo ${SHORTENED_SUMMARY_MARK}`);
  });

  it('returns an empty summary for empty text, so the caller fails it', () => {
    expect(completeSummary('   ', 'length', 100).summary).toBe('');
  });
});

describe('excerptEvenly', () => {
  it('joins entries untouched when they fit', () => {
    expect(excerptEvenly(['a', 'b'], 10)).toBe('a\n\nb');
  });

  it('keeps the start and end of every long entry within the bound', () => {
    const entries = ['first', 'second', 'third'].map(
      (label) => `${label}-start ${'m'.repeat(5_000)} ${label}-end`,
    );
    const out = excerptEvenly(entries, 3_000);
    expect(out.length).toBeLessThanOrEqual(3_000);
    for (const label of ['first', 'second', 'third']) {
      expect(out).toContain(`${label}-start`);
      expect(out).toContain(`${label}-end`);
    }
    expect(out).toContain(EXCERPT_GAP);
  });

  it('gives a short entry its whole text and its unused share to the long ones', () => {
    const out = excerptEvenly(['short', 'L'.repeat(10_000)], 1_000);
    expect(out.startsWith('short\n\n')).toBe(true);
    expect(out.length).toBe(1_000);
  });
});
