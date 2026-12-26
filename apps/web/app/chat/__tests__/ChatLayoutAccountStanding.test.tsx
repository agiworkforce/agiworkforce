import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  terms: vi.fn(),
  adult: vi.fn(),
}));

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'x-agi-pathname': '/chat' }),
  cookies: async () => ({ getAll: () => [] }),
}));
vi.mock('next/navigation', () => ({ redirect: vi.fn() }));
vi.mock('@/lib/server/identity', () => ({
  getRequestIdentity: async () => ({ subject: 'user_1' }),
  getIdentityProvider: vi.fn(),
}));
vi.mock('@/lib/auth/account-lifecycle', () => ({
  accountAccessForSignIn: (userId: string) => mocks.access(userId),
}));
vi.mock('@/lib/server/require-current-terms', () => ({
  requireCurrentTermsAcceptance: (...args: unknown[]) => mocks.terms(...args),
}));
vi.mock('@/lib/server/require-adult-eligibility', () => ({
  requireAdultEligibility: (...args: unknown[]) => mocks.adult(...args),
  openAccountPages: vi.fn(),
}));
vi.mock('@/features/auth/AccountUnavailableScreen', () => ({
  AccountUnavailableScreen: ({ refusal }: { refusal: { message: string } }) => (
    <p data-testid="account-unavailable">{refusal.message}</p>
  ),
}));
vi.mock('../../ProductRuntimeProviders', () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/features/chat/components/ChatStreamRuntimeProvider', () => ({
  ChatStreamRuntimeProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/features/chat/guest/GuestChat', () => ({ GuestChat: () => null }));
vi.mock('@/lib/csrf', () => ({ getOrCreateAnonSession: vi.fn() }));
vi.mock('@/lib/guest-chat/guest-chat-access', () => ({ isGuestChatAvailable: vi.fn() }));

import ChatLayout from '../layout';

const HOME = <textarea aria-label="Message AGI" />;

describe('chat layout account standing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.terms.mockResolvedValue(undefined);
    mocks.adult.mockResolvedValue(undefined);
  });

  it('shows a suspended account its notice instead of the composer', async () => {
    mocks.access.mockResolvedValue({
      allowed: false,
      reason: 'suspended',
      recoveryPath: '/appeal',
      message: 'Your account has been suspended. You can appeal.',
    });

    render(await ChatLayout({ children: HOME }));

    expect(screen.getByTestId('account-unavailable')).toHaveTextContent(
      'Your account has been suspended. You can appeal.',
    );
    expect(screen.queryByRole('textbox', { name: 'Message AGI' })).toBeNull();
    expect(mocks.terms).not.toHaveBeenCalled();
  });

  it('opens the chat home for an account in good standing', async () => {
    mocks.access.mockResolvedValue({ allowed: true });

    render(await ChatLayout({ children: HOME }));

    expect(screen.getByRole('textbox', { name: 'Message AGI' })).toBeInTheDocument();
    expect(screen.queryByTestId('account-unavailable')).toBeNull();
    expect(mocks.terms).toHaveBeenCalledWith('user_1', '/chat');
  });
});
