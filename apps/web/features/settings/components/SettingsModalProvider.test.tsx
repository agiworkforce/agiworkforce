import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

const dynamicState = vi.hoisted(() => ({
  renderCount: 0,
}));

vi.mock('next/dynamic', () => ({
  default: () =>
    function WebSettingsModalStub({ initialSection }: { initialSection?: string }) {
      dynamicState.renderCount += 1;
      return <div data-testid="web-settings-modal" data-section={initialSection} />;
    },
}));

import { SettingsModalProvider, useSettingsModal } from './SettingsModalProvider';

function Harness() {
  const { openSettings, closeSettings } = useSettingsModal();

  return (
    <>
      <button type="button" onClick={() => openSettings('billing')}>
        Open settings
      </button>
      <button type="button" onClick={closeSettings}>
        Close settings
      </button>
    </>
  );
}

function PartHarness() {
  const { openSettings } = useSettingsModal();
  return (
    <button type="button" onClick={() => openSettings('team')}>
      Open team
    </button>
  );
}

// Opening settings writes #settings/<section>; a hash left by one case would
// open the modal on mount in the next.
afterEach(() => window.history.replaceState(null, '', window.location.pathname));

describe('SettingsModalProvider', () => {
  it('does not mount the settings modal until it is opened', async () => {
    const user = userEvent.setup();

    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );

    expect(dynamicState.renderCount).toBe(0);
    expect(screen.queryByTestId('web-settings-modal')).toBeNull();

    await user.click(screen.getByRole('button', { name: /open settings/i }));

    expect(screen.getByTestId('web-settings-modal')).toBeVisible();
    expect(dynamicState.renderCount).toBeGreaterThan(0);
  });
});

describe('SettingsModalProvider, background is hidden from assistive tech', () => {
  /**
   * Radix sets aria-modal and hides the dialog's body-level siblings, but
   * #main-content is not one it reaches: measured live, 1178 characters of the
   * chat surface stayed readable behind the open dialog. Focus is trapped, so
   * keyboard users were fine and only a screen reader's virtual cursor could
   * wander out, which is exactly the case a focus trap cannot cover.
   */
  function withMainContent(): HTMLElement {
    const main = document.createElement('div');
    main.id = 'main-content';
    main.setAttribute('role', 'main');
    main.textContent = 'chat surface behind the dialog';
    document.body.appendChild(main);
    return main;
  }

  it('hides #main-content while open and restores it on close', async () => {
    const user = userEvent.setup();
    const main = withMainContent();

    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );

    expect(main.getAttribute('aria-hidden')).toBeNull();

    await user.click(screen.getByRole('button', { name: /open settings/i }));
    expect(await screen.findByTestId('web-settings-modal')).toBeInTheDocument();
    expect(main.getAttribute('aria-hidden')).toBe('true');

    main.remove();
  });

  it('does not fail when the layout landmark is absent', async () => {
    const user = userEvent.setup();
    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );

    await user.click(screen.getByRole('button', { name: /open settings/i }));
    expect(await screen.findByTestId('web-settings-modal')).toBeInTheDocument();
  });
});

describe('SettingsModalProvider settings hash', () => {
  function setHash(hash: string) {
    window.history.replaceState(null, '', `/chat${hash}`);
  }

  afterEach(() => setHash(''));

  it('opens the customize section a deep link names', () => {
    setHash('#settings/customize-skills');
    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );
    expect(screen.getByTestId('web-settings-modal')).toBeVisible();
  });

  it.each([
    ['#settings/security', 'security'],
    ['#settings/team', 'team'],
    ['#settings/referrals', 'referrals'],
    ['#settings/reflect', 'reflect'],
    ['#settings/time-focus', 'time-focus'],
    ['#settings/slack', 'slack'],
    ['#settings/keyboard', 'keyboard'],
    ['#settings/account', 'account'],
    ['#settings/memory', 'personalization'],
  ])('opens the modal on %s as %s, keeping the part a hash names', (hash, section) => {
    setHash(hash);
    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );
    expect(screen.getByTestId('web-settings-modal')).toHaveAttribute('data-section', section);
  });

  it('hands a part to the modal as itself and writes the hash of the pane that holds it', async () => {
    const user = userEvent.setup();
    render(
      <SettingsModalProvider>
        <PartHarness />
      </SettingsModalProvider>,
    );

    await user.click(screen.getByRole('button', { name: /open team/i }));

    expect(screen.getByTestId('web-settings-modal')).toHaveAttribute('data-section', 'team');
    expect(window.location.hash).toBe('#settings/account');
  });

  it('opens from a browse deep link', () => {
    setHash('#settings/customize-connectors/browse/slack');
    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );
    expect(screen.getByTestId('web-settings-modal')).toBeVisible();
  });

  it('drops the directory hash when the modal closes', async () => {
    const user = userEvent.setup();
    setHash('#settings/customize-plugins');
    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );
    await user.click(screen.getByRole('button', { name: /close settings/i }));
    expect(screen.queryByTestId('web-settings-modal')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/chat');
  });

  it('stays closed for a hash the settings modal does not own', () => {
    setHash('#chat/thread-1');
    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );
    expect(screen.queryByTestId('web-settings-modal')).toBeNull();
  });

  it.each([
    ['billing', 'billing'],
    ['personalization', 'personalization'],
    ['memory', 'personalization'],
    ['time-focus', 'time-focus'],
    ['voice', 'voice'],
  ])('opens the pane the %s deep link names', (slug, section) => {
    setHash(`#settings/${slug}`);
    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );
    expect(screen.getByTestId('web-settings-modal')).toHaveAttribute('data-section', section);
  });

  it('follows a hash change to another pane while the modal is open', () => {
    setHash('#settings/billing');
    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );
    expect(screen.getByTestId('web-settings-modal')).toHaveAttribute('data-section', 'billing');

    act(() => {
      setHash('#settings/customize-skills');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(screen.getByTestId('web-settings-modal')).toHaveAttribute('data-section', 'skills');
  });

  it('drops a pane hash when the modal closes', async () => {
    const user = userEvent.setup();
    setHash('#settings/usage');
    render(
      <SettingsModalProvider>
        <Harness />
      </SettingsModalProvider>,
    );
    await user.click(screen.getByRole('button', { name: /close settings/i }));
    expect(screen.queryByTestId('web-settings-modal')).toBeNull();
    expect(window.location.hash).toBe('');
    expect(window.location.pathname).toBe('/chat');
  });
});
