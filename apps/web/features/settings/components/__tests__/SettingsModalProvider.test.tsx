import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/dynamic', () => ({
  default: () =>
    function SettingsStub({
      initialSection,
      sectionRequest,
    }: {
      initialSection: string;
      sectionRequest: number;
    }) {
      return (
        <div role="dialog" data-request={sectionRequest}>
          {initialSection}
        </div>
      );
    },
}));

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

  it('counts a repeated request for the same section as a new request', () => {
    render(
      <SettingsModalProvider>
        <Opener section="usage" />
      </SettingsModalProvider>,
    );
    const requestCount = () => Number(screen.getByRole('dialog').getAttribute('data-request'));

    act(() => screen.getByRole('button', { name: 'open' }).click());
    const first = requestCount();

    act(() => screen.getByRole('button', { name: 'open' }).click());
    expect(screen.getByRole('dialog')).toHaveTextContent('usage');
    expect(requestCount()).toBeGreaterThan(first);

    const beforeAddress = requestCount();
    act(() => {
      window.history.replaceState(null, '', '/chat#settings/usage');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(requestCount()).toBeGreaterThan(beforeAddress);
  });
});
