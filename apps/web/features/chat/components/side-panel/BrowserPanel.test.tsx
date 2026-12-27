import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOSED_BROWSER_PANE, type BrowserPaneState } from '@agiworkforce/local-runtime-contract';
import { useSidePanelStore } from './side-panel-store';

type RuntimeClient = typeof import('@/features/desktop-host/lib/runtime-client');
type SettingsModal = typeof import('@/features/settings/components/SettingsModalProvider');

const openBrowserPane = vi.fn();
const navigateBrowserPane = vi.fn();
const hideBrowserPane = vi.fn();
const openSettings = vi.fn();

vi.mock('@/features/desktop-host/lib/runtime-client', async (importOriginal) => ({
  ...(await importOriginal<RuntimeClient>()),
  openBrowserPane,
  navigateBrowserPane,
  hideBrowserPane,
  setBrowserPaneBounds: vi.fn().mockResolvedValue(undefined),
  onBrowserPaneState: () => () => undefined,
}));
vi.mock('@/features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<SettingsModal>()),
  useSettingsModal: () => ({ openSettings }),
}));

const { BrowserPanel } = await import('./BrowserPanel');

const PAGE: BrowserPaneState = {
  ...CLOSED_BROWSER_PANE,
  open: true,
  url: 'https://example.com/',
  title: 'Example',
};

beforeEach(() => {
  useSidePanelStore.getState().reset();
  openBrowserPane.mockResolvedValue(PAGE);
  navigateBrowserPane.mockResolvedValue(PAGE);
  hideBrowserPane.mockResolvedValue(CLOSED_BROWSER_PANE);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function show() {
  const view = render(<BrowserPanel />);
  await act(async () => undefined);
  return view;
}

describe('the browser as a tab of the side panel', () => {
  it('opens the address it was asked for once, and keeps the page while its tab is away', async () => {
    useSidePanelStore.getState().askForPage('https://example.com/');
    const { unmount } = await show();
    expect(openBrowserPane.mock.calls.map((call) => call[1])).toContain('https://example.com/');
    expect(screen.getByRole('textbox', { name: 'Web address' })).toHaveValue(
      'https://example.com/',
    );

    unmount();
    expect(hideBrowserPane).toHaveBeenCalled();
    openBrowserPane.mockClear();
    await show();
    expect(openBrowserPane.mock.calls.map((call) => call[1])).toEqual([null]);
  });

  it('goes to a typed address and says when one is not an address', async () => {
    await show();
    const field = screen.getByRole('textbox', { name: 'Web address' });
    fireEvent.change(field, { target: { value: 'not an address' } });
    fireEvent.submit(field);
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a web address');

    fireEvent.change(field, { target: { value: 'example.org' } });
    await act(async () => {
      fireEvent.submit(field);
    });
    expect(navigateBrowserPane).toHaveBeenCalledWith('https://example.org/');
  });

  it('says that a site is not allowed and offers to ask again', async () => {
    openBrowserPane.mockResolvedValue({
      ...CLOSED_BROWSER_PANE,
      open: true,
      refusedHost: 'example.com',
    });
    useSidePanelStore.getState().askForPage('https://example.com/');
    await show();

    expect(screen.getByRole('status')).toHaveTextContent('example.com is not allowed');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    expect(navigateBrowserPane).toHaveBeenCalledWith('https://example.com/');
  });
});
