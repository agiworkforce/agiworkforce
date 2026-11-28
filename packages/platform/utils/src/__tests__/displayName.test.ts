import { describe, expect, it } from 'vitest';
import { emailDisplayName, resolveAccountDisplayName } from '../displayName';

describe('emailDisplayName', () => {
  it.each([
    ['jane@example.com', 'jane'],
    ['jane+ai@example.com', 'jane'],
    ['  jane.doe+news+more@example.com ', 'jane.doe'],
    ['+only@example.com', undefined],
    ['', undefined],
    [null, undefined],
    [undefined, undefined],
  ])('reads %j as %j', (email, expected) => {
    expect(emailDisplayName(email)).toBe(expected);
  });
});

describe('resolveAccountDisplayName', () => {
  it('prefers the profile name over the address', () => {
    expect(resolveAccountDisplayName('ada lovelace', 'ada+x@example.com')).toBe('Ada Lovelace');
  });

  it('falls back to the address without its plus subaddress', () => {
    expect(resolveAccountDisplayName(null, 'agi-qa+clerk_test@example.com')).toBe('Agi-Qa');
  });

  it('falls back to the given label when there is no usable address', () => {
    expect(resolveAccountDisplayName(null, '+tag@example.com')).toBe('User');
  });
});
