import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { baseInitOptions } from '@agiworkforce/i18n';
import {
  AGI_CODE_FAILURES,
  STOPPED_AGI_CODE,
  type AgiCodeState,
} from '@agiworkforce/local-runtime-contract';
import type * as DesktopHost from '@/features/desktop-host';

const host = vi.hoisted(() => ({
  show: vi.fn(),
  hide: vi.fn(),
  openThread: vi.fn(),
  openSettings: vi.fn(),
  act: vi.fn(),
  emit: (_state: unknown): void => undefined,
  ask: (_place: string): void => undefined,
}));
const openAppSettings = vi.hoisted(() => vi.fn());
const navigation = vi.hoisted(() => ({ search: '', replace: vi.fn(), push: vi.fn() }));

vi.mock('@/features/desktop-host', async (importOriginal) => ({
  ...(await importOriginal<typeof DesktopHost>()),
  showAgiCode: host.show,
  hideAgiCode: host.hide,
  openAgiCodeThread: host.openThread,
  openAgiCodeSettings: host.openSettings,
  onAgiCodeAsk: (listener: (place: string) => void) => {
    host.ask = listener;
    return () => undefined;
  },
  actOnAgiCode: host.act,
  onAgiCodeState: (listener: (state: unknown) => void) => {
    host.emit = listener;
    return () => undefined;
  },
}));
vi.mock('next/navigation', () => {
  const router = { replace: navigation.replace, push: navigation.push };
  return {
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(navigation.search),
  };
});
vi.mock('@/features/settings/components/SettingsModalProvider', () => ({
  useSettingsModal: () => ({ openSettings: openAppSettings }),
}));
vi.mock('@shared/components/layout/WebAppShell', () => ({
  WebAppShell: ({ children, rail = true }: { children: React.ReactNode; rail?: boolean }) => (
    <>
      {rail && <nav aria-label="App" />}
      {children}
    </>
  ),
}));

const { AgiCodeSurface } = await import('./AgiCodeSurface');

const STARTING: AgiCodeState = { visible: false, status: 'starting', failure: null };
const SHOWN: AgiCodeState = { visible: true, status: 'ready', failure: null };

let place = { left: 260, top: 40 };
let size = { width: 900, height: 700 };
let resized: () => void = () => undefined;
const i18n = i18next.createInstance();
await i18n.use(initReactI18next).init({ ...baseInitOptions, lng: 'en' });

function open() {
  return render(
    <I18nextProvider i18n={i18n}>
      <AgiCodeSurface />
    </I18nextProvider>,
  );
}

/** What the app says after it has answered the page's first request, as its messages arrive in order. */
const tell = async (state: AgiCodeState) => {
  await waitFor(() => expect(host.show).toHaveBeenCalled());
  host.show.mockResolvedValue(state);
  await act(async () => host.emit(state));
};

