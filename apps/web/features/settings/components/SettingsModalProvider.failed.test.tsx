import { act, render, screen, waitFor } from '@testing-library/react';
import { HOST_SETTINGS_HASH } from '@agiworkforce/local-runtime-contract';
import { toast } from 'sonner';
import { expect, it, vi } from 'vitest';

vi.mock('./WebSettingsModal', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

import { SettingsModalProvider } from './SettingsModalProvider';

it('gives the desktop app its address back when the code of Settings cannot be fetched', async () => {
  const told = vi.spyOn(toast, 'error');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  window.history.replaceState(null, '', '/chat/one?view=files');
  render(<SettingsModalProvider>the chat</SettingsModalProvider>);

  act(() => {
    window.history.replaceState(null, '', `/chat/one?view=files${HOST_SETTINGS_HASH}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });

  await waitFor(() => expect(told).toHaveBeenCalledTimes(1));
  expect(window.location.pathname + window.location.search + window.location.hash).toBe(
    '/chat/one?view=files',
  );
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('the chat')).toBeInTheDocument();
});
