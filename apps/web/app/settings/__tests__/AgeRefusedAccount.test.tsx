import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`redirected to ${path}`);
  }),
  replace: vi.fn(),
  adultEligibility: vi.fn(),
  mustAcceptTerms: vi.fn(),
}));

type EmbeddedAccountPageModule =
  typeof import('@/features/settings/components/EmbeddedAccountPage');
type AdultEligibilityModule = typeof import('@/lib/server/adult-eligibility');
type TermsModule = typeof import('@/lib/server/terms');
type IdentityModule = typeof import('@/lib/server/identity');

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-agi-pathname': '/settings/account' }),
}));
vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
  usePathname: () => '/settings/account',
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getRequestIdentity: async () => ({ subject: 'user-1' }),
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal<AdultEligibilityModule>()),
  readAdultEligibilityState: mocks.adultEligibility,
}));
vi.mock('@/lib/server/terms', async (importOriginal) => ({
  ...(await importOriginal<TermsModule>()),
  mustAcceptTerms: mocks.mustAcceptTerms,
}));
vi.mock('@/lib/server/account-security/page-gate', () => ({
  requireAccountSecurityVerification: async () => undefined,
}));
vi.mock('@/app/ProductRuntimeProviders', () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/features/settings/components/EmbeddedAccountPage', async (importOriginal) => ({
  ...(await importOriginal<EmbeddedAccountPageModule>()),
  EmbeddedAccountPage: ({ section }: { section: string }) => <p>open: {section}</p>,
}));

import AccountSettingsPage from '../account/page';
import BillingSettingsPage from '../billing/page';
import GeneralSettingsPage from '../page';
import SettingsLayout from '../layout';
import PrivacySettingsPage from '../privacy/page';

beforeEach(() => {
  vi.clearAllMocks();
});

const OPEN_PAGES = [
  ['account', <AccountSettingsPage key="account" />],
  ['privacy', <PrivacySettingsPage key="privacy" />],
  ['billing', <BillingSettingsPage key="billing" />],
] as const;

describe.each([
  ['has accepted no terms and given no age', 'confirmation_required', true],
  ['accepted the terms and is not eligible', 'ineligible', false],
] as const)('an account that %s', (_label, state, termsOwed) => {
  beforeEach(() => {
    mocks.adultEligibility.mockResolvedValue(state);
    mocks.mustAcceptTerms.mockResolvedValue(termsOwed);
  });

  it.each(OPEN_PAGES)('opens its %s settings without the age screen', async (section, page) => {
    render(await SettingsLayout({ children: page }));

    expect(await screen.findByText(`open: ${section}`)).toBeInTheDocument();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('still goes through the chat app, and so the age step, for any other section', async () => {
    render(await SettingsLayout({ children: <GeneralSettingsPage /> }));

    expect(mocks.replace).toHaveBeenCalledWith('/chat?settings=general');
  });
});

it('keeps the settings dialog and the terms step for an account that passed the age step', async () => {
  mocks.adultEligibility.mockResolvedValue('confirmed');
  mocks.mustAcceptTerms.mockResolvedValueOnce(false);
  render(await SettingsLayout({ children: <PrivacySettingsPage /> }));
  expect(mocks.replace).toHaveBeenCalledWith('/chat?settings=privacy');

  mocks.mustAcceptTerms.mockResolvedValueOnce(true);
  await expect(SettingsLayout({ children: <PrivacySettingsPage /> })).rejects.toThrow(
    '/login/complete?redirectTo=%2Fsettings%2Faccount',
  );
});
