import { normalizeEmailCode } from '../emailCode';

describe('normalizeEmailCode', () => {
  it('keeps the six digits of a pasted sentence', () => {
    expect(normalizeEmailCode('Your code is 123 456')).toBe('123456');
  });

  it.each([
    ['Arabic', '١٢٣٤٥٦'],
    ['Persian', '۱۲۳۴۵۶'],
    ['full-width', '１２３４５６'],
  ])('reads a code typed in %s digits', (_script, typed) => {
    expect(normalizeEmailCode(typed)).toBe('123456');
  });
});
