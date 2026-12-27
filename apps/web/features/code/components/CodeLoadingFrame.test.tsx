import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useUIStore } from '@shared/stores/layout-store';
import { CodeLoadingFrame } from './CodeLoadingFrame';

type DesktopHostModule = typeof import('@/features/desktop-host');

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  presence: 'off' as 'off' | 'on' | 'reading',
  host: null as object | null,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  usePathname: () => '/code',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/features/desktop-host', async (original) => ({
  ...(await original<DesktopHostModule>()),
  useAgiCodePresence: () => mocks.presence,
  useDesktopHost: () => mocks.host,
}));
vi.mock('./CodePanes', () => ({
  CodePageFrame: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const open = () =>
  render(
    <CodeLoadingFrame>
      <p>On its way</p>
    </CodeLoadingFrame>,
  );

afterEach(() => {
  mocks.presence = 'off';
  mocks.host = null;
  useUIStore.setState({ sidebarCollapsed: false });
});

describe('the Code page while it loads', () => {
  it('keeps the first row and the list, at the width the person chose', () => {
    useUIStore.setState({ sidebarCollapsed: false, sidebarWidth: 310 });
    open();
    const list = screen.getByRole('button', { name: 'Close list' }).closest('[style]');
    expect((list as HTMLElement).style.width).toBe('310px');
    expect(screen.getByRole('button', { name: 'Home' })).toBeInTheDocument();
    expect(screen.getByText('On its way')).toBeInTheDocument();
  });

  it('keeps a folded list folded, and opens it on request', () => {
    useUIStore.setState({ sidebarCollapsed: true });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Open list' }));
    expect(screen.getByRole('button', { name: 'Close list' })).toBeInTheDocument();
  });

  it('shows no list of its own where the app brings another Code page', () => {
    mocks.host = {};
    mocks.presence = 'reading';
    open();
    expect(screen.queryByRole('button', { name: 'Close list' })).toBeNull();
    expect(screen.getByText('On its way')).toBeInTheDocument();
  });
});
