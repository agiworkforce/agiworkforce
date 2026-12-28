// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Dialog, DialogContent, DialogTitle, Menu, MenuItem } from '@agiworkforce/ui';
import type { HostBridge, HostCommand } from '@agiworkforce/local-runtime-contract';

const mocks = vi.hoisted(() => ({
  auth: {
    user: { id: 'u1' } as { id: string } | null,
    logout: vi.fn(async (_scope?: LogoutScope): Promise<void> => undefined),
    isAuthenticated: true,
  },
  settings: { data: { session_timeout: 15 } as Record<string, unknown> | undefined },
}));

type NavigationModule = typeof import('next/navigation');
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock('sonner', () => ({
  toast: { warning: vi.fn(), info: vi.fn(), error: vi.fn(), dismiss: vi.fn() },
}));
vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAuthStore: (select: (state: unknown) => unknown = (state) => state) => select(mocks.auth),
}));
vi.mock('@features/settings/hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useUserSettings: () => mocks.settings,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getCsrfToken: async () => 'csrf-token',
}));

import { PageFindBar } from '@/features/desktop-host/components/PageFindBar';
import { useHostCommands } from '@/features/desktop-host/hooks/use-host-commands';
import { emitAppCommand, onAppCommand } from '@shared/lib/app-commands';
import type { LogoutScope } from '@shared/stores/authentication-store';
import { useUIStore } from '@shared/stores/layout-store';
import { SessionTimeoutGuard } from '../SessionTimeoutGuard';

const LIMIT_MS = 15 * 60_000 + 1_000;
// The rule that ships: what the browser is told to hide is what this file checks.
const HIDING_RULE = /[^{}]*\[data-account-covered\][^{}]*\{[^}]*\}/u.exec(
  readFileSync(resolve(process.cwd(), 'app/globals.css'), 'utf8'),
)?.[0];

let deliver: (command: HostCommand) => void = () => undefined;
const host = {
  onHostCommand: (callback: (command: HostCommand) => void) => {
    deliver = callback;
    return () => undefined;
  },
} as unknown as HostBridge;

function Search() {
  const [open, setOpen] = useState(false);
  useEffect(() => onAppCommand('open-search', () => setOpen(true)), []);
  return (
    <Dialog open={open}>
      <DialogContent>
        <DialogTitle>Search your chats</DialogTitle>
      </DialogContent>
    </Dialog>
  );
}

function Page() {
  useHostCommands(host);
  return (
    <>
      <p>a private chat about zebras</p>
      <textarea aria-label="Message" />
      <Menu
        trigger={({ toggle }) => (
          <button type="button" onClick={toggle}>
            Chat options
          </button>
        )}
      >
        {({ close }) => (
          <MenuItem close={close} onSelect={() => undefined}>
            Share
          </MenuItem>
        )}
      </Menu>
      <Search />
      <PageFindBar />
      <SessionTimeoutGuard />
    </>
  );
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  document.cookie = '__client_uat=1760000000; path=/';
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{"recorded":true}', { status: 200 })),
  );
  localStorage.clear();
  mocks.auth.logout = vi.fn().mockRejectedValue(new Error('unreachable'));
  const style = document.createElement('style');
  style.textContent = HIDING_RULE ?? '';
  document.head.append(style);
});

afterEach(() => {
  cleanup();
  document.cookie = '__client_uat=; path=/; max-age=0';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.head.querySelector('style')?.remove();
  document.title = '';
});

describe('the cover over an account whose inactivity limit is up', () => {
  it('takes away a menu that was open, and everything else that shows the account', async () => {
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Chat options' }));
    expect(screen.getByText('Share')).toBeVisible();
    await advance(LIMIT_MS);

    expect(screen.getByRole('alertdialog')).toBeVisible();
    expect(screen.getByText('a private chat about zebras')).not.toBeVisible();
    expect(screen.getByText('Share')).not.toBeVisible();
    expect(screen.queryAllByRole('menuitem')).toEqual([]);
    expect(document.getSelection()?.toString()).toBe('');
  });

  it('keeps the words that were not sent, and shows them again for a session that took over', async () => {
    render(<Page />);
    const words = 'half a sentence';
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
      target: { value: words },
    });
    await advance(LIMIT_MS);
    expect(screen.queryByRole('textbox')).toBeNull();

    mocks.auth.logout.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await advance(10);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue(words);
  });

  it('carries out no command of the page or of the desktop window', async () => {
    render(<Page />);
    await advance(LIMIT_MS);
    const { sidebarCollapsed } = useUIStore.getState();
    act(() => {
      expect(emitAppCommand('open-search')).toBe(true);
      for (const command of ['open-search', 'find', 'toggle-sidebar'] as const) deliver(command);
    });

    expect(screen.queryByText('Search your chats')).toBeNull();
    expect(document.querySelector('[data-page-find-bar]')).toBeNull();
    expect(useUIStore.getState().sidebarCollapsed).toBe(sidebarCollapsed);
  });

  it('stays in reach when a window opens by itself behind it', async () => {
    function OpensLater() {
      const [open, setOpen] = useState(false);
      useEffect(() => {
        const timer = setTimeout(() => setOpen(true), LIMIT_MS + 5_000);
        return () => clearTimeout(timer);
      }, []);
      return (
        <Dialog open={open}>
          <DialogContent>
            <DialogTitle>Your answer is ready</DialogTitle>
          </DialogContent>
        </Dialog>
      );
    }
    render(
      <>
        <OpensLater />
        <SessionTimeoutGuard />
      </>,
    );
    await advance(LIMIT_MS + 6_000);

    expect(screen.getByText('Your answer is ready')).not.toBeVisible();
    const cover = screen.getByRole('alertdialog');
    expect(cover.closest('[aria-hidden="true"]')).toBeNull();
    // An open window switches the pointer off for the whole page.
    expect(document.body.style.pointerEvents).toBe('none');
    expect(cover).toHaveClass('pointer-events-auto');
  });

  it('lets no key reach the page, also not one that listens on the window', async () => {
    const shortcut = vi.fn();
    window.addEventListener('keydown', shortcut, true);
    render(<Page />);
    await advance(LIMIT_MS);
    for (const init of [
      { key: 'k', metaKey: true },
      { key: 'Enter', metaKey: true },
      { key: 'Escape' },
    ])
      fireEvent.keyDown(screen.getByRole('alertdialog'), init);
    window.removeEventListener('keydown', shortcut, true);
    expect(shortcut).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog')).toBeVisible();
  });

  it('names no chat in the title of the tab, also when the page sets it again', async () => {
    document.title = 'A letter to my lawyer';
    render(<Page />);
    await advance(LIMIT_MS);
    expect(document.title).not.toContain('lawyer');
    document.title = 'My lawyer answered';
    await advance(10);
    expect(document.title).not.toContain('lawyer');

    mocks.auth.logout.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await advance(10);
    expect(document.title).toBe('My lawyer answered');
  });
});
