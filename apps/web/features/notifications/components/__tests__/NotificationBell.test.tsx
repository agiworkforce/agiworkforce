import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@agiworkforce/ui';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotificationFeedResponse } from '../../lib/notification-target';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  session: { isLoaded: true, isSignedIn: true, userId: 'user-a' } as {
    isLoaded: boolean;
    isSignedIn: boolean;
    userId?: string;
  },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/lib/identity/client', () => ({ useSession: () => mocks.session }));
vi.mock('@/lib/client/csrf', () => ({ getCsrfToken: vi.fn(async () => 'csrf-token') }));

const {
  AccountNotificationsProvider,
  NotificationsMenuItem,
  formatNotificationTime,
  useAccountNotifications,
} = await import('../NotificationBell');

function Menu() {
  const notifications = useAccountNotifications();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>Ada</DropdownMenuTrigger>
      <DropdownMenuContent
        onCloseAutoFocus={(event) => {
          if (notifications?.openIfAsked()) event.preventDefault();
        }}
      >
        <NotificationsMenuItem />
        <DropdownMenuItem>Settings</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const account = () => (
  <AccountNotificationsProvider returnFocus={() => undefined}>
    <Menu />
  </AccountNotificationsProvider>
);

async function openMenu() {
  await userEvent.click(screen.getByRole('button', { name: 'Ada', hidden: true }));
}

async function openList(name: string) {
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  await openMenu();
  await userEvent.click(await screen.findByRole('menuitem', { name }));
  await screen.findByTestId('notification-panel');
}

const FEED: NotificationFeedResponse = {
  unreadCount: 1,
  notifications: [
    {
      id: 'n-1',
      category: 'research',
      severity: 'success',
      title: 'Research report ready',
      message: '“Battery market” is ready, drawn from 12 sources.',
      href: '/open/research/r-1',
      read: false,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'n-2',
      category: 'schedule',
      severity: 'error',
      title: 'Scheduled task failed',
      message: '“Weekly digest” failed.',
      href: null,
      read: true,
      createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
    },
  ],
};

const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session = { isLoaded: true, isSignedIn: true };
  fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') return new Response(JSON.stringify({ updated: 1 }));
    return new Response(JSON.stringify(FEED));
  });
  vi.stubGlobal('fetch', fetchMock);
});

function patchBodies(): unknown[] {
  return fetchMock.mock.calls
    .filter(([, init]) => (init as RequestInit | undefined)?.method === 'PATCH')
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)));
}

describe('the notifications of the account', () => {
  it('has no row for a signed-out visitor and never fetches', async () => {
    mocks.session = { isLoaded: true, isSignedIn: false };
    render(account());
    await openMenu();
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Settings']);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('marks an unread one by a bold title alone, without a dot or a colour', async () => {
    render(account());
    await openList('Notifications, 1 new');
    await waitFor(() => expect(document.querySelector('[data-unread]')).not.toBeNull());
    const unread = document.querySelector('[data-unread]')!;
    expect(unread.querySelector('.font-semibold')).not.toBeNull();
    expect(unread.querySelector('[class*="rounded-full"], [class*="accent-primary"]')).toBeNull();
  });

  it('says how many are new on its row of the menu', async () => {
    render(account());
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await openMenu();
    expect(await screen.findByRole('menuitem', { name: 'Notifications, 1 new' })).toHaveTextContent(
      'Notifications1',
    );
  });

  it('opens a notification where it points and marks it read', async () => {
    render(account());
    await openList('Notifications, 1 new');

    fireEvent.click(await screen.findByRole('button', { name: /Research report ready/ }));

    expect(mocks.push).toHaveBeenCalledWith('/open/research/r-1');
    await waitFor(() => expect(patchBodies()).toEqual([{ ids: ['n-1'] }]));
    await openMenu();
    expect(await screen.findByRole('menuitem', { name: 'Notifications' })).toBeInTheDocument();
  });

  it('marks everything read in one request', async () => {
    render(account());
    await openList('Notifications, 1 new');

    fireEvent.click(await screen.findByRole('button', { name: 'Mark all as read' }));

    await waitFor(() => expect(patchBodies()).toEqual([{ all: true }]));
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('restores the unread state and says so when marking all read fails', async () => {
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') return new Response(null, { status: 500 });
      return new Response(JSON.stringify(FEED));
    });
    render(account());
    await openList('Notifications, 1 new');
    fireEvent.click(await screen.findByRole('button', { name: 'Mark all as read' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('could not be marked as read');
    expect(document.querySelector('[data-unread]')).not.toBeNull();
  });

  it('drops the previous account feed when the signed-in account changes', async () => {
    const view = render(account());
    await openMenu();
    expect(
      await screen.findByRole('menuitem', { name: 'Notifications, 1 new' }),
    ).toBeInTheDocument();

    fetchMock.mockImplementation(async () => new Response(null, { status: 503 }));
    mocks.session = { isLoaded: true, isSignedIn: true, userId: 'user-b' };
    view.rerender(account());
    await openMenu();
    expect(await screen.findByRole('menuitem', { name: 'Notifications' })).toBeInTheDocument();
  });

  it('offers a retry when the feed cannot load', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 503 }));
    render(account());
    await openList('Notifications');

    expect(await screen.findByText('Notifications could not be loaded.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('formatNotificationTime', () => {
  it('reads recent times relatively', () => {
    const now = Date.parse('2026-09-17T12:00:00.000Z');
    expect(formatNotificationTime('2026-09-17T11:58:00.000Z', now)).toMatch(/2 minutes ago/);
    expect(formatNotificationTime('2026-09-17T09:00:00.000Z', now)).toMatch(/3 hours ago/);
    expect(formatNotificationTime('not a date', now)).toBe('');
  });
});
