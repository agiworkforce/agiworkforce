import { describe, expect, it } from 'vitest';
import { classifyAuthError, isRetryableAuthError } from '../authErrorTaxonomy';

describe('what the identity SDK throws when a request got no answer', () => {
  it.each(['network_error', 'clerk_offline'])('reads %s as an unreachable server', (code) => {
    const lost = Object.assign(new Error('Failed to fetch'), { code });

    expect(classifyAuthError(lost)).toEqual({ kind: 'network_unreachable' });
    expect(classifyAuthError({ errors: [{ code }] })).toEqual({ kind: 'network_unreachable' });
    expect(isRetryableAuthError(classifyAuthError(lost).kind)).toBe(true);
  });
});
