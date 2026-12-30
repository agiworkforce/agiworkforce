import { toAsciiDigits } from '@agiworkforce/types';

export const ageDigits = (typed: string): string => toAsciiDigits(typed).replace(/\D/g, '');
