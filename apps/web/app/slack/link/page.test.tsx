import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type React from 'react';
import SlackLinkPage from './page';

const userState = vi.hoisted(() => ({ isLoaded: true, isSignedIn: false }));
const searchState = vi.hoisted(() => ({
  params: new Map<string, string>([['token', 'slk_link']]),
}));

vi.mock('@clerk/nextjs', () => ({
  useUser: () => ({ isLoaded: userState.isLoaded, isSignedIn: userState.isSignedIn, user: null }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  useSearchParams: () => ({ get: (key: string) => searchState.params.get(key) ?? null }),
}));

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    className,
  }: {
    children: React.ReactNode;
    href: string;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock('@shared/components/layout/Header', () => ({
  Header: () => <header>Header</header>,
}));

vi.mock('@/features/marketing/components/MarketingFooter', () => ({
  MarketingFooter: () => <footer>Footer</footer>,
}));

describe('/slack/link page', () => {
  beforeEach(() => {
    userState.isLoaded = true;
    userState.isSignedIn = false;
    searchState.params = new Map([['token', 'slk_link']]);
  });

  it('offers a signed-out Slack user an account beside sign-in, both returning to the link', () => {
    render(<SlackLinkPage />);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Sign in to the AGI account Slack should answer as. Sign in or create an account.',
    );
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login?redirectTo=%2Fslack%2Flink%3Ftoken%3Dslk_link',
    );
    expect(screen.getByRole('link', { name: 'create an account' })).toHaveAttribute(
      'href',
      '/signup?redirectTo=%2Fslack%2Flink%3Ftoken%3Dslk_link',
    );
  });

  describe('signed in', () => {
    const preview = {
      teamName: 'Acme',
      slackUserName: 'Mallory' as string | null,
      expiresAt: '2026-09-28T01:00:00.000Z',
      workspaces: [{ id: null, name: 'Personal', planAllowed: true }],
      selectedWorkspaceId: null,
      requiredPlans: 'Premium, Max',
    };
    const posts: unknown[] = [];
    const AUTHORIZE_URL = 'https://slack.com/openid/connect/authorize?state=s';
    const assign = vi.fn();
    const realLocation = window.location;

    beforeEach(() => {
      userState.isSignedIn = true;
      posts.length = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, init?: RequestInit) => {
          if (url === '/api/csrf') return Response.json({ token: 'csrf' });
          if (init?.method === 'POST') {
            posts.push(JSON.parse(String(init.body)));
            return Response.json({ authorizeUrl: AUTHORIZE_URL });
          }
          return Response.json(preview);
        }),
      );
    });

    beforeEach(() => {
      assign.mockReset();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { ...realLocation, assign },
      });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
    });

    it('sends the person to sign in with Slack instead of linking on the token alone', async () => {
      render(<SlackLinkPage />);

      expect(await screen.findByText('Mallory in Acme')).toBeInTheDocument();
      expect(screen.queryByRole('checkbox')).toBeNull();
      const connect = screen.getByRole('button', { name: 'Continue with Slack' });
      expect(connect).toHaveAttribute('aria-disabled', 'false');
      expect(connect).toHaveAccessibleDescription(
        expect.stringContaining('only the Slack account that asked for this link can connect it'),
      );

      fireEvent.click(connect);
      await waitFor(() => expect(assign).toHaveBeenCalledWith(AUTHORIZE_URL));
      expect(posts).toEqual([{ token: 'slk_link', organizationId: null }]);
    });

    it('explains a sign-in by another Slack account and links nothing', () => {
      searchState.params = new Map([['result', 'mismatch']]);
      render(<SlackLinkPage />);

      expect(screen.getByRole('heading', { name: 'Slack was not connected' })).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Only the Slack account that asked AGI for the link can connect it.',
      );
      expect(posts).toHaveLength(0);
    });

    it('confirms a link Slack sign-in completed', () => {
      searchState.params = new Map([['result', 'linked']]);
      render(<SlackLinkPage />);

      expect(screen.getByText('Your Slack account is connected')).toBeInTheDocument();
    });

    it('words an unreadable Slack name as a sentence', async () => {
      preview.slackUserName = null;
      render(<SlackLinkPage />);
      expect(await screen.findByText('A Slack account in Acme')).toBeInTheDocument();
      preview.slackUserName = 'Mallory';
    });
  });
});
