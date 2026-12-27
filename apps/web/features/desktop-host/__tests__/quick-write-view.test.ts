import { describe, expect, it } from 'vitest';
import { QUICK_WRITE_REASONS, type QuickWriteReason } from '@agiworkforce/local-runtime-contract';
import {
  canStillInsert,
  goesStraightIn,
  hasWords,
  heldBackNote,
  outcomeMessage,
  phaseOf,
  spellSavedWords,
  type QuickWriteView,
} from '../lib/quick-write-view';

describe('what another press may do', () => {
  const draft = {} as Extract<QuickWriteView, { at: 'draft' }>['draft'];
  it.each<[string, QuickWriteView, string]>([
    ['transcribing', { at: 'working', doing: 'transcribing' }, 'working'],
    ['writing', { at: 'working', doing: 'writing' }, 'working'],
    ['cleaning', { at: 'working', doing: 'cleaning' }, 'tidying'],
    ['a typed request', { at: 'field', appName: 'Notes', hasSelection: false }, 'working'],
    ['a draft', { at: 'draft', draft }, 'draft'],
    ['a note', { at: 'said', message: '' }, 'resting'],
    ['a failure', { at: 'failed', message: '', retry: false }, 'resting'],
    [
      'a failure that still holds the recording',
      { at: 'failed', message: '', retry: true },
      'working',
    ],
    ['nothing', { at: 'idle' }, 'resting'],
  ])('during %s', (_name, view, phase) => {
    expect(phaseOf(view)).toBe(phase);
  });
});

describe('counting words', () => {
  it.each([
    ['English', 'one two three', 'one two three four'],
    ['Japanese', '今日は雨', '今日は雨が降ります'],
    ['Thai', 'ขอบคุณครับ', 'เราเลื่อนการประชุมไปวันพฤหัสบดี'],
  ])('needs no spaces, in %s', (_language, three, four) => {
    expect(hasWords(three, 4)).toBe(false);
    expect(hasWords(four, 4)).toBe(true);
  });

  it('does not count signs', () => {
    expect(hasWords('... , ! ? - 1', 2)).toBe(false);
  });
});

it('shows a text first when it is long or has many lines', () => {
  expect(goesStraightIn('x'.repeat(600))).toBe(true);
  expect(goesStraightIn('x'.repeat(601))).toBe(false);
  expect(goesStraightIn('a\n'.repeat(5) + 'a')).toBe(true);
  expect(goesStraightIn('a\n'.repeat(6) + 'a')).toBe(false);
});

describe('where the text ended up', () => {
  it('is not mentioned when it went in, and is when it was copied', () => {
    expect(outcomeMessage({ where: 'typed' }, 'Notes')).toBeNull();
    expect(outcomeMessage({ where: 'copied' }, 'Notes')).toBe('Copied.');
    for (const reason of QUICK_WRITE_REASONS) {
      expect(outcomeMessage({ where: 'copied', reason }, 'Notes')).toMatch(/^Copied\./u);
    }
  });

  it.each<[QuickWriteReason | undefined, boolean, RegExp]>([
    ['code-lines', false, /copy them instead/u],
    ['unknown-lines', false, /Copy them instead/u],
    ['selection-cut', false, /Copy it instead/u],
    ['selection-changed', true, /Insert puts this at the cursor/u],
    ['failed', true, /could not be put in/u],
    [undefined, true, /could not be put in/u],
  ])('for %s, offers Insert: %s', (reason, insert, note) => {
    expect(canStillInsert(reason)).toBe(insert);
    expect(heldBackNote(reason)).toMatch(note);
  });
});

describe('saved words', () => {
  it.each([
    [
      'in any case and spacing',
      'ask agi  workforce now',
      ['AGI Workforce'],
      'ask AGI Workforce now',
    ],
    ['with signs in them', 'use c++ and node.js', ['C++', 'Node.js'], 'use C++ and Node.js'],
    ['only as whole words', 'exampled example', ['Example'], 'exampled Example'],
    ['next to letters with marks', 'éexample example', ['Example'], 'éexample Example'],
    ['with a dollar sign kept', 'pay a$ap', ['A$AP'], 'pay A$AP'],
    ['of up to three letters not at all', 'it told us', ['IT', 'US'], 'it told us'],
    ['of three letters with a digit', 'use s3', ['S3'], 'use S3'],
  ])('are spelled as saved, %s', (_name, heard, words, spelled) => {
    expect(spellSavedWords(heard, words)).toBe(spelled);
  });
});
