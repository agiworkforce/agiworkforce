import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@agiworkforce/ui';
import type { ComponentProps } from 'react';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountMenuItems } from '../AccountMenuItems';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'settings:nav.usage' ? 'Usage' : key),
  }),
}));

vi.mock('@/features/workspaces/components/WorkspaceMenuItems', () => ({
  WorkspaceMenuItems: () => null,
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    onNavigate,
    onClick,
    ...props
  }: ComponentProps<'a'> & {
    onNavigate?: (event: { preventDefault: () => void }) => void;
  }) => (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        onNavigate?.(event);
      }}
    />
  ),
}));

type SurfaceStatusModule = typeof import('@/lib/surface-status');
type DesktopHostModule = typeof import('@/features/desktop-host/lib/host');

const desktop = vi.hoisted(() => ({
  released: false,
  host: null as null | { shell: string },
}));

vi.mock('@/lib/surface-status', async (importOriginal) => {
  const actual = await importOriginal<SurfaceStatusModule>();
  return {
    ...actual,
    isReleased: (surface: Parameters<typeof actual.isReleased>[0]) =>
      surface === 'desktop' ? desktop.released : actual.isReleased(surface),
    surfaceCta: (surface: Parameters<typeof actual.surfaceCta>[0]) =>
      surface === 'desktop' && desktop.released
        ? actual.surfaceCta('desktop', {
            ...actual.SURFACE_STATUS,
            desktop: actual.AVAILABLE_NOW_LABEL,
          })
        : actual.surfaceCta(surface),
  };
});

vi.mock('@/features/desktop-host/lib/host', async (importOriginal) => ({
  ...(await importOriginal<DesktopHostModule>()),
  useDesktopHost: () => desktop.host,
}));

afterEach(() => {
  desktop.released = false;
  desktop.host = null;
});

describe('the account menu download of the desktop app', () => {
  const name = `Get ${PRODUCT_NAMES.desktop}`;
  function openMenu() {
    render(
      <DropdownMenu open>
        <DropdownMenuTrigger>Account</DropdownMenuTrigger>
        <DropdownMenuContent>
          <AccountMenuItems
            email="ada@example.com"
            onManageWorkspace={vi.fn()}
            onOpenSettings={vi.fn()}
            onPrepareSettings={vi.fn()}
            onOpenHelp={vi.fn()}
            onOpenFeedback={vi.fn()}
            onOpenKeyboardShortcuts={vi.fn()}
            showUpgrade={false}
            onUpgrade={vi.fn()}
            onLogout={vi.fn()}
          />
        </DropdownMenuContent>
      </DropdownMenu>,
    );
  }

  it('offers it once Desktop is released, under the address of the account', () => {
    desktop.released = true;
    openMenu();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name })).toHaveAttribute(
      'href',
      '/download#desktop-downloads',
    );
  });

  it('offers none before Desktop is released', () => {
    openMenu();
    expect(screen.queryByRole('menuitem', { name })).toBeNull();
  });

  it('offers none inside the Desktop window', () => {
    desktop.released = true;
    desktop.host = { shell: 'electron' };
    openMenu();
    expect(screen.queryByRole('menuitem', { name })).toBeNull();
  });
});

describe('the account menu Usage action', () => {
  it('keeps a direct route and opens the Usage pane by keyboard', async () => {
    const user = userEvent.setup();
    const openSettings = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Account</DropdownMenuTrigger>
        <DropdownMenuContent>
          <AccountMenuItems
            onManageWorkspace={vi.fn()}
            onOpenSettings={openSettings}
            onPrepareSettings={vi.fn()}
            onOpenHelp={vi.fn()}
            onOpenFeedback={vi.fn()}
            onOpenKeyboardShortcuts={vi.fn()}
            showUpgrade={false}
            onUpgrade={vi.fn()}
            onLogout={vi.fn()}
          />
        </DropdownMenuContent>
      </DropdownMenu>,
    );

    const trigger = screen.getByRole('button', { name: 'Account' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const usage = await screen.findByRole('menuitem', { name: 'Usage' });
    expect(usage).toHaveAttribute('href', '/settings/usage');

    await user.keyboard('{Home}{ArrowDown}{ArrowDown}');
    expect(usage).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(openSettings).toHaveBeenCalledExactlyOnceWith('usage');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });
});

describe('the account menu and the Settings window', () => {
  it('asks for the window to be prepared when the menu opens, not before', async () => {
    const prepareSettings = vi.fn();
    render(
      <DropdownMenu>
        <DropdownMenuTrigger>Account</DropdownMenuTrigger>
        <DropdownMenuContent>
          <AccountMenuItems
            onManageWorkspace={vi.fn()}
            onOpenSettings={vi.fn()}
            onPrepareSettings={prepareSettings}
            onOpenHelp={vi.fn()}
            onOpenFeedback={vi.fn()}
            onOpenKeyboardShortcuts={vi.fn()}
            showUpgrade={false}
            onUpgrade={vi.fn()}
            onLogout={vi.fn()}
          />
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expect(prepareSettings).not.toHaveBeenCalled();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Account' }));

    expect(await screen.findByRole('menu')).toBeInTheDocument();
    expect(prepareSettings).toHaveBeenCalledTimes(1);
  });
});