beforeEach(() => {
  place = { left: 260, top: 40 };
  size = { width: 900, height: 700 };
  navigation.search = '';
  host.show.mockResolvedValue(STARTING);
  host.hide.mockResolvedValue(STOPPED_AGI_CODE);
  host.openThread.mockResolvedValue(STARTING);
  host.openSettings.mockResolvedValue(STARTING);
  host.act.mockResolvedValue(STARTING);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly callback: () => void) {
        resized = callback;
      }
      observe() {
        this.callback();
      }
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () =>
      ({
        ...place,
        right: place.left + size.width,
        bottom: place.top + size.height,
        ...size,
      }) as DOMRect,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('AGI Code in the Code tab', () => {
  it('asks the app for it in the place the page keeps, with the keyboard, and says it is starting', async () => {
    open();
    await waitFor(() =>
      expect(host.show).toHaveBeenCalledWith({ x: 260, y: 40, width: 900, height: 700 }, true),
    );
    expect(await screen.findByRole('heading', { name: 'Starting AGI Code' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('This can take a minute the first time.');
  });

  it('gives no advice about F6 when a zoomed window rounds its size to whole pixels', async () => {
    place = { left: 0, top: 0 };
    size = { width: window.innerWidth - 0.2, height: window.innerHeight - 0.33 };
    open();
    await tell(SHOWN);
    expect(screen.queryByText(/Press F6/)).toBeNull();
    expect(screen.getByRole('region', { name: 'AGI Code' })).not.toHaveAttribute(
      'aria-keyshortcuts',
    );
  });

  it('has the window to itself: no list of the app and no row above it', async () => {
    place = { left: 0, top: 0 };
    size = { width: window.innerWidth, height: window.innerHeight };
    open();
    await tell(SHOWN);
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('group')).toBeNull();
    expect(screen.queryByText(/Press F6/)).toBeNull();
    expect(screen.getByRole('region', { name: 'AGI Code' })).not.toHaveAttribute(
      'aria-keyshortcuts',
    );
  });

  it('leads home while it is not there, from the place where AGI Code has its own switch', async () => {
    open();
    await tell({ visible: false, status: 'failed', failure: 'missing' });
    expect(screen.getByRole('button', { name: 'Code' })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(screen.getByRole('button', { name: 'Home' }));
    expect(navigation.push).toHaveBeenCalledExactlyOnceWith('/chat');
  });

  it('goes home, or opens the settings of the app, when AGI Code asks', async () => {
    open();
    await tell(SHOWN);
    act(() => host.ask('settings'));
    expect(openAppSettings).toHaveBeenCalledExactlyOnceWith('desktop');
    expect(navigation.push).not.toHaveBeenCalled();
    act(() => host.ask('home'));
    expect(navigation.push).toHaveBeenCalledExactlyOnceWith('/chat');
  });

  it('opens the settings of AGI Code when the address asks for them, once', async () => {
    navigation.search = 'agi-code-settings=1';
    open();
    await waitFor(() => expect(host.openSettings).toHaveBeenCalledOnce());
    expect(host.openThread).not.toHaveBeenCalled();
    expect(navigation.replace).toHaveBeenCalledWith('/code');
  });

  it('marks the page while AGI Code covers it, so the strip under it drags nothing', async () => {
    const root = document.documentElement;
    const { unmount } = open();
    expect(root).not.toHaveAttribute('data-agi-code-shown');
    await tell(SHOWN);
    expect(root).toHaveAttribute('data-agi-code-shown');
    unmount();
    expect(root).not.toHaveAttribute('data-agi-code-shown');
  });

  it('takes its own words away once AGI Code is there, and hides it on leaving', async () => {
    const { unmount } = open();
    await tell(SHOWN);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByText(/Press F6 to move between AGI Code/)).toBeInTheDocument();
    host.hide.mockClear();
    unmount();
    expect(host.hide).toHaveBeenCalledOnce();
  });

  it('follows its place without taking the keyboard again', async () => {
    open();
    await waitFor(() => expect(host.show).toHaveBeenCalledOnce());
    size = { width: 600, height: 700 };
    act(() => resized());
    await waitFor(() =>
      expect(host.show).toHaveBeenLastCalledWith(expect.objectContaining({ width: 600 }), false),
    );
  });

  it('steps aside for a dialog of this page and comes back after it', async () => {
    open();
    await tell(SHOWN);
    host.hide.mockClear();
    host.show.mockClear();
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    act(() => void document.body.append(dialog));
    await waitFor(() => expect(host.hide).toHaveBeenCalledOnce());
    expect(host.show).not.toHaveBeenCalled();
    act(() => dialog.remove());
    await waitFor(() => expect(host.show).toHaveBeenLastCalledWith(expect.anything(), true));
  });

  it('opens the thread in the address, once', async () => {
    navigation.search = 'agi-code-thread=thread:42';
    open();
    await waitFor(() =>
      expect(host.openThread).toHaveBeenCalledWith(expect.anything(), 'thread:42'),
    );
    expect(host.openThread).toHaveBeenCalledOnce();
    expect(navigation.replace).toHaveBeenCalledWith('/code');
  });

  it('does not pass on something that is not a thread', async () => {
    navigation.search = 'agi-code-thread=../settings';
    open();
    await waitFor(() => expect(host.show).toHaveBeenCalled());
    expect(host.openThread).not.toHaveBeenCalled();
  });

  it('asks for a larger window instead of showing a view too small to read', async () => {
    size = { width: 300, height: 700 };
    open();
    expect(await screen.findByRole('heading', { name: 'Not enough room' })).toBeInTheDocument();
    expect(host.show).not.toHaveBeenCalled();
  });

  it.each(AGI_CODE_FAILURES)('says what happened and offers a way on after %s', async (failure) => {
    open();
    await tell({ visible: false, status: 'failed', failure });
    expect(screen.getByRole('heading').textContent).not.toMatch(/agiCode|Starting/);
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(host.act).toHaveBeenCalledWith('retry');
  });

  it('copies the details without reading them, and says so', async () => {
    host.act.mockResolvedValue({ visible: false, status: 'failed', failure: 'stopped' });
    open();
    await tell({ visible: false, status: 'failed', failure: 'stopped' });
    await userEvent.click(screen.getByRole('button', { name: 'Copy details' }));
    expect(host.act).toHaveBeenCalledWith('copy-details');
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('offers the app that already has the threads open', async () => {
    open();
    await tell({ visible: false, status: 'open-elsewhere', failure: null });
    await userEvent.click(screen.getByRole('button', { name: 'Open AGI Code' }));
    expect(host.act).toHaveBeenCalledWith('open-app');
  });
});
