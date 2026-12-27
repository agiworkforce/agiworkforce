import { toAsciiDigits } from '@agiworkforce/types';

/** Clerk's email codes are six digits. */
export const EMAIL_CODE_LENGTH = 6;

/**
 * Keeps only the digits of what was typed, pasted or autofilled, so "Your code
 * is 123 456" still fits the field.
 */
export function normalizeEmailCode(value: string): string {
  return toAsciiDigits(value).replace(/\D/g, '').slice(0, EMAIL_CODE_LENGTH);
}

export function isCompleteEmailCode(code: string): boolean {
  return code.length === EMAIL_CODE_LENGTH;
}
