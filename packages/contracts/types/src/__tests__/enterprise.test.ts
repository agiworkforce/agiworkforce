import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENTERPRISE_ADMIN_POLICY,
  isOrganizationAdminRole,
  type AdminPolicy,
} from '../enterprise';

describe('enterprise contracts', () => {
  it('restricts nothing for a workspace that has never saved a policy', () => {
    const policy: AdminPolicy = {
      organizationId: 'org-1',
      updatedAt: '2026-05-21T00:00:00.000Z',
      ...DEFAULT_ENTERPRISE_ADMIN_POLICY,
    };

    expect(policy.defaultPrivacyMode).toBe('managed');
    expect(policy.allowedPrivacyModes).toEqual(['local', 'byok', 'managed']);
    expect(policy.allowManagedCompute).toBe(true);
    expect(policy.chatSyncSurfaces).toEqual(['web', 'desktop', 'mobile']);
    expect(policy.allowCliCloudSync).toBe(true);
    expect(policy.allowVsCodeCloudSync).toBe(true);
    expect(policy.allowChromeCloudSync).toBe(true);
    expect(policy.allowMemory).toBe(true);
    for (const [feature, on] of Object.entries(policy.controls.featureAccess)) {
      expect(on, feature).toBe(true);
    }
    expect(policy.controls.featureAccess.fast_mode).toBe(true);
    expect(policy.externalSharingEnabled).toBe(true);
    expect(policy.auditExportEnabled).toBe(true);
    expect(policy.requireMfa).toBe(false);
    expect(policy.zeroDataRetentionOnly).toBe(false);
    expect(policy.monthlySpendCapCents).toBeNull();
    expect(policy.ipAllowList).toEqual([]);
  });

  it('never starts deleting anything on its own', () => {
    // retentionEnforced is the one field in this policy whose default has an
    // irreversible consequence. If it ever ships true, every workspace that
    // has not chosen a retention window begins permanently deleting
    // conversations on the shipped 365-day default.
    expect(DEFAULT_ENTERPRISE_ADMIN_POLICY.retentionEnforced).toBe(false);
  });

  it('distinguishes organization admins from normal members', () => {
    expect(isOrganizationAdminRole('owner')).toBe(true);
    expect(isOrganizationAdminRole('admin')).toBe(true);
    expect(isOrganizationAdminRole('member')).toBe(false);
    expect(isOrganizationAdminRole('viewer')).toBe(false);
  });
});
