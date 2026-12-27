import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Stands in for the dialog the way the real one behaves: it shows the requested
// section when a request arrives, the user can move to another entry, and it
// reports the section on screen.
vi.mock('@shared/components/OnDemand', async () => {
  const { useEffect, useState } = await import('react');
  return {
    onDemand: () =>
      function SettingsStub({
        initialSection,
        sectionRequest,
        onSectionShown,
      }: {
        initialSection: string;
        sectionRequest: number;
        onSectionShown?: (section: string | null) => void;
      }) {
        const [shown, setShown] = useState(initialSection);
        useEffect(() => setShown(initialSection), [initialSection, sectionRequest]);
        useEffect(() => onSectionShown?.(shown), [onSectionShown, shown]);
        useEffect(() => () => onSectionShown?.(null), [onSectionShown]);
        return (
          <div role="dialog" data-request={sectionRequest}>
            <span data-testid="shown">{shown}</span>
            <button type="button" onClick={() => setShown('account')}>
              move to account
            </button>
          </div>
        );
      },
  };
});

import { HOST_OPEN_SETTINGS_EVENT, HOST_SETTINGS_HASH } from '@agiworkforce/local-runtime-contract';
import { type ReactNode, useEffect, useState } from 'react';

import { noteRouterMove } from '@shared/lib/router-move';
import { SettingsModalProvider, useSettingsModal } from '../SettingsModalProvider';

function Opener({ section }: { section: string }) {
  const { openSettings, closeSettings } = useSettingsModal();
  return (
    <>
      <button type="button" onClick={() => openSettings(section)}>
        open
      </button>
      <button type="button" onClick={closeSettings}>
        close
      </button>
    </>
  );
}

const requests: { open: ((section: string) => void) | null } = { open: null };
function Requests() {
  requests.open = useSettingsModal().openSettings;
  return null;
}

const later: { show: (() => void) | null } = { show: null };
function Later({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false);
  later.show = () => setShown(true);
  return shown ? children : null;
}

beforeEach(() => {
  window.history.replaceState(null, '', '/chat');
});

