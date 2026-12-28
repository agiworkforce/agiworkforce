import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DropdownMenuItem } from '@agiworkforce/ui';
import { NotificationsMenuItem } from '@/features/notifications/components/NotificationBell';
import { AccountFooter, AccountFooterProvider, useAccountFooter } from './AccountFooter';

type IdentityClientModule = typeof import('@/lib/identity/client');

const feed = vi.hoisted(() => ({ unreadCount: 3, refresh: vi.fn() }));
const session = vi.hoisted(() => ({
  isLoaded: true,
  isSignedIn: true,
  userId: 'user-a' as string | null,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<IdentityClientModule>()),
  useSession: () => session,
}));
vi.mock('@/features/notifications/hooks/use-notification-feed', () => ({
  useNotificationFeed: () => ({
    status: 'ready',
    notifications: [],
    markRead: vi.fn(),
    markAllRead: vi.fn(),
    ...feed,
  }),
}));

beforeEach(() => {
  feed.unreadCount = 0;
  Object.assign(session, { isLoaded: true, isSignedIn: true, userId: 'user-a' });
});

const baseProps = {
  loading: false,
  displayName: 'Ada Lovelace',
  initial: 'A',
  tierLabel: 'Max',
  isFreeTier: false,
  menuItems: <DropdownMenuItem>Settings</DropdownMenuItem>,
  onFreePlanUpgrade: vi.fn(),
};

describe('AccountFooter', () => {
  it('shows the avatar initial, name, plan and opens the account menu', async () => {
    const user = userEvent.setup();
    render(<AccountFooter {...baseProps} />);

    const trigger = screen.getByRole('button', { name: 'Account menu for Ada Lovelace, Max' });
    expect(trigger).toHaveTextContent('A');
    expect(trigger).toHaveTextContent('Ada Lovelace');
    expect(trigger).toHaveTextContent('Max');

    await user.click(trigger);
    expect(await screen.findByRole('menuitem', { name: 'Settings' })).toBeInTheDocument();
  });

  it('stays open while the sign-in client arrives and the message box asks for the focus', async () => {
    const user = userEvent.setup();
    Object.assign(session, { isLoaded: false, isSignedIn: false, userId: null });
    const page = () => (
      <>
        <AccountFooter {...baseProps} />
        <textarea aria-label="Message input" />
      </>
    );
    const { rerender } = render(page());
    const trigger = screen.getByRole('button', { name: /^Account menu/ });
    await user.click(trigger);
    const row = await screen.findByRole('menuitem', { name: 'Settings' });

    Object.assign(session, { isLoaded: true, isSignedIn: true, userId: 'user-a' });
    rerender(page());
    act(() => screen.getByLabelText('Message input').focus());

    expect(trigger).toBeInTheDocument();
    expect(row).toBeInTheDocument();
    expect(screen.getByRole('menu')).toContainElement(document.activeElement as HTMLElement);
  });

  it('says that something is new with a dot on the picture and in the name of the button', () => {
    const { rerender } = render(<AccountFooter {...baseProps} />);
    expect(screen.queryByTestId('account-news-dot')).toBeNull();
    feed.unreadCount = 3;
    rerender(<AccountFooter {...baseProps} displayName="Ada" />);
    expect(screen.getByTestId('account-news-dot')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Account menu for Ada, Max, Notifications, 3 new' }),
    ).toBeInTheDocument();
  });

  it('opens the notifications from the menu and gives the focus back when they close', async () => {
    const user = userEvent.setup();
    feed.unreadCount = 3;
    render(<AccountFooter {...baseProps} menuItems={<NotificationsMenuItem />} />);
    const person = screen.getByRole('button', { name: /^Account menu/ });
    await user.click(person);
    const row = await screen.findByRole('menuitem', { name: 'Notifications, 3 new' });
    expect(row).toHaveTextContent('Notifications3');
    await user.click(row);
    expect(await screen.findByTestId('notification-panel')).toBeInTheDocument();
    expect(feed.refresh).toHaveBeenCalledOnce();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('notification-panel')).toBeNull());
    expect(person).toHaveFocus();
  });

  it('is one row of the same height before and after the account loads, on every plan', () => {
    const { rerender, container } = render(<AccountFooter {...baseProps} loading />);
    const row = () => container.firstElementChild!;
    const loading = row().className;
    expect(loading).toContain('h-11');
    for (const plan of [{}, { tierLabel: 'Free', isFreeTier: true }, { tierLabel: null }]) {
      rerender(<AccountFooter {...baseProps} {...plan} />);
      expect(row().className).toBe(loading);
      expect(container.children).toHaveLength(1);
    }
  });

  it('names the free plan and offers one Upgrade beside it', async () => {
    const onFreePlanUpgrade = vi.fn();
    render(
      <AccountFooter
        {...baseProps}
        tierLabel="Free"
        isFreeTier
        onFreePlanUpgrade={onFreePlanUpgrade}
      />,
    );
    expect(screen.getByRole('button', { name: /^Account menu/ })).toHaveTextContent('Free');
    const upgrades = screen.getAllByRole('button', { name: 'Upgrade' });
    expect(upgrades).toHaveLength(1);
    await userEvent.click(upgrades[0]!);
    expect(onFreePlanUpgrade).toHaveBeenCalledOnce();
  });

  it('names no plan and sells none while the plan is not known', () => {
    render(<AccountFooter {...baseProps} tierLabel={null} isFreeTier />);
    expect(screen.getByRole('button', { name: /^Account menu/ })).toHaveTextContent(
      /^AAda Lovelace$/,
    );
    expect(screen.queryByRole('button', { name: 'Upgrade' })).toBeNull();
  });

  it('holds a loading row until the account settles', () => {
    render(<AccountFooter {...baseProps} loading />);
    expect(screen.getByRole('status', { name: 'Loading account' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Account menu/ })).toBeNull();
  });
});

describe('useAccountFooter', () => {
  function Consumer() {
    return <>{useAccountFooter() ?? 'none'}</>;
  }

  it('hands a provided footer to a surface with its own column, and nothing otherwise', () => {
    const { rerender } = render(<Consumer />);
    expect(screen.getByText('none')).toBeInTheDocument();

    rerender(
      <AccountFooterProvider footer={<span>footer</span>}>
        <Consumer />
      </AccountFooterProvider>,
    );
    expect(screen.getByText('footer')).toBeInTheDocument();
  });
});
