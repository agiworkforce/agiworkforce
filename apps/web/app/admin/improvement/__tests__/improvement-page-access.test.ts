import { beforeEach, describe, expect, it, vi } from 'vitest';

type IdentityModule = typeof import('@/lib/server/identity');
type NavigationModule = typeof import('next/navigation');
type StaffAccessModule = typeof import('@/lib/server/staff-access');

class NotFoundSignal extends Error {}

const mocks = vi.hoisted(() => ({ identity: vi.fn(), staff: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  notFound: () => {
    throw new NotFoundSignal('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getRequestIdentity: mocks.identity,
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<StaffAccessModule>()),
  resolveStaffContext: mocks.staff,
}));

import { requireImprovementPage } from '../improvement-page-access';

const staff = (role: string) => ({ kind: 'staff', role, email: 'a@company.test' });

beforeEach(() => {
  mocks.identity.mockReset().mockResolvedValue({ subject: 'user_1' });
  mocks.staff.mockReset();
});

describe('who the improvement console opens for', () => {
  it.each([null, staff('finance'), staff('analyst')])('does not exist for %j', async (context) => {
    mocks.staff.mockResolvedValue(context);
    await expect(requireImprovementPage()).rejects.toBeInstanceOf(NotFoundSignal);
  });

  it('does not exist for a visitor who is signed out, and asks nobody about them', async () => {
    mocks.identity.mockResolvedValue({ subject: null });
    await expect(requireImprovementPage()).rejects.toBeInstanceOf(NotFoundSignal);
    expect(mocks.staff).not.toHaveBeenCalled();
  });

  it('gives the CEO every control and the way to the switch and the limits', async () => {
    mocks.staff.mockResolvedValue({ kind: 'platform_admin' });
    expect(await requireImprovementPage()).toEqual({
      userId: 'user_1',
      mayReadReports: true,
      mayTriage: true,
      mayEngineer: true,
      mayApprove: true,
      mayApproveHigh: true,
      mayConfigure: true,
      homeHref: '/admin#improvement',
      switchHref: '/admin#features',
      settingsHref: '/admin#operations',
      feedbackHref: '/admin#feedback',
    });
  });

  it('draws for each role only what the server lets it do', async () => {
    mocks.staff.mockResolvedValue(staff('engineering'));
    expect(await requireImprovementPage()).toMatchObject({
      mayReadReports: false,
      mayEngineer: true,
      mayApprove: true,
      mayApproveHigh: false,
      mayConfigure: false,
      switchHref: '/admin/staff/engineering',
      settingsHref: '/admin/staff/engineering',
    });
    mocks.staff.mockResolvedValue(staff('support'));
    expect(await requireImprovementPage()).toMatchObject({
      mayReadReports: true,
      mayTriage: true,
      mayEngineer: false,
      mayApprove: false,
      switchHref: null,
      settingsHref: null,
      feedbackHref: '/admin/staff/support',
    });
    // Operations opens the settings page, which shows it none of the improvement limits.
    mocks.staff.mockResolvedValue(staff('operations'));
    expect(await requireImprovementPage()).toMatchObject({
      mayTriage: false,
      switchHref: '/admin/staff/operations',
      settingsHref: null,
    });
  });
});
