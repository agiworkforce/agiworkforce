// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DirectoryActionConfirmation } from '@agiworkforce/ui';
import type { DirectoryAdapter } from '@agiworkforce/ui';

import { PluginsList } from '../components/PluginsList';

afterEach(cleanup);

describe('PluginsList own plugin', () => {
  it('offers Delete plugin in the row menu and asks first', async () => {
    const run = vi.fn(async () => undefined);
    const adapter: DirectoryAdapter = {
      sections: ['skills', 'connectors', 'plugins'],
      plugins: {
        entries: [{ id: 'entry-1', name: 'QA plugin', description: 'QA', deletable: true }],
      },
      loadSection: vi.fn(),
      deleteEntry: vi.fn(async () => {
        throw new DirectoryActionConfirmation('Delete QA plugin?', 'It is gone.', 'Delete', run);
      }),
    };
    render(
      <PluginsList
        adapter={adapter}
        filter="all"
        onFilterChange={vi.fn()}
        gates={{}}
        onOpenEntry={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'More actions for QA plugin' }));
    fireEvent.click(screen.getByText('Delete plugin'));
    expect(await screen.findByText('Delete QA plugin?')).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(adapter.deleteEntry).toHaveBeenCalledWith('plugins', 'entry-1');
  });
});
