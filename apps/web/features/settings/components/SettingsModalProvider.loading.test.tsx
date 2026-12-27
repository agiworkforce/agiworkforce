import { Gauge } from 'lucide-react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

const chunk = vi.hoisted(() => {
  let arrive: () => void = () => undefined;
  const arrived = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  return { arrived, arrive: () => arrive() };
});

vi.mock('./WebSettingsModal', async () => {
  await chunk.arrived;
  const { SettingsModal } = await import('@agiworkforce/ui');
  return {
    SETTINGS_CONNECTORS: {},
    WebSettingsModal: ({
      open,
      onClose,
      disableAnimation,
    }: {
      open: boolean;
      onClose: () => void;
      disableAnimation: boolean;
    }) => (
      <SettingsModal
        open={open}
        onClose={onClose}
        disableAnimation={disableAnimation}
        activeSection="usage"
        onSectionChange={() => undefined}
        sectionContent={{ usage: <p>Loaded usage</p> }}
        navGroups={[{ items: [{ key: 'usage', label: 'Usage', icon: Gauge }] }]}
      />
    ),
  };
});

import { SettingsModalProvider, useSettingsModal } from './SettingsModalProvider';

function OpenButton() {
  const { openSettings } = useSettingsModal();
  return (
    <button type="button" onClick={() => openSettings('usage')}>
      Open settings
    </button>
  );
}

function focused(): HTMLElement | null {
  return document.activeElement instanceof HTMLElement ? document.activeElement : null;
}

const OPENING_MOVEMENT = 'data-[state=open]:animate-in';

afterEach(() => window.history.replaceState(null, '', window.location.pathname));

it('shows a settings window that can be closed until its code has arrived', async () => {
  const user = userEvent.setup();
  render(
    <SettingsModalProvider>
      <OpenButton />
    </SettingsModalProvider>,
  );

  await user.click(screen.getByRole('button', { name: 'Open settings' }));
  const waiting = await screen.findByRole('dialog', { name: 'Settings' });
  expect(within(waiting).getByRole('status')).toBeInTheDocument();

  await user.click(within(waiting).getByRole('button', { name: 'Close settings' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Open settings' })).toHaveFocus());

  await user.click(screen.getByRole('button', { name: 'Open settings' }));
  await screen.findByRole('dialog', { name: 'Settings' });
  await act(async () => chunk.arrive());

  expect(await screen.findByText('Loaded usage')).toBeInTheDocument();
  const loaded = screen.getByRole('dialog', { name: 'Settings' });
  await waitFor(() => expect(loaded).toContainElement(focused()));
  expect(loaded).not.toHaveClass(OPENING_MOVEMENT);

  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(screen.getByRole('button', { name: 'Open settings' })).toHaveFocus());
});

it('gives focus back to the button when the code is already there', async () => {
  const user = userEvent.setup();
  render(
    <SettingsModalProvider>
      <OpenButton />
    </SettingsModalProvider>,
  );
  const opener = screen.getByRole('button', { name: 'Open settings' });

  await user.click(opener);
  const loaded = await screen.findByRole('dialog', { name: 'Settings' });
  await waitFor(() => expect(loaded).toContainElement(focused()));
  expect(loaded).toHaveClass(OPENING_MOVEMENT);

  await user.keyboard('{Escape}');
  await waitFor(() => expect(opener).toHaveFocus());
});
