import { type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('server-only', () => ({}));

class NotFoundSignal extends Error {}
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new NotFoundSignal('NEXT_NOT_FOUND');
  },
  redirect: vi.fn(),
}));

const mocks = vi.hoisted(() => ({ identity: vi.fn(), staff: vi.fn() }));
vi.mock('@/lib/server/identity', () => ({ getRequestIdentity: mocks.identity }));
vi.mock('@/lib/server/staff-access', () => ({ resolveStaffContext: mocks.staff }));
vi.mock('@/features/admin/components/TestAccountsPanel', () => ({
  default: () => <div data-testid="test-accounts-panel" />,
}));
vi.mock('@/features/admin/components/StaffAccessPanel', () => ({
  default: () => <div data-testid="staff-access-panel" />,
}));

import AdminStaffPage from '../page';
import AdminStaffRolePage from '../[role]/page';
import {
  STAFF_ROLES,
  ROLE_CAPABILITIES,
  CAPABILITY_DEFINITIONS,
} from '@/features/admin/lib/staff-capabilities';

const CEO = { kind: 'platform_admin' } as const;
const staffOf = (role: string) => ({ kind: 'staff', role, email: 'a@company.test' });

async function open(
  page: () => Promise<ReactElement>,
): Promise<{ notFound: boolean; html: string }> {
  try {
    const element = await page();
    return { notFound: false, html: renderToStaticMarkup(element as ReactNode as ReactElement) };
  } catch (error) {
    if (error instanceof NotFoundSignal) return { notFound: true, html: '' };
    throw error;
  }
}

const rolePage = (role: string) => () => AdminStaffRolePage({ params: Promise.resolve({ role }) });

beforeEach(() => {
  mocks.identity.mockReset().mockResolvedValue({ subject: 'user_1' });
  mocks.staff.mockReset().mockResolvedValue(null);
});

describe('/admin/staff', () => {
  it('opens for the CEO with the access and test-account panels', async () => {
    mocks.staff.mockResolvedValue(CEO);
    const { notFound, html } = await open(AdminStaffPage);
    expect(notFound).toBe(false);
    expect(html).toContain('staff-access-panel');
    expect(html).toContain('test-accounts-panel');
  });

  it.each(STAFF_ROLES)('answers 404 to the %s role', async (role) => {
    mocks.staff.mockResolvedValue(staffOf(role));
    expect((await open(AdminStaffPage)).notFound).toBe(true);
  });

  it('answers 404 to a signed-out or unqualified visitor', async () => {
    mocks.identity.mockResolvedValue({ subject: null });
    expect((await open(AdminStaffPage)).notFound).toBe(true);
    mocks.identity.mockResolvedValue({ subject: 'user_1' });
    mocks.staff.mockResolvedValue(null);
    expect((await open(AdminStaffPage)).notFound).toBe(true);
  });
});

describe('/admin/staff/<role>', () => {
  it.each(STAFF_ROLES)(
    'shows the %s role its own page and lists only its capabilities',
    async (role) => {
      mocks.staff.mockResolvedValue(staffOf(role));
      const { notFound, html: markup } = await open(rolePage(role));
      const html = markup.replaceAll('&#x27;', "'");
      expect(notFound).toBe(false);
      expect(html).toContain('<h1');
      for (const name of ROLE_CAPABILITIES[role]) {
        expect(html).toContain(CAPABILITY_DEFINITIONS[name].description);
      }
      const foreign = STAFF_ROLES.filter((other) => other !== role).flatMap((other) =>
        ROLE_CAPABILITIES[other]
          .filter((name) => !ROLE_CAPABILITIES[role].includes(name))
          .map((name) => CAPABILITY_DEFINITIONS[name].description),
      );
      for (const description of foreign) expect(html).not.toContain(description);
    },
  );

  it.each(
    STAFF_ROLES.flatMap((role) => STAFF_ROLES.filter((o) => o !== role).map((o) => [role, o])),
  )('answers 404 when the %s role asks for the %s page', async (own, other) => {
    mocks.staff.mockResolvedValue(staffOf(own as string));
    expect((await open(rolePage(other as string))).notFound).toBe(true);
  });

  it('lets the CEO open every role page', async () => {
    mocks.staff.mockResolvedValue(CEO);
    for (const role of STAFF_ROLES) {
      expect((await open(rolePage(role))).notFound).toBe(false);
    }
  });

  it.each(['ceo', 'admin', '..', ''])('answers 404 to %j, even for the CEO', async (role) => {
    mocks.staff.mockResolvedValue(CEO);
    expect((await open(rolePage(role))).notFound).toBe(true);
  });

  it('answers 404 to someone with no role, an unverified email or no session', async () => {
    mocks.staff.mockResolvedValue(null);
    expect((await open(rolePage('support'))).notFound).toBe(true);
    mocks.identity.mockResolvedValue({ subject: null });
    expect((await open(rolePage('support'))).notFound).toBe(true);
  });

  it('mounts the test-account panel only for roles holding that capability', async () => {
    for (const role of STAFF_ROLES) {
      mocks.staff.mockResolvedValue(staffOf(role));
      const { html } = await open(rolePage(role));
      expect(html.includes('test-accounts-panel')).toBe(
        (ROLE_CAPABILITIES[role] as readonly string[]).includes('test_account.manage'),
      );
    }
  });
});
