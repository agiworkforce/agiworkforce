const mockRegion: { decimalSeparator: string | null } = { decimalSeparator: '.' };

jest.mock('expo-localization', () => ({ getLocales: () => [mockRegion] }));

import { typedNumber, withDecimalPoint } from '../src/shared/utils/typedNumber';

describe('typedNumber', () => {
  it('drops thousands signs and units where a point is the decimal sign', () => {
    mockRegion.decimalSeparator = '.';
    expect(typedNumber('1,500')).toBe('1500');
    expect(typedNumber('12.5')).toBe('12.5');
    expect(typedNumber('30 %')).toBe('30');
    expect(typedNumber('-4')).toBe('-4');
    expect(typedNumber('')).toBe('');
  });

  it('reads the comma of a region that writes decimals with one', () => {
    mockRegion.decimalSeparator = ',';
    expect(typedNumber('12,5')).toBe('12.5');
    expect(typedNumber('12.5')).toBe('12.5');
    expect(typedNumber('12.5,')).toBe('12.5');
    expect(typedNumber('1.000,50')).toBe('1000.50');
    expect(typedNumber('-1.234.567,8')).toBe('-1234567.8');
  });

  it('reads digits typed in another script', () => {
    mockRegion.decimalSeparator = '٫';
    expect(typedNumber('١٢٫٥')).toBe('12.5');
  });

  it('leaves what is not a number for the form to refuse', () => {
    mockRegion.decimalSeparator = ',';
    expect(withDecimalPoint('1,5 kg')).toBe('1.5 kg');
    mockRegion.decimalSeparator = null;
    expect(withDecimalPoint('1,5')).toBe('1,5');
  });
});
