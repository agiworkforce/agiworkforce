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
  act: vi.fn(),
  emit: (_state: unknown): void => undefined,
}));
const navigation = vi.hoisted(() => ({ search: '', replace: vi.fn() }));

vi.mock('@/features/desktop-host', async (importOriginal) => ({
  ...(await importOriginal<typeof DesktopHost>()),
  showAgiCode: host.show,
  hideAgiCode: host.hide,
  openAgiCodeThread: host.openThread,
  actOnAgiCode: host.act,
  onAgiCodeState: (listener: (state: unknown) => void) => {
    host.emit = listener;
    return () => undefined;
  },
}));
vi.mock('next/navigation', () => {
  const router = { replace: navigation.replace };
  return {
    useRouter: () => router,
    useSearchParams: () => new URLSearchParams(navigation.search),
  };
});
vi.mock('@shared/components/layout/WebAppShell', () => ({
  WebAppShell: ({ children }: { children: React.ReactNode }) => (
    <>
      <nav aria-label="App" />
      {children}
    </>
  ),
}));

const { AgiCodeSurface } = await import('./AgiCodeSurface');

const STARTING: AgiCodeState = { visible: false, status: 'starting', failure: null };
const SHOWN: AgiCodeState = { visible: true, status: 'ready', failure: null };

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
  size = { width: 900, height: 700 };
  navigation.search = '';
  host.show.mockResolvedValue(STARTING);
  host.hide.mockResolvedValue(STOPPED_AGI_CODE);
  host.openThread.mockResolvedValue(STARTING);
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
        left: 260,
        top: 40,
        right: 260 + size.width,
        bottom: 40 + size.height,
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
  it('asks the app for it in the place beside the sidebar, with the keyboard, and says it is starting', async () => {
    open();
    await waitFor(() =>
      expect(host.show).toHaveBeenCalledWith({ x: 260, y: 40, width: 900, height: 700 }, true),
    );
    expect(await screen.findByRole('heading', { name: 'Starting AGI Code' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('This can take a minute the first time.');
    expect(screen.getByRole('navigation', { name: 'App' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Earlier sessions' })).toHaveAttribute(
      'href',
      '/code?earlier=1',
    );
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
    await waitFor(() => expect(host.show).toHaveBeenCalled());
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
