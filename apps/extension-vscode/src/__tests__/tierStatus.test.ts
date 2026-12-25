import { describe, it, expect } from 'vitest';
import { AgiWorkforcePaywallError } from '../utils/api';

describe('AgiWorkforcePaywallError in tier context', () => {
  it('requiredTier matches the tier that should be displayed in the notification', () => {
    const err = new AgiWorkforcePaywallError('chat', 'premium', 'Cap exceeded');
    expect(err.requiredTier).toBe('premium');
  });

  it('feature matches the locked capability', () => {
    const err = new AgiWorkforcePaywallError('image', 'premium', 'Images require Premium');
    expect(err.feature).toBe('image');
  });
});
