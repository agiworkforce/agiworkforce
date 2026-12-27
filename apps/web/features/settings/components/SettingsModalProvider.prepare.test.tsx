import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const code = vi.hoisted(() => ({ asked: false }));

vi.mock('./WebSettingsModal', () => {
  code.asked = true;
  return { SETTINGS_CONNECTORS: {}, WebSettingsModal: () => <p>Loaded settings</p> };
});

import { SettingsModalProvider, useSettingsModal } from './SettingsModalProvider';

function Menu() {
  const { openSettings, prepareSettings } = useSettingsModal();
  return (
    <>
      <button type="button" onClick={prepareSettings}>
        Open menu
      </button>
      <button type="button" onClick={() => openSettings()}>
        Settings
      </button>
    </>
  );
}

it('fetches its code when a menu that offers Settings opens, and then opens at the press', async () => {
  render(
    <SettingsModalProvider>
      <Menu />
    </SettingsModalProvider>,
  );
  expect(code.asked).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
  await vi.waitFor(() => expect(code.asked).toBe(true));
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  expect(screen.queryByText('Loaded settings')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  expect(screen.getByText('Loaded settings')).toBeInTheDocument();
});
