import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DropdownMenuItem } from '@agiworkforce/ui';
import {
  AccountFooter,
  AccountFooterProvider,
  AccountRail,
  useAccountFooter,
} from './AccountFooter';

vi.mock('@/features/notifications/components/NotificationBell', () => ({
  NotificationBell: ({ side = 'top' }: { side?: string }) => (
    <button type="button">{`Notifications, 3 unread, opens ${side}`}</button>
  ),
}));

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

  it('keeps the bell in the row, at its end, with the account there or not', () => {
    const { rerender, container } = render(<AccountFooter {...baseProps} />);
    const bell = () => screen.getByRole('button', { name: /^Notifications, 3 unread/ });
    expect(bell()).toHaveAccessibleName(/opens top$/);
    expect(container.firstElementChild!.lastElementChild).toBe(bell());
    rerender(<AccountFooter {...baseProps} loading />);
    expect(container.firstElementChild!.lastElementChild).toBe(bell());
  });

  it('is one row of the same height before and after the account loads, on every plan', () => {
    const { rerender, container } = render(<AccountFooter {...baseProps} loading />);
    const row = () => container.firstElementChild!;
    const loading = row().className;
    expect(loading).toContain('h-12');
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

describe('AccountRail', () => {
  it('keeps the bell and the account menu while the list is folded', async () => {
    const user = userEvent.setup();
    render(<AccountRail {...baseProps} />);
    expect(
      screen.getByRole('button', { name: /^Notifications, 3 unread, opens right$/ }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Account menu for Ada Lovelace' }));
    expect(await screen.findByRole('menuitem', { name: 'Settings' })).toBeInTheDocument();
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
