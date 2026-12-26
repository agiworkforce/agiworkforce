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
  return { WebSettingsModal: () => <div data-testid="web-settings-modal" /> };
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

  await user.click(screen.getByRole('button', { name: 'Open settings' }));
  await screen.findByRole('dialog', { name: 'Settings' });
  await act(async () => chunk.arrive());

  expect(await screen.findByTestId('web-settings-modal')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
});
