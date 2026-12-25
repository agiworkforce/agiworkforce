import { describe, expect, it, vi } from 'vitest';
import { getBillingPlanProductLimits } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  getCustomRemoteMcpLimit,
  getFileStorageLimitBytes,
  getFileStorageLimitErrorMessage,
  getProjectLimit,
  getProjectLimitErrorMessage,
  getCustomRemoteMcpLimitErrorMessage,
  isUserResourceLimitError,
} from './free-plan-entitlements';

describe('managed cloud resource entitlements', () => {
  it.each([
    ['free', 5, 1],
    ['basic', 5, 1],
    ['premium', null, 25],
    ['team', null, 25],
    ['max', null, null],
    ['ultra', null, null],
    ['enterprise', null, null],
  ] as const)('uses the shared product limits for %s', (plan, projects, connectors) => {
    expect(getProjectLimit(plan)).toBe(projects);
    expect(getCustomRemoteMcpLimit(plan)).toBe(connectors);
  });

  it('does not treat a negotiated Enterprise limit as zero', () => {
    expect(getProjectLimit('enterprise')).not.toBe(0);
    expect(getCustomRemoteMcpLimit('enterprise')).not.toBe(0);
  });

  it.each([null, undefined, '', 'starter', 'max_20x'])(
    'fails closed for missing or unknown plan %j',
    (plan) => {
      expect(getProjectLimit(plan)).toBe(0);
      expect(getCustomRemoteMcpLimit(plan)).toBe(0);
    },
  );

  it('builds plan-specific, user-safe limit messages', () => {
    expect(getProjectLimitErrorMessage('free')).toBe(
      'Your Free plan includes 5 project folders. Upgrade your plan to add more, or delete an existing folder to make room.',
    );
    expect(getProjectLimitErrorMessage('premium')).toBe(
      'Premium accounts have no Project limit from your plan. This request hit an account-level limit; contact support if it persists.',
    );
    expect(getCustomRemoteMcpLimitErrorMessage('team')).toBe(
      'Team accounts can add up to 25 custom connectors. Remove one or upgrade to add another.',
    );
    expect(getProjectLimitErrorMessage('unknown')).toBe(
      'Your current subscription does not allow Managed Cloud Projects. Choose an eligible plan and try again.',
    );
  });

  it('recognizes only the database quota sentinel', () => {
    expect(
      isUserResourceLimitError({ code: 'P0001', message: 'user_resource_limit_reached' }),
    ).toBe(true);
    expect(isUserResourceLimitError({ code: '23505', message: 'unique violation' })).toBe(false);
  });

  describe('file storage quota', () => {
    it.each([
      ['free', 500 * 1024 ** 2],
      ['basic', 500 * 1024 ** 2],
      ['premium', 20 * 1024 ** 3],
      ['team', 25 * 1024 ** 3],
    ] as const)('caps %s at a finite byte allowance', (plan, expected) => {
      expect(getFileStorageLimitBytes(plan)).toBe(expected);
    });

    it.each(['max', 'ultra', 'team_premium'] as const)(
      'caps %s at the storage the plan catalog grants it',
      (plan) => {
        const granted = getBillingPlanProductLimits(plan)?.knowledgeStorageBytes;
        expect(typeof granted).toBe('number');
        expect(getFileStorageLimitBytes(plan)).toBe(granted);
      },
    );

    it('leaves enterprise storage to its contract', () => {
      expect(getFileStorageLimitBytes('enterprise')).toBeNull();
    });

    it('names Team Premium in its storage limit message', () => {
      expect(getFileStorageLimitErrorMessage('team_premium', 77 * 1024 ** 3)).toContain(
        'Team Premium accounts include 77 GB',
      );
    });

    it('fails closed for an unknown plan', () => {
      expect(getFileStorageLimitBytes('not-a-plan')).toBe(0);
    });

    it('names the plan and its allowance in the limit message', () => {
      expect(getFileStorageLimitErrorMessage('premium', 1024 ** 3)).toContain('Premium');
      expect(getFileStorageLimitErrorMessage('premium', 1024 ** 3)).toContain('1 GB');
      // A row that still names the removed Basic plan is told about Free, and nothing throws.
      expect(getFileStorageLimitErrorMessage('basic', 1024 ** 3)).toMatch(/^Free accounts/);
    });
  });
});
