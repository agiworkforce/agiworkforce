import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/features/auth/RefusedAccountScreen', () => ({
  refusedAccountScreen: async () => null,
}));

vi.mock('server-only', () => ({}));

const {
  mockAuth,
  mockRedirect,
  mockGetUser,
  mockAssertAccountActive,
  mockRequireTerms,
  mockAdultEligibility,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockRedirect: vi.fn(),
  mockGetUser: vi.fn(),
  mockAssertAccountActive: vi.fn(),
  mockRequireTerms: vi.fn(),
  mockAdultEligibility: vi.fn(),
}));

vi.mock('@clerk/nextjs/server', () => ({
  auth: (...args: unknown[]) => mockAuth(...args),
  clerkClient: async () => ({ users: { getUser: (...args: unknown[]) => mockGetUser(...args) } }),
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  assertAccountActive: (...args: unknown[]) => mockAssertAccountActive(...args),
}));

vi.mock('@/lib/server/require-current-terms', () => ({
  requireCurrentTermsAcceptance: (...args: unknown[]) => mockRequireTerms(...args),
}));

vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  readAdultEligibilityState: (...args: unknown[]) => mockAdultEligibility(...args),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

class RedirectSignal extends Error {
  constructor(readonly destination: string) {
    super(`NEXT_REDIRECT:${destination}`);
  }
}

class NotFoundSignal extends Error {}

vi.mock('next/navigation', () => ({
  redirect: (destination: string) => {
    mockRedirect(destination);
    throw new RedirectSignal(destination);
  },
  notFound: () => {
    throw new NotFoundSignal('NEXT_NOT_FOUND');
  },
}));

const { mockResolveStaff } = vi.hoisted(() => ({ mockResolveStaff: vi.fn() }));
vi.mock('@/lib/server/staff-access', () => ({
  STAFF_IDENTITY_CACHE_TTL_MS: vi.fn(),
  clearStaffIdentityCache: vi.fn(),
  resolveStaffContext: (...args: unknown[]) => mockResolveStaff(...args),
}));

vi.mock('@/features/admin', async (importOriginal) => ({
  ...(await importOriginal<AdminModule>()),
  FounderConsolePage: () => 'admin console body',
}));

import AdminPage from '../page';
import { BackToChatRow } from '@shared/components/BackToChatRow';
import AdminLayout from '../layout';
import { PLATFORM_ADMIN_ENV_VAR } from '@/features/admin/lib/platform-admin-access';

type ApiAuthModule = typeof import('@/lib/api-auth');
type AdminModule = typeof import('@/features/admin');

const OPERATOR_ID = 'user_platform_operator_1';
const ORG_OWNER_ID = 'user_org_owner_1';
const STAFF_ID = 'user_staff_1';

const originalAllowlist = process.env[PLATFORM_ADMIN_ENV_VAR];

async function renderPage(): Promise<{ redirectedTo: string | null; rendered: unknown }> {
  try {
    return { redirectedTo: null, rendered: await AdminPage() };
  } catch (error) {
    if (error instanceof RedirectSignal) return { redirectedTo: error.destination, rendered: null };
    throw error;
  }
}

async function renderLayout(): Promise<{
  redirectedTo: string | null;
  rendered: unknown;
  notFound: boolean;
}> {
  try {
    return {
      redirectedTo: null,
      rendered: await AdminLayout({ children: 'admin segment' }),
      notFound: false,
    };
  } catch (error) {
    if (error instanceof RedirectSignal) {
      return { redirectedTo: error.destination, rendered: null, notFound: false };
    }
    if (error instanceof NotFoundSignal)
      return { redirectedTo: null, rendered: null, notFound: true };
    throw error;
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env[PLATFORM_ADMIN_ENV_VAR] = OPERATOR_ID;
  mockRequireTerms.mockResolvedValue(undefined);
  mockAdultEligibility.mockResolvedValue('confirmed');
  mockAssertAccountActive.mockResolvedValue(undefined);
  mockGetUser.mockResolvedValue({ publicMetadata: {} });
  mockResolveStaff.mockReset().mockResolvedValue(null);
});

afterEach(() => {
  if (originalAllowlist === undefined) {
    delete process.env[PLATFORM_ADMIN_ENV_VAR];
  } else {
    process.env[PLATFORM_ADMIN_ENV_VAR] = originalAllowlist;
  }
});

