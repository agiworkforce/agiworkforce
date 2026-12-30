import { getLocales } from 'expo-localization';
import { plainNumberInput, toAsciiDigits } from '@agiworkforce/types';

const POINTS_AS_THOUSANDS = /^\s*-?\d{1,3}(?:\.\d{3})+$/;

/** A number pad offers the decimal sign of the phone's region, often a comma. Here it is a point. */
export function withDecimalPoint(text: string): string {
  const sign = getLocales()[0]?.decimalSeparator;
  const digits = toAsciiDigits(text);
  if (!sign || sign === '.' || !digits.includes(sign)) return digits;
  const [whole = '', ...rest] = digits.split(sign);
  const plain = POINTS_AS_THOUSANDS.test(whole) ? whole.replaceAll('.', '') : whole;
  return [plain, ...rest].join('.');
}

/** The plain number in what a person typed, without the thousands signs or units beside it. */
export function typedNumber(text: string): string {
  return `${/^\s*-/.test(text) ? '-' : ''}${plainNumberInput(withDecimalPoint(text))}`;
}
