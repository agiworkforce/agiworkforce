import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@agiworkforce/ui';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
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
