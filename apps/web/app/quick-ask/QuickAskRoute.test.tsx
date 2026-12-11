import { render, screen } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/features/auth/RefusedAccountScreen', () => ({
  refusedAccountScreen: async () => null,
}));

const mocks = vi.hoisted(() => ({
  getRequestIdentity: vi.fn(),
  headers: vi.fn(),
  redirect: vi.fn(),
  adultEligibility: vi.fn(),
  requireCurrentTermsAcceptance: vi.fn(),
  webChatRoot: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: () => mocks.headers() }));
vi.mock('next/navigation', () => ({ redirect: (url: string) => mocks.redirect(url) }));
vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(),
  getIdentityProvider: vi.fn(),
  getIdentityUser: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
  getRequestIdentity: () => mocks.getRequestIdentity(),
}));
vi.mock('@/lib/server/require-current-terms', () => ({
  requireCurrentTermsAcceptance: (...args: unknown[]) =>
    mocks.requireCurrentTermsAcceptance(...args),
}));
vi.mock('@/lib/server/adult-eligibility', async (importOriginal) => ({
  ...(await importOriginal()),
  readAdultEligibilityState: (...args: unknown[]) => mocks.adultEligibility(...args),
}));
vi.mock('@/features/chat/components/ChatStreamRuntimeProvider', () => ({
  useChatStreamRuntime: vi.fn(),
  useOptionalChatStreamRuntime: vi.fn(() => null),
  ChatStreamRuntimeProvider: ({ children }: PropsWithChildren) => <>{children}</>,
}));
vi.mock('@/lib/server/conversation-title', () => ({
  conversationMetadata: vi.fn(),
}));
vi.mock('@/features/chat/components/WebChatRoot', () => ({
  WebChatRoot: (props: { compact?: boolean }) => {
    mocks.webChatRoot(props);
    return <div data-testid="quick-ask-chat" />;
  },
}));

import QuickAskLayout from './layout';
import QuickAskPage, { metadata } from './page';
import QuickAskConversationPage from './[sessionId]/page';

describe('/quick-ask route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRequestIdentity.mockResolvedValue({ subject: 'user-1' });
    mocks.headers.mockResolvedValue(new Headers({ 'x-agi-pathname': '/quick-ask/session-1' }));
    mocks.requireCurrentTermsAcceptance.mockResolvedValue(undefined);
    mocks.adultEligibility.mockResolvedValue('confirmed');
  });

  it('renders the compact chat root for new and existing conversations', async () => {
    const { rerender } = render(<QuickAskPage />);
    expect(screen.getByTestId('quick-ask-chat')).toBeVisible();
    expect(mocks.webChatRoot).toHaveBeenLastCalledWith({ compact: true });

    rerender(
      await QuickAskConversationPage({
        params: Promise.resolve({ sessionId: '00000000-0000-4000-8000-000000000001' }),
      }),
    );
    expect(mocks.webChatRoot).toHaveBeenLastCalledWith({ compact: true });
  });

  it('names a new Quick Ask tab after the product, not the marketing tagline', () => {
    expect(metadata.title).toEqual({ absolute: 'AGI' });
  });

  it('enforces current terms against the exact Quick Ask URL', async () => {
    await QuickAskLayout({ children: <div>Quick Ask</div> });

    expect(mocks.requireCurrentTermsAcceptance).toHaveBeenCalledWith(
      'user-1',
      '/quick-ask/session-1',
    );
  });

  it('renders for an account with a current 18 and over decision', async () => {
    await QuickAskLayout({ children: <div>Quick Ask</div> });

    expect(mocks.adultEligibility).toHaveBeenCalledWith('user-1');
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it.each(['unconfirmed', 'ineligible'])(
    'sends an account whose age decision is %s to the review screen and back to the exact Quick Ask URL',
    async (state) => {
      mocks.adultEligibility.mockResolvedValue(state);

      await QuickAskLayout({ children: <div>Quick Ask</div> });

      expect(mocks.redirect).toHaveBeenCalledWith(
        '/login/complete?redirectTo=%2Fquick-ask%2Fsession-1',
      );
    },
  );

  it('preserves the Quick Ask URL when recovering an expired session', async () => {
    mocks.getRequestIdentity.mockResolvedValue({ subject: null });

    await QuickAskLayout({ children: <div>Quick Ask</div> });

    expect(mocks.redirect).toHaveBeenCalledWith(
      '/session-expired?redirectTo=%2Fquick-ask%2Fsession-1',
    );
  });
});
