import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Stands in for the dialog the way the real one behaves: it shows the requested
// section when a request arrives, the user can move to another entry, and it
// reports the section on screen.
vi.mock('next/dynamic', async () => {
  const { useEffect, useState } = await import('react');
  return {
    default: () =>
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

import { useEffect } from 'react';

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
});
