import { describe, expect, it } from 'vitest';
import {
  WITHDRAWAL_CONSENT_STATEMENT,
  WITHDRAWAL_CONSENT_STATEMENTS,
  WITHDRAWAL_CONSENT_VERSION,
  withdrawalConsentMessage,
  withdrawalConsentMetadata,
} from './withdrawal-consent';

describe('the withdrawal consent wording', () => {
  it('keeps the wording an earlier consent refers to, unchanged', () => {
    expect(WITHDRAWAL_CONSENT_STATEMENTS['2026-09-27']).toBe(
      'I ask for immediate access. I understand that if I withdraw within 14 days, my refund is reduced in proportion to the credits I have used.',
    );
  });

  it('shows and records the newest version', () => {
    const versions = Object.keys(WITHDRAWAL_CONSENT_STATEMENTS).sort();
    expect(WITHDRAWAL_CONSENT_VERSION).toBe(versions.at(-1));
    expect(WITHDRAWAL_CONSENT_STATEMENT).toBe(
      WITHDRAWAL_CONSENT_STATEMENTS[WITHDRAWAL_CONSENT_VERSION],
    );
    expect(withdrawalConsentMessage()).toContain(WITHDRAWAL_CONSENT_STATEMENT);
    expect(withdrawalConsentMetadata()).toEqual({
      withdrawal_consent_version: WITHDRAWAL_CONSENT_VERSION,
    });
  });

  it('does not call plan usage credits, and names purchased credits as bought', () => {
    expect(WITHDRAWAL_CONSENT_STATEMENT).toContain('my plan’s usage for the period');
    expect(WITHDRAWAL_CONSENT_STATEMENT).toContain('the credits I bought');
    expect(WITHDRAWAL_CONSENT_STATEMENT).not.toMatch(/the credits I have used/u);
  });
});
