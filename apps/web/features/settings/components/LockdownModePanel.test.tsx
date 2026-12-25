import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const preferences = vi.hoisted(() => ({
  fetchPreferenceNamespace: vi.fn(),
  savePreferenceNamespace: vi.fn(),
}));

vi.mock('@/app/settings/_lib/preferences-client', () => preferences);

import { LockdownModePanel } from './LockdownModePanel';

describe('LockdownModePanel', () => {
  beforeEach(() => {
    preferences.fetchPreferenceNamespace.mockReset();
    preferences.savePreferenceNamespace.mockReset();
  });

  it('takes no press before the saved value is known', async () => {
    preferences.fetchPreferenceNamespace.mockReturnValue(new Promise(() => undefined));

    render(<LockdownModePanel />);
    const toggle = screen.getByRole('switch', { name: 'Lockdown mode' });

    expect(toggle).toBeDisabled();
    await userEvent.click(toggle);
    expect(preferences.savePreferenceNamespace).not.toHaveBeenCalled();
  });

  it('can load the saved value again after it failed', async () => {
    preferences.fetchPreferenceNamespace
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ enabled: true });

    render(<LockdownModePanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Lockdown mode' })).toBeChecked(),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
