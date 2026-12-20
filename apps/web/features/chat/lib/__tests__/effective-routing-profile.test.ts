import { describe, expect, it } from 'vitest';
import { effectiveRoutingProfile, routingPlanOf } from '../effective-routing-profile';

const billing = (overrides: Record<string, unknown>) => ({
  initialized: true,
  isLoading: false,
  error: null,
  subscription: null,
  unauthenticated: false,
  ...overrides,
});

describe('the routing choice a turn honours', () => {
  it('is Auto until a paid plan is known, for the label and the send alike', () => {
    expect(effectiveRoutingProfile('speed', { known: false, free: false })).toBe('auto');
    expect(effectiveRoutingProfile('speed', { known: true, free: true })).toBe('auto');
    expect(effectiveRoutingProfile('quality', { known: true, free: false })).toBe('quality');
  });

  it('reads the plan from the billing state the composer reads', () => {
    expect(routingPlanOf(billing({ initialized: false, isLoading: true }))).toEqual({
      known: false,
      free: true,
    });
    expect(routingPlanOf(billing({ subscription: { tier: 'premium' } }))).toEqual({
      known: true,
      free: false,
    });
    expect(routingPlanOf(billing({ subscription: { tier: 'free' } }))).toEqual({
      known: true,
      free: true,
    });
    expect(routingPlanOf(billing({ unauthenticated: true }))).toEqual({ known: true, free: true });
  });
});