describe('/admin console platform-operator gate', () => {
  it('sends an org owner home instead of rendering panels that all answer 404', async () => {
    mockAuth.mockResolvedValue({ userId: ORG_OWNER_ID });

    const { redirectedTo, rendered } = await renderPage();

    expect(redirectedTo).toBe('/');
    expect(rendered).toBeNull();
  });

  it('answers 404 to a staff member, whose console is their own role page', async () => {
    mockAuth.mockResolvedValue({ userId: STAFF_ID });
    mockResolveStaff.mockResolvedValue({ kind: 'staff', role: 'finance', email: 'a@company.test' });

    await expect(AdminPage()).rejects.toBeInstanceOf(NotFoundSignal);
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it('sends everyone home when no operator allowlist is configured', async () => {
    delete process.env[PLATFORM_ADMIN_ENV_VAR];
    mockAuth.mockResolvedValue({ userId: OPERATOR_ID });

    expect((await renderPage()).redirectedTo).toBe('/');
  });

  it('sends a signed-out visitor home rather than rendering the console', async () => {
    mockAuth.mockResolvedValue({ userId: null });

    expect((await renderPage()).redirectedTo).toBe('/');
  });

  it('renders the console for an allowlisted platform operator', async () => {
    mockAuth.mockResolvedValue({ userId: OPERATOR_ID });

    const { redirectedTo, rendered } = await renderPage();

    expect(redirectedTo).toBeNull();
    expect(rendered).not.toBeNull();
  });
});

describe('/admin segment layout admits operators and org admins', () => {
  it('lets an allowlisted operator with no organisation role through to the console', async () => {
    mockAuth.mockResolvedValue({ userId: OPERATOR_ID });
    mockGetUser.mockResolvedValue({ publicMetadata: { role: 'member' } });

    const { redirectedTo, rendered } = await renderLayout();

    expect(redirectedTo).toBeNull();
    expect(rendered).toMatchObject({
      props: { children: [{ type: BackToChatRow }, 'admin segment'] },
    });
  });

  it('keeps the org-scoped pages reachable for an org owner who is not an operator', async () => {
    mockAuth.mockResolvedValue({ userId: ORG_OWNER_ID });
    mockGetUser.mockResolvedValue({ publicMetadata: { role: 'owner' } });

    const { redirectedTo, rendered } = await renderLayout();

    expect(redirectedTo).toBeNull();
    expect(rendered).toMatchObject({
      props: { children: [{ type: BackToChatRow }, 'admin segment'] },
    });
  });

  it('answers 404 to a caller who is neither an operator, a staff member nor an org admin', async () => {
    mockAuth.mockResolvedValue({ userId: ORG_OWNER_ID });
    mockGetUser.mockResolvedValue({ publicMetadata: { role: 'member' } });

    const { notFound, redirectedTo, rendered } = await renderLayout();

    expect(notFound).toBe(true);
    expect(redirectedTo).toBeNull();
    expect(rendered).toBeNull();
    expect(mockResolveStaff).toHaveBeenCalledWith(ORG_OWNER_ID, ORG_OWNER_ID);
  });

  it('admits a staff member who holds no org role, so their own role page can render', async () => {
    mockAuth.mockResolvedValue({ userId: STAFF_ID });
    mockGetUser.mockResolvedValue({ publicMetadata: { role: 'member' } });
    mockResolveStaff.mockResolvedValue({ kind: 'staff', role: 'support', email: 'a@company.test' });

    const { notFound, rendered } = await renderLayout();

    expect(notFound).toBe(false);
    expect(rendered).toMatchObject({
      props: { children: [{ type: BackToChatRow }, 'admin segment'] },
    });
  });

  it('does not look up staff standing for an operator or an org admin', async () => {
    mockAuth.mockResolvedValue({ userId: OPERATOR_ID });
    await renderLayout();
    mockAuth.mockResolvedValue({ userId: ORG_OWNER_ID });
    mockGetUser.mockResolvedValue({ publicMetadata: { role: 'owner' } });
    await renderLayout();

    expect(mockResolveStaff).not.toHaveBeenCalled();
  });

  it('sends away an operator whose own account is suspended', async () => {
    mockAuth.mockResolvedValue({ userId: OPERATOR_ID });
    mockAssertAccountActive.mockRejectedValue(new Error('suspended'));

    expect((await renderLayout()).redirectedTo).toBe('/');
  });

  it('sends a lapsed session to the recovery page', async () => {
    mockAuth.mockResolvedValue({ userId: null });

    expect((await renderLayout()).redirectedTo).toBe('/session-expired?redirectTo=%2Fadmin');
  });
});
