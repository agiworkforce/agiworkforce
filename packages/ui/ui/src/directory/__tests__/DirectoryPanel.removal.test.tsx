import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DirectoryActionConfirmation } from '../action-notice';
import { DirectoryPanel } from '../DirectoryPanel';
import type { DirectoryAdapter, DirectoryDetail } from '../types';

afterEach(cleanup);

const SKILL: DirectoryDetail = {
  kind: 'skill',
  id: 'qa-skill',
  name: 'Qa skill',
  description: 'QA',
  files: [{ path: 'SKILL.md', content: 'QA' }],
  installed: true,
  editable: true,
};

const PLUGIN: DirectoryDetail = {
  kind: 'plugin',
  id: 'entry-1',
  name: 'QA plugin',
  description: 'QA',
  examplePrompts: [],
  deletable: true,
};

describe('DirectoryPanel deleting your own', () => {
  it('goes back to where a skill was opened from once it is deleted', async () => {
    const onOpenEntryChange = vi.fn();
    const adapter: DirectoryAdapter = {
      sections: ['skills'],
      skills: { installable: true, entries: [] },
      loadDetail: () => Promise.resolve(SKILL),
      openSettings: vi.fn(),
      deleteEntry: vi.fn(async () => undefined),
    };
    render(
      <DirectoryPanel
        section="skills"
        adapter={adapter}
        openEntryId="qa-skill"
        onOpenEntryChange={onOpenEntryChange}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Delete skill' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(onOpenEntryChange).toHaveBeenLastCalledWith(null));
  });

  it('deletes a plugin only after its question, then closes its page', async () => {
    const run = vi.fn(async () => undefined);
    const onOpenEntryChange = vi.fn();
    const adapter: DirectoryAdapter = {
      sections: ['plugins'],
      plugins: { installable: true, entries: [] },
      loadDetail: () => Promise.resolve(PLUGIN),
      deleteEntry: vi.fn(async () => {
        throw new DirectoryActionConfirmation('Delete QA plugin?', 'It is gone.', 'Delete', run);
      }),
    };
    render(
      <DirectoryPanel
        section="plugins"
        adapter={adapter}
        openEntryId="entry-1"
        onOpenEntryChange={onOpenEntryChange}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Delete plugin' }));
    expect(await screen.findByText('Delete QA plugin?')).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onOpenEntryChange).toHaveBeenLastCalledWith(null));
  });

  it('removes a marketplace from the catalogue, naming the plugins that go', async () => {
    const removeMarketplace = vi.fn(async () => undefined);
    const adapter: DirectoryAdapter = {
      sections: ['plugins'],
      plugins: {
        installable: true,
        entries: [],
        sortOptions: ['name'],
        sources: [
          {
            id: 'source-1',
            label: 'Acme tools',
            refreshable: true,
            pluginNames: ['Release notes', 'Triage'],
          },
        ],
      },
      removeMarketplace,
    };
    render(<DirectoryPanel section="plugins" adapter={adapter} />);

    fireEvent.click(screen.getByRole('tab', { name: 'Acme tools' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove marketplace' }));
    expect(await screen.findByText(/leave the directory: Release notes, Triage\./)).toBeTruthy();
    expect(removeMarketplace).not.toHaveBeenCalled();
    const confirms = screen.getAllByRole('button', { name: 'Remove marketplace' });
    fireEvent.click(confirms[confirms.length - 1]!);

    await waitFor(() => expect(removeMarketplace).toHaveBeenCalledWith('source-1'));
  });
});
