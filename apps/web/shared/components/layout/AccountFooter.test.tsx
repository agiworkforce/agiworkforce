import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DropdownMenuItem } from '@agiworkforce/ui';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { AccountFooter, AccountFooterProvider, useAccountFooter } from './AccountFooter';

type SurfaceStatusModule = typeof import('@/lib/surface-status');
type DesktopHostModule = typeof import('@/features/desktop-host/lib/host');

const footerState = vi.hoisted(() => ({
  desktopReleased: false,
  desktopHost: null as null | { shell: string },
}));

vi.mock('@/lib/surface-status', async (importOriginal) => {
  const actual = await importOriginal<SurfaceStatusModule>();
  return {
    ...actual,
    isReleased: (surface: Parameters<typeof actual.isReleased>[0]) =>
      surface === 'desktop' ? footerState.desktopReleased : actual.isReleased(surface),
    surfaceCta: (surface: Parameters<typeof actual.surfaceCta>[0]) =>
      surface === 'desktop' && footerState.desktopReleased
        ? actual.surfaceCta('desktop', {
            ...actual.SURFACE_STATUS,
            desktop: actual.AVAILABLE_NOW_LABEL,
          })
        : actual.surfaceCta(surface),
  };
});

vi.mock('@/features/desktop-host/lib/host', async (importOriginal) => ({
  ...(await importOriginal<DesktopHostModule>()),
  useDesktopHost: () => footerState.desktopHost,
}));

afterEach(() => {
  footerState.desktopReleased = false;
  footerState.desktopHost = null;
});

const baseProps = {
  loading: false,
  displayName: 'Ada Lovelace',
  initial: 'A',
  email: 'ada@example.com',
  tierLabel: 'Max',
  isFreeTier: false,
  menuItems: <DropdownMenuItem>Settings</DropdownMenuItem>,
  onFreePlanUpgrade: vi.fn(),
};

describe('AccountFooter', () => {
  it('shows the avatar initial, name, plan and opens the account menu', async () => {
    const user = userEvent.setup();
    render(<AccountFooter {...baseProps} />);

    const trigger = screen.getByRole('button', { name: 'Account menu for Ada Lovelace' });
    expect(trigger).toHaveTextContent('A');
    expect(trigger).toHaveTextContent('Ada Lovelace');
    expect(trigger).toHaveTextContent('Max');

    await user.click(trigger);
    expect(await screen.findByRole('menuitem', { name: 'Settings' })).toBeInTheDocument();
  });

  it('offers the desktop download beside the account menu once Desktop is released', () => {
    footerState.desktopReleased = true;
    render(<AccountFooter {...baseProps} />);

    const download = screen.getByRole('link', { name: `Get ${PRODUCT_NAMES.desktop}` });
    expect(download).toHaveAttribute('href', '/download#desktop-downloads');
    const account = screen.getByRole('button', { name: 'Account menu for Ada Lovelace' });
    expect(account.parentElement).toBe(download.parentElement);
  });

  it('offers no desktop download before Desktop is released', () => {
    render(<AccountFooter {...baseProps} />);
    expect(screen.queryByRole('link', { name: new RegExp(PRODUCT_NAMES.desktop) })).toBeNull();
  });

  it('offers no desktop download inside the Desktop window', () => {
    footerState.desktopReleased = true;
    footerState.desktopHost = { shell: 'electron' };
    render(<AccountFooter {...baseProps} />);
    expect(screen.queryByRole('link', { name: new RegExp(PRODUCT_NAMES.desktop) })).toBeNull();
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
