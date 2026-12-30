import { describe, expect, it } from 'vitest';
import {
  builtInNumberFormat,
  displayCellNumber,
  storedCellNumber,
  parseNumberFormat,
} from './workbook-number-formats';

describe('parseNumberFormat', () => {
  it('reads m as minutes next to hours or seconds and as months elsewhere', () => {
    expect(parseNumberFormat('h:mm')).toEqual({
      kind: 'date',
      date: false,
      time: true,
      seconds: false,
    });
    expect(parseNumberFormat('mm:ss')).toEqual({
      kind: 'date',
      date: false,
      time: true,
      seconds: true,
    });
    expect(parseNumberFormat('mm/dd/yyyy')).toEqual({
      kind: 'date',
      date: true,
      time: false,
      seconds: false,
    });
    expect(parseNumberFormat('mmm-yy')).toMatchObject({ date: true, time: false });
  });

  it('treats letters inside quotes and after a backslash as text', () => {
    expect(parseNumberFormat('"mm dd"0')).toMatchObject({ kind: 'number', prefix: 'mm dd' });
    expect(parseNumberFormat('0\\d\\a\\y')).toMatchObject({ kind: 'number', suffix: 'day' });
    expect(parseNumberFormat('"Due "d mmm')).toMatchObject({ kind: 'date', date: true });
  });

  it('refuses what it cannot show faithfully', () => {
    for (const code of [
      '',
      'General',
      '@',
      '"open',
      '0\\',
      '[h]:mm:ss',
      '[Blue]0',
      '0.00E+00',
      '# ?/?',
      '_(0_)',
      '0*-',
      '0.00;0.0',
      '0;-0;0;0',
      '0;[Red]-0',
      '0;-0;"a"0.0',
      'h:mm;h:mm',
      'h AM/PM' + 'x',
      'AM/PM',
      'ss.00',
      '0.0#',
      '#,##0,',
      '0%%',
      '0 0',
      `${'0'.repeat(300)}`,
      `0.${'0'.repeat(31)}`,
    ]) {
      expect(parseNumberFormat(code)).toBeNull();
    }
  });

  it('scans a long hostile code in linear time', () => {
    const hostile = `${'"a'.repeat(127)}`;
    const started = Date.now();
    for (let round = 0; round < 2_000; round += 1) parseNumberFormat(hostile);
    expect(Date.now() - started).toBeLessThan(2_000);
  });
});

describe('displayCellNumber with currency, grouping and percent formats', () => {
  const show = (code: string, stored: string) =>
    displayCellNumber(stored, parseNumberFormat(code), false);

  it('shows a currency symbol, grouping and fixed decimals', () => {
    expect(show('"$"#,##0.00', '1200')).toBe('$1,200.00');
    expect(show('"$"#,##0.00', '400.5')).toBe('$400.50');
    expect(show('"€"#,##0.00', '-2137.5')).toBe('-€2,137.50');
    expect(show('#,##0', '1234567.4')).toBe('1,234,567');
    expect(show('0.0%', '0.075')).toBe('7.5%');
    expect(show('0%', '0.5')).toBe('50%');
  });

  it('uses the negative section of a positive;negative format', () => {
    expect(show('"$"#,##0.00;-"$"#,##0.00', '1750.5')).toBe('$1,750.50');
    expect(show('"$"#,##0.00;-"$"#,##0.00', '-1750.5')).toBe('-$1,750.50');
    expect(show('"$"#,##0.00;("$"#,##0.00)', '-1750.5')).toBe('($1,750.50)');
    expect(show('"$"#,##0.00;("$"#,##0.00)', '1750.5')).toBe('$1,750.50');
    expect(show('0;-0', '5')).toBe('5');
    expect(show('0;-0', '-5')).toBe('-5');
    expect(show('0.0%;(0.0%)', '-0.075')).toBe('(7.5%)');
  });

  it('uses the zero section of a three section format', () => {
    expect(show('#,##0;(#,##0);"-"', '0')).toBe('-');
    expect(show('#,##0;(#,##0);"-"', '-1500')).toBe('(1,500)');
    expect(show('#,##0;(#,##0);"-"', '1500')).toBe('1,500');
    expect(show('0.00;-0.00;0.00', '0')).toBe('0.00');
  });

  it('shows a zero with the positive section when there is no zero section', () => {
    expect(show('"$"#,##0.00;("$"#,##0.00)', '0')).toBe('$0.00');
  });

  it('ignores a trailing text section', () => {
    expect(show('0;-0;0;@', '-3')).toBe('-3');
  });

  it('keeps the stored text for a value that is not a plain number', () => {
    expect(show('"$"#,##0.00;("$"#,##0.00)', 'abc')).toBe('abc');
  });
});

describe('builtInNumberFormat', () => {
  it('knows the date, time, percent and number formats and nothing locale dependent', () => {
    expect(builtInNumberFormat(14)).toMatchObject({ kind: 'date', date: true, time: false });
    expect(builtInNumberFormat(22)).toMatchObject({ kind: 'date', date: true, time: true });
    expect(builtInNumberFormat(10)).toMatchObject({ kind: 'number', percent: true, decimals: 2 });
    expect(builtInNumberFormat(3)).toMatchObject({ kind: 'number', grouped: true, decimals: 0 });
    for (const id of [0, 5, 11, 12, 27, 37, 41, 46, 47, 49, 164]) {
      expect(builtInNumberFormat(id)).toBeNull();
    }
  });
});

describe('displayCellNumber', () => {
  it('shows the stored value without a format or for a value outside the calendar', () => {
    expect(displayCellNumber('45292', null, false)).toBe('45292');
    expect(displayCellNumber('2958466', builtInNumberFormat(14), false)).toBe('2958466');
    expect(displayCellNumber('2958465', builtInNumberFormat(14), false)).toBe('9999-12-31');
    expect(displayCellNumber('2957003', builtInNumberFormat(14), true)).toBe('9999-12-31');
    expect(displayCellNumber('1e400', builtInNumberFormat(1), false)).toBe('1e400');
  });

  it('rounds like the file shows, at fifteen significant digits', () => {
    const fixed = parseNumberFormat('0.00');
    expect(displayCellNumber('0.30000000000000004', fixed, false)).toBe('0.30');
    expect(displayCellNumber('1E+20', parseNumberFormat('0'), false)).toBe('100000000000000000000');
    expect(displayCellNumber('9.995', fixed, false)).toBe('10.00');
    expect(displayCellNumber('0.004', parseNumberFormat('0'), false)).toBe('0');
  });
});

describe('the number behind a shown value', () => {
  it.each([
    ['m/d/yyyy', '46365'],
    ['yyyy-mm-dd hh:mm', '46365.5'],
    ['h:mm', '0.75'],
    ['$#,##0.00', '1200.5'],
    ['0%', '0.25'],
    ['0.00', '-3.5'],
  ])('is found again for %s', (code, stored) => {
    const format = parseNumberFormat(code);
    expect(format).not.toBeNull();
    for (const date1904 of [false, true]) {
      const shown = displayCellNumber(stored, format, date1904);
      expect(storedCellNumber(shown, format, date1904)).toBeCloseTo(Number(stored), 9);
    }
  });

  it('is null for text the format would not show', () => {
    expect(storedCellNumber('free', parseNumberFormat('$#,##0.00'), false)).toBeNull();
    expect(storedCellNumber('2026-02-30', parseNumberFormat('m/d/yyyy'), false)).toBeNull();
    expect(storedCellNumber('12', null, false)).toBeNull();
  });
});
