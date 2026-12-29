import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  describePageTextWindow,
  MAX_PAGE_FIND_MATCHES,
  PAGE_WINDOW_CHARACTERS,
  parsePageTextWindowRequest,
  windowPageText,
} from '../src/features/content/pageTextWindow';
import { capturePageObservation, fillObservedForm } from '../src/features/content/pageObservation';
import {
  boundPageText,
  collapsePageText,
  MAX_PAGE_TEXT_CHARACTERS,
} from '../src/features/content/in-page-panel/pageActions';

const ledger = Array.from(
  { length: 3000 },
  (_, index) => `Section ${index + 1}: entry ${index + 1} records ${(index * 37) % 1000} barrels.`,
).join('\n');

describe('page text windows', () => {
  it('reads a long page in parts with no gap and no repeat', () => {
    const full = collapsePageText(ledger);
    const parts: string[] = [];
    let start: number | undefined = 0;
    let reads = 0;
    while (start !== undefined) {
      const part = windowPageText(full, { start });
      expect(part.totalLength).toBe(full.length);
      expect(part.text.length).toBeLessThanOrEqual(PAGE_WINDOW_CHARACTERS);
      parts.push(part.text);
      start = part.nextStart;
      reads += 1;
    }
    expect(parts.join('')).toBe(full);
    expect(reads).toBe(Math.ceil(full.length / PAGE_WINDOW_CHARACTERS));
  });

  it('keeps a part whole through the panel bound, excerpt notice included', () => {
    const full = collapsePageText(ledger);
    const part = windowPageText(full, { start: 0 });
    const bounded = boundPageText(part.text, part.nextStart !== undefined);
    expect(bounded.text.length).toBeLessThanOrEqual(MAX_PAGE_TEXT_CHARACTERS);
    expect(bounded.text.startsWith(part.text.trim())).toBe(true);
  });

  it('answers an offset past the end with no text and the true length', () => {
    const part = windowPageText('short page', { start: 500 });
    expect(part).toEqual({ text: '', totalLength: 10 });
    expect(describePageTextWindow({ start: 500 }, part)).toContain(
      'nothing starts at character 500',
    );
  });

  it.each<[string, (row: number) => string]>([
    ['separators', (row) => `{"id":${row},"name":"plain-${row}","note":"some-text"},`],
    [
      'none, in runs of a million characters',
      (row) => (row % 25_000 ? 'name' : ' name').repeat(10),
    ],
    ['a match in every run', () => `name${'aB3dE5gH7j'.repeat(150)} `],
  ])('searches two million characters without spaces in good time: %s', (_what, row) => {
    const text = [];
    for (let at = 0, length = 0; length < 2_000_000; at += 1)
      length += text[text.push(row(at)) - 1]!.length;
    const began = performance.now();
    const part = windowPageText(text.join(''), { find: 'name' }, 2_100);
    expect(performance.now() - began).toBeLessThan(2_000);
    expect(part.matchCount).toBeGreaterThan(1_000);
  });

  it('finds a phrase as plain text in any case, with offsets and context', () => {
    const full = collapsePageText(ledger);
    const part = windowPageText(full, { find: 'section 2500:' });
    expect(part.matchCount).toBe(1);
    expect(part.text).toContain(`[Match at character ${full.indexOf('Section 2500:')}]`);
    expect(part.text).toContain('Section 2500: entry 2500 records');
    expect(part.nextStart).toBeUndefined();
  });

  it('never treats the phrase as a pattern', () => {
    const part = windowPageText('price (USD) is 5.00 and a+b', { find: '(usd)' });
    expect(part.matchCount).toBe(1);
    expect(windowPageText('aaaa', { find: '.*' }).matchCount).toBe(0);
  });

  it('shows at most the match cap and still counts every match', () => {
    const part = windowPageText(collapsePageText(ledger), { find: 'barrels' });
    expect(part.matchCount).toBe(3000);
    expect(part.text.match(/\[Match at character/g)?.length).toBeLessThanOrEqual(
      MAX_PAGE_FIND_MATCHES,
    );
    expect(part.text.length).toBeLessThanOrEqual(PAGE_WINDOW_CHARACTERS);
  });

  it('says plainly when nothing matched', () => {
    const part = windowPageText('a page about kettles', { find: 'zephyrine' });
    expect(part).toEqual({ text: '', totalLength: 20, matchCount: 0 });
    expect(describePageTextWindow({ find: 'zephyrine' }, part)).toBe(
      'No place on this page (20 characters) contains "zephyrine".',
    );
  });

  it('describes where to read on and where the page ends', () => {
    expect(describePageTextWindow({ start: 0 }, { totalLength: 90_000, nextStart: 29_000 })).toBe(
      'Characters 0 to 29000 of 90000. Read on with start 29000, or search with find.',
    );
    expect(describePageTextWindow({ start: 87_000 }, { totalLength: 90_000 })).toBe(
      'Characters 87000 to 90000 of 90000, the end of the page.',
    );
  });
});

describe('page read requests', () => {
  it('reads no window when neither field is given', () => {
    expect(parsePageTextWindowRequest({})).toBeNull();
  });

  it('accepts a whole offset or a trimmed phrase', () => {
    expect(parsePageTextWindowRequest({ start: 29_000 })).toEqual({ start: 29_000 });
    expect(parsePageTextWindowRequest({ find: '  Section 2500 ' })).toEqual({
      find: 'Section 2500',
    });
  });

  it.each([
    [{ start: -1 }],
    [{ start: 1.5 }],
    [{ start: '0' }],
    [{ start: Number.MAX_SAFE_INTEGER }],
    [{ find: '' }],
    [{ find: '   ' }],
    [{ find: 'x'.repeat(201) }],
    [{ find: 42 }],
    [{ start: 0, find: 'both' }],
  ])('refuses %j instead of reading the page start', (request) => {
    expect(() => parsePageTextWindowRequest(request)).toThrow();
  });
});

describe('page observation by part', () => {
  beforeEach(() => {
    vi.stubGlobal('CSS', { escape: (value: string) => value });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 10,
      height: 10,
    } as DOMRect);
    Object.defineProperty(HTMLElement.prototype, 'innerText', {
      configurable: true,
      get(this: HTMLElement) {
        return this.textContent ?? '';
      },
    });
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(HTMLElement.prototype, 'innerText');
  });

  function longPageWithForm(): void {
    const article = document.createElement('article');
    article.textContent = ledger;
    const label = document.createElement('label');
    label.textContent = 'City';
    const input = document.createElement('input');
    input.value = 'Boston';
    label.append(input);
    document.body.append(label, article);
  }

  it('tells a capped first read how long the page is and where to read on', () => {
    longPageWithForm();
    const first = capturePageObservation(location.href);
    expect(first.success).toBe(true);
    expect(first.truncated).toBe(true);
    expect(first.formSnapshotId).toEqual(expect.any(String));
    expect(first.totalLength).toBe(collapsePageText(ledger).length);
    const bounded = boundPageText(first.text!, first.truncated);
    const resumeAt = first.nextStart!;
    // The part the next read starts with is already inside what the panel kept: overlap, never a gap.
    const nextHead = collapsePageText(ledger).slice(resumeAt, resumeAt + 80);
    expect(bounded.text).toContain(nextHead);
  });

  it('serves a later part and a phrase without form state or a new form snapshot', async () => {
    longPageWithForm();
    const first = capturePageObservation(location.href);
    const later = capturePageObservation(location.href, { start: first.nextStart! });
    expect(later.success).toBe(true);
    expect(later.formSnapshotId).toBeUndefined();
    expect(later.text).not.toContain('Current form state');
    const found = capturePageObservation(location.href, { find: 'Section 2500:' });
    expect(found.matchCount).toBe(1);
    expect(found.text).toContain('Section 2500: entry 2500');
    expect(found.formSnapshotId).toBeUndefined();
    // The first read's snapshot is still the one a form fill rests on.
    const selector = /"selector":"([^"]+)"/.exec(first.text!)?.[1];
    expect(selector).toEqual(expect.any(String));
    const described = await fillObservedForm(
      { fields: { [selector!]: 'Denver' } },
      location.href,
      first.formSnapshotId!,
      { describeOnly: true },
    );
    expect(described.success).toBe(true);
  });

  it('refuses a part of a page that moved', () => {
    longPageWithForm();
    expect(capturePageObservation('https://elsewhere.example/', { start: 0 })).toEqual({
      success: false,
      error: 'The page changed while it was being read.',
    });
  });
});