describe('SettingsModalProvider', () => {
  it('names the open section in the URL so a reload or a shared link returns to it', () => {
    render(
      <SettingsModalProvider>
        <Opener section="usage" />
      </SettingsModalProvider>,
    );

    act(() => screen.getByRole('button', { name: 'open' }).click());

    expect(window.location.pathname).toBe('/chat');
    expect(window.location.hash).toBe('#settings/usage');
    expect(screen.getByRole('dialog')).toHaveTextContent('usage');

    act(() => screen.getByRole('button', { name: 'close' }).click());

    expect(window.location.hash).toBe('');
  });

  it('opens over the page when the desktop app changes its address, and closes onto the same page', () => {
    window.history.replaceState(null, '', '/chat/one');
    render(
      <SettingsModalProvider>
        <Opener section="usage" />
      </SettingsModalProvider>,
    );

    act(() => {
      window.history.replaceState(null, '', `/chat/one${HOST_SETTINGS_HASH}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByRole('dialog')).toHaveTextContent('general');

    act(() => screen.getByRole('button', { name: 'close' }).click());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.pathname + window.location.hash).toBe('/chat/one');
  });

  it('opens the section a URL names', () => {
    window.history.replaceState(null, '', '/chat#settings/billing');

    render(
      <SettingsModalProvider>
        <Opener section="usage" />
      </SettingsModalProvider>,
    );

    expect(screen.getByRole('dialog')).toHaveTextContent('billing');
  });

  it('follows a repeated request for a section once the user has moved to another entry', () => {
    render(
      <SettingsModalProvider>
        <Opener section="usage" />
      </SettingsModalProvider>,
    );
    const requestCount = () => Number(screen.getByRole('dialog').getAttribute('data-request'));

    act(() => screen.getByRole('button', { name: 'open' }).click());
    expect(screen.getByTestId('shown')).toHaveTextContent('usage');
    const first = requestCount();

    act(() => screen.getByRole('button', { name: 'move to account' }).click());
    expect(screen.getByTestId('shown')).toHaveTextContent('account');

    act(() => screen.getByRole('button', { name: 'open' }).click());
    expect(screen.getByTestId('shown')).toHaveTextContent('usage');
    expect(requestCount()).toBeGreaterThan(first);

    act(() => screen.getByRole('button', { name: 'move to account' }).click());
    const beforeAddress = requestCount();
    act(() => {
      window.history.replaceState(null, '', '/chat#settings/usage');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.getByTestId('shown')).toHaveTextContent('usage');
    expect(requestCount()).toBeGreaterThan(beforeAddress);
  });

  it('does not count a request or a hashchange naming the section already shown', () => {
    render(
      <SettingsModalProvider>
        <Opener section="usage" />
      </SettingsModalProvider>,
    );
    const requestCount = () => Number(screen.getByRole('dialog').getAttribute('data-request'));

    act(() => screen.getByRole('button', { name: 'open' }).click());
    const shownOnce = requestCount();

    act(() => screen.getByRole('button', { name: 'open' }).click());
    act(() => {
      window.history.replaceState(null, '', '/chat#settings/usage');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(requestCount()).toBe(shownOnce);
    expect(screen.getByTestId('shown')).toHaveTextContent('usage');
  });

  it('ends on the last of two requests made at once, even when it names the section shown', () => {
    render(
      <SettingsModalProvider>
        <Requests />
      </SettingsModalProvider>,
    );

    act(() => requests.open!('usage'));
    expect(screen.getByTestId('shown')).toHaveTextContent('usage');

    act(() => {
      requests.open!('billing');
      requests.open!('usage');
    });

    expect(screen.getByTestId('shown')).toHaveTextContent('usage');
    expect(window.location.hash).toBe('#settings/usage');
  });

  it('ends on the last of two requests one effect makes, even when it names the section shown', () => {
    function RequestsTwice() {
      const { openSettings } = useSettingsModal();
      useEffect(() => {
        openSettings('billing');
        openSettings('usage');
      }, [openSettings]);
      return null;
    }

    render(
      <SettingsModalProvider>
        <Requests />
        <Later>
          <RequestsTwice />
        </Later>
      </SettingsModalProvider>,
    );

    act(() => requests.open!('usage'));
    expect(screen.getByTestId('shown')).toHaveTextContent('usage');

    act(() => later.show!());

    expect(screen.getByTestId('shown')).toHaveTextContent('usage');
    expect(window.location.hash).toBe('#settings/usage');
  });

  it('follows a request for the section shown that arrives after another request was rendered but before the dialog showed it', () => {
    const seen: { shown?: string | null; request?: string | null } = {};
    // Mounted in the same render that hands the dialog the request for billing,
    // and placed before it, so its effect runs while the dialog still shows usage.
    function RequestsUsage() {
      const { openSettings } = useSettingsModal();
      useEffect(() => {
        seen.shown = screen.getByTestId('shown').textContent;
        seen.request = screen.getByRole('dialog').getAttribute('data-request');
        openSettings('usage');
      }, [openSettings]);
      return null;
    }

    render(
      <SettingsModalProvider>
        <Requests />
        <Later>
          <RequestsUsage />
        </Later>
      </SettingsModalProvider>,
    );

    act(() => requests.open!('usage'));
    const usageRequest = screen.getByRole('dialog').getAttribute('data-request');

    act(() => {
      requests.open!('billing');
      later.show!();
    });

    expect(seen.shown).toBe('usage');
    expect(seen.request).not.toBe(usageRequest);
    expect(screen.getByTestId('shown')).toHaveTextContent('usage');
    expect(window.location.hash).toBe('#settings/usage');
  });

  it('settles when a caller opens Settings from an effect that runs on every render', () => {
    const renders = { count: 0 };
    // The chat page opens a section named in its query from an effect; with a
    // router whose values change on every render, that effect runs each time
    // the provider renders. A request that re-rendered for the section already
    // shown looped here; the cap fails the test at once instead of exhausting
    // memory.
    function EveryRenderOpener() {
      const { openSettings } = useSettingsModal();
      renders.count += 1;
      if (renders.count > 50) throw new Error('Settings re-rendered without end');
      useEffect(() => {
        openSettings('appearance');
      });
      return null;
    }

    render(
      <SettingsModalProvider>
        <EveryRenderOpener />
      </SettingsModalProvider>,
    );

    expect(screen.getByTestId('shown')).toHaveTextContent('appearance');
    expect(renders.count).toBeLessThan(10);
  });

  it('settles when a caller opens the entry the user moved to from an effect that runs on every render', () => {
    const renders = { count: 0 };
    function EveryRenderOpener() {
      const { openSettings } = useSettingsModal();
      renders.count += 1;
      if (renders.count > 50) throw new Error('Settings re-rendered without end');
      useEffect(() => {
        openSettings('account');
      });
      return null;
    }

    render(
      <SettingsModalProvider>
        <Requests />
        <Later>
          <EveryRenderOpener />
        </Later>
      </SettingsModalProvider>,
    );
    act(() => requests.open!('usage'));
    act(() => screen.getByRole('button', { name: 'move to account' }).click());
    const before = Number(screen.getByRole('dialog').getAttribute('data-request'));

    act(() => later.show!());

    expect(screen.getByTestId('shown')).toHaveTextContent('account');
    expect(Number(screen.getByRole('dialog').getAttribute('data-request'))).toBe(before + 1);
    expect(renders.count).toBeLessThan(10);
  });
});

/**
 * A click on a link, as the router carries it out: the address changes once the
 * page has arrived, and any `history.replaceState` until then ends the move
 * (`ACTION_RESTORE` in next/dist/client/components/app-router-instance.js).
 */
function clickLink(href: string, arrivesAfterMs: number): void {
  noteRouterMove(href);
  const write = window.history.replaceState.bind(window.history);
  const arrival = setTimeout(() => {
    vi.mocked(window.history.replaceState).mockRestore();
    window.history.pushState(null, '', href);
  }, arrivesAfterMs);
  vi.spyOn(window.history, 'replaceState').mockImplementation((state, unused, url) => {
    clearTimeout(arrival);
    write(state, unused, url);
  });
}

describe('Settings asked for while the router opens another page', () => {
  const address = () => window.location.pathname + window.location.hash;
  const pressInApp = () => {
    const event = new Event(HOST_OPEN_SETTINGS_EVENT, { cancelable: true });
    act(() => void window.dispatchEvent(event));
    return event.defaultPrevented;
  };
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each([
    ['in the desktop app', pressInApp],
    ['in the page', () => act(() => screen.getByRole('button', { name: 'open' }).click())],
  ])('opens at once and lets that page arrive, pressed %s', (_where, press) => {
    render(
      <SettingsModalProvider>
        <Opener section="general" />
      </SettingsModalProvider>,
    );
    clickLink('/chat/projects', 400);
    press();
    expect(screen.getByRole('dialog')).toHaveTextContent('general');
    expect(address()).toBe('/chat');

    wait(600);
    expect(address()).toBe('/chat/projects#settings/general');
    expect(screen.getByRole('dialog')).toHaveTextContent('general');
  });

  it('lets that page arrive also when Settings closes before it does', () => {
    render(
      <SettingsModalProvider>
        <Opener section="usage" />
      </SettingsModalProvider>,
    );
    clickLink('/chat/projects', 400);
    act(() => screen.getByRole('button', { name: 'open' }).click());
    act(() => screen.getByRole('button', { name: 'close' }).click());

    wait(600);
    expect(address()).toBe('/chat/projects');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('stays open on a page that brings a provider of its own', () => {
    const before = render(
      <SettingsModalProvider>
        <Opener section="usage" />
      </SettingsModalProvider>,
    );
    clickLink('/tasks', 400);
    act(() => screen.getByRole('button', { name: 'open' }).click());
    wait(400);
    before.unmount();
    render(
      <SettingsModalProvider>
        <Opener section="general" />
      </SettingsModalProvider>,
    );

    expect(screen.getByRole('dialog')).toHaveTextContent('usage');
    wait(200);
    expect(address()).toBe('/tasks#settings/usage');
  });

  it('writes the address of a page the router gave up on', () => {
    render(
      <SettingsModalProvider>
        <Opener section="usage" />
      </SettingsModalProvider>,
    );
    noteRouterMove('/chat/projects');
    act(() => screen.getByRole('button', { name: 'open' }).click());
    expect(address()).toBe('/chat');
    wait(31_000);
    expect(address()).toBe('/chat#settings/usage');
  });

  it('answers the desktop app at once, and leaves open Settings on the section it shows', () => {
    render(
      <SettingsModalProvider>
        <Opener section="usage" />
      </SettingsModalProvider>,
    );
    act(() => screen.getByRole('button', { name: 'open' }).click());
    expect(pressInApp()).toBe(true);
    expect(screen.getByRole('dialog')).toHaveTextContent('usage');
  });
});
