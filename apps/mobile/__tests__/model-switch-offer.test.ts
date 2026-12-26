import { offersModelSwitch } from '../services/apiErrors';
import {
  getMessageStreamErrorCode,
  isUsageLimitStreamFailure,
} from '../src/features/chat/utils/messageStreamError';

describe('offersModelSwitch', () => {
  it('does not offer another model when the whole usage budget is spent', () => {
    for (const code of [
      'monthly_limit_exceeded',
      'insufficient_credits',
      'insufficient_quota',
      'billing_period_not_renewed',
      'organization_spend_cap_reached',
      'organization_seat_allowance_reached',
    ]) {
      expect(offersModelSwitch(code)).toBe(false);
    }
  });

  it('offers a switch for route and model failures', () => {
    for (const code of [
      'provider_billing_exhausted',
      'provider_overloaded',
      'provider_rate_limited',
      'provider_unreachable',
      'model_not_found',
      'empty_response',
      'context_length_exceeded',
    ]) {
      expect(offersModelSwitch(code)).toBe(true);
    }
  });

  it('offers no other model when the server refused a replayed request', () => {
    expect(offersModelSwitch('idempotency_replay')).toBe(false);
    expect(offersModelSwitch('idempotency_in_progress')).toBe(false);
  });

  it('never offers another model for a safety stop, which no route may be shopped around', () => {
    expect(offersModelSwitch('content_blocked')).toBe(false);
    expect(offersModelSwitch('content_filter')).toBe(false);
  });

  it('offers no other model for a plain spent allowance, and one where a lighter model is the way on', () => {
    expect(offersModelSwitch('free_trial_token_budget_reached')).toBe(false);
    expect(offersModelSwitch('rolling_five_hour_limit_reached')).toBe(false);
    expect(offersModelSwitch('rolling_weekly_limit_reached')).toBe(false);
    expect(offersModelSwitch('flagship_weekly_limit_reached')).toBe(true);
    expect(offersModelSwitch('free_trial_model_only')).toBe(true);
  });

  it('keeps Retry alone when another model would not help', () => {
    for (const code of [
      'auth_required',
      'request_cancelled',
      'max_output_tokens_exceeded',
      'tool_call_invalid',
      'free_capacity_unavailable',
      'free_allowance_exhausted',
      '',
      null,
      undefined,
    ]) {
      expect(offersModelSwitch(code)).toBe(false);
    }
  });
});

describe('getMessageStreamErrorCode', () => {
  it('reads the code from an object stream error and nothing from a bare string', () => {
    expect(
      getMessageStreamErrorCode({
        metadata: { streamError: { message: 'unavailable', code: 'provider_overloaded' } },
      }),
    ).toBe('provider_overloaded');
    expect(getMessageStreamErrorCode({ metadata: { streamError: 'unavailable' } })).toBeUndefined();
    expect(getMessageStreamErrorCode({ metadata: {} })).toBeUndefined();
    expect(getMessageStreamErrorCode(null)).toBeUndefined();
  });
});

describe('isUsageLimitStreamFailure', () => {
  const failing = (code: string) => ({ metadata: { streamError: { message: 'x', code } } });

  it('is true for a spent allowance with a reset and no lighter model to switch to', () => {
    expect(isUsageLimitStreamFailure(failing('free_trial_token_budget_reached'))).toBe(true);
    expect(isUsageLimitStreamFailure(failing('rolling_five_hour_limit_reached'))).toBe(true);
  });

  it('is false where a lighter model helps, for other failures and for no failure', () => {
    expect(isUsageLimitStreamFailure(failing('flagship_weekly_limit_reached'))).toBe(false);
    expect(isUsageLimitStreamFailure(failing('provider_overloaded'))).toBe(false);
    expect(isUsageLimitStreamFailure({ metadata: { streamError: 'plain' } })).toBe(false);
    expect(isUsageLimitStreamFailure(null)).toBe(false);
  });
});
