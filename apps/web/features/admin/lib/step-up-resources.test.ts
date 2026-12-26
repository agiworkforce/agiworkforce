import { describe, expect, it } from 'vitest';

import {
  creditGrantResource,
  flagOverrideResource,
  grantBankedResetResource,
  improvementAgentResource,
  improvementApprovalResource,
  improvementAreaResource,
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

  it('binds an approval to the decision and the commit that was shown', () => {
    const all = [
      improvementApprovalResource('a1', 'approved', 'a'.repeat(40)),
      improvementApprovalResource('a1', 'approved', 'b'.repeat(40)),
      improvementApprovalResource('a1', 'approved', null),
      improvementApprovalResource('a1', 'rejected', 'a'.repeat(40)),
      improvementApprovalResource('a2', 'approved', 'a'.repeat(40)),
      improvementAreaResource('composer'),
      improvementAreaResource('router'),
    ];
    expect(new Set(all).size).toBe(all.length);
  });

  it('binds an AI employee’s change to every value, in a string a proof can hold', async () => {
    const base = { expectedVersion: 3, instructions: 'x'.repeat(4_000) };
    const all = await Promise.all([
      improvementAgentResource('software_engineer', base),
      improvementAgentResource('code_reviewer', base),
      improvementAgentResource('software_engineer', { ...base, expectedVersion: 4 }),
      improvementAgentResource('software_engineer', { ...base, enabled: false }),
      improvementAgentResource('software_engineer', { ...base, modelTier: 'balanced' }),
      improvementAgentResource('software_engineer', { ...base, dailyBudgetMicrousd: 1 }),
      improvementAgentResource('software_engineer', { ...base, instructions: 'y' }),
    ]);
    expect(new Set(all).size).toBe(all.length);
    // The proof endpoint refuses a longer target.
    for (const resource of all) expect(resource.length).toBeLessThanOrEqual(255);
    // The route trims what it stores, so the page's own spelling gives the same proof.
    expect(await improvementAgentResource('a', { expectedVersion: 1, instructions: ' x ' })).toBe(
      await improvementAgentResource('a', { expectedVersion: 1, instructions: 'x' }),
    );
  });
});
