import { describe, expect, it } from 'vitest';

import {
  creditGrantResource,
  flagOverrideResource,
  grantBankedResetResource,
  upgradeCodeIssueResource,
  usageResetResource,
  spendBankedResetResource,
} from './step-up-resources';

describe('what a proof is bound to', () => {
  it('differs for every field that changes the consequence', () => {
    const all = [
      creditGrantResource('user_1', 1_000_000),
      creditGrantResource('user_1', 2_000_000),
      creditGrantResource('user_2', 1_000_000),
      flagOverrideResource('billing.x', 'user', 'a'),
      flagOverrideResource('billing.x', 'workspace', 'a'),
      flagOverrideResource('billing.x', 'user', 'b'),
      flagOverrideResource('billing.y', 'user', 'a'),
      usageResetResource('user_1'),
      spendBankedResetResource('user_1'),
      grantBankedResetResource('user_1', 'goodwill', 2),
      grantBankedResetResource('user_1', 'goodwill', 3),
      grantBankedResetResource('user_1', 'other', 2),
      upgradeCodeIssueResource({ maxRedemptions: 1 }),
      upgradeCodeIssueResource({ maxRedemptions: 2 }),
      upgradeCodeIssueResource({ code: 'ABC', maxRedemptions: 1 }),
      upgradeCodeIssueResource({ maxRedemptions: 1, expiresAt: '2027-01-01T00:00:00Z' }),
    ];
    expect(new Set(all).size).toBe(all.length);
  });

  it('keeps a banked-reset proof, a reset proof and a use proof for one account apart', () => {
    expect(usageResetResource('u')).not.toBe(spendBankedResetResource('u'));
    expect(usageResetResource('u')).not.toBe('u');
  });

  it('reads a code and an expiry the way the schema does, so the page and the server agree', () => {
    expect(upgradeCodeIssueResource({ code: ' abc ', maxRedemptions: 3 })).toBe(
      upgradeCodeIssueResource({ code: 'ABC', maxRedemptions: 3 }),
    );
    expect(
      upgradeCodeIssueResource({ maxRedemptions: 1, expiresAt: '2027-01-01T01:00:00+01:00' }),
    ).toBe(upgradeCodeIssueResource({ maxRedemptions: 1, expiresAt: '2027-01-01T00:00:00.000Z' }));
  });

  it('does not throw on an expiry that is not a timestamp', () => {
    expect(() => upgradeCodeIssueResource({ maxRedemptions: 1, expiresAt: 'soon' })).not.toThrow();
  });
});
