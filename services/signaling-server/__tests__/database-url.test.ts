import { describe, expect, it } from 'vitest';

import { signalingDatabaseUrl } from '../src/database-url.js';

describe('signalingDatabaseUrl', () => {
  it('prefers NEON_DATABASE_URL', () => {
    expect(
      signalingDatabaseUrl({
        NEON_DATABASE_URL: 'postgres://neon',
        DATABASE_URL: 'postgres://other',
      }),
    ).toBe('postgres://neon');
  });

  it('falls back to DATABASE_URL when NEON_DATABASE_URL is blank, not only when it is missing', () => {
    expect(signalingDatabaseUrl({ NEON_DATABASE_URL: '', DATABASE_URL: 'postgres://db' })).toBe(
      'postgres://db',
    );
    expect(signalingDatabaseUrl({ NEON_DATABASE_URL: '  ', DATABASE_URL: 'postgres://db' })).toBe(
      'postgres://db',
    );
  });

  it('is undefined when neither is set', () => {
    expect(signalingDatabaseUrl({ NEON_DATABASE_URL: '', DATABASE_URL: '' })).toBeUndefined();
  });
});
