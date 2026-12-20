import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AgentShareResponse,
  AgentVersion,
  ManagedCloudAgent,
} from '@agiworkforce/cloud-contracts';

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import { AgentPublishPanel } from '../components/AgentPublishPanel';
import { useAgentRosterStore } from '../stores/agent-roster-store';
import { fakeApi, managedAgent } from './agent-test-api';

beforeEach(() => {
  toast.error.mockReset();
  toast.success.mockReset();
});

function renderPanel(api: ReturnType<typeof fakeApi>, onAgentChange = vi.fn()) {
  render(
    <AgentPublishPanel
      api={api}
      agent={managedAgent()}
      dirty={false}
      onAgentChange={onAgentChange}
      onVisibilityChange={vi.fn()}
      onRestored={vi.fn()}
    />,
  );
  return onAgentChange;
}

describe('AgentPublishPanel', () => {
  it('reports a published version separately from a failed history refresh', async () => {
    const versions = vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('offline'));
    const onAgentChange = renderPanel(fakeApi({ versions }));
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Published version 1.'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error.mock.calls[0]?.[0]).not.toMatch(/could not be published/i);
    expect(onAgentChange).toHaveBeenCalledTimes(1);
  });

  it('reports a failed publication as not published', async () => {
    const publish = vi.fn(async () => {
      throw new Error('offline');
    });
    renderPanel(fakeApi({ publish }));
    await userEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.success).not.toHaveBeenCalled();
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const VERSION_ONE: AgentVersion = {
  version: 1,
  note: null,
  publishedAt: '2026-10-20T00:00:00.000Z',
  publishedByName: null,
  config: managedAgent(),
};

function renderPublishedPanel(api: ReturnType<typeof fakeApi>) {
  const callbacks = { onAgentChange: vi.fn(), onVisibilityChange: vi.fn(), onRestored: vi.fn() };
  const { unmount } = render(
    <AgentPublishPanel
      api={api}
      agent={managedAgent({ publishedVersion: 1, hasUnpublishedChanges: true })}
      dirty={false}
      {...callbacks}
    />,
  );
  return { ...callbacks, unmount };
}

describe('AgentPublishPanel across an account change', () => {
  beforeEach(() => {
    useAgentRosterStore.getState().reset();
  });

  it('drops a publish that answers after the account changed', async () => {
    const published = deferred<ManagedCloudAgent>();
    const api = fakeApi({ publish: vi.fn(() => published.promise) });
    const { onAgentChange } = renderPublishedPanel(api);
    const button = await screen.findByRole('button', { name: 'Publish changes' });
    await waitFor(() => expect(api.versions).toHaveBeenCalledTimes(1));
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-busy', 'true');

    act(() => useAgentRosterStore.getState().reset());
    await act(async () =>
      published.resolve(managedAgent({ publishedVersion: 2, hasUnpublishedChanges: false })),
    );

    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'false'));
    expect(toast.success).not.toHaveBeenCalled();
    expect(onAgentChange).not.toHaveBeenCalled();
    expect(api.versions).toHaveBeenCalledTimes(1);
  });

  it('drops a sharing save that answers after the account changed, and shows it without one', async () => {
    for (const changeAccount of [true, false]) {
      toast.success.mockReset();
      const saved = deferred<AgentShareResponse>();
      const api = fakeApi({ updateShare: vi.fn(() => saved.promise) });
      const { onVisibilityChange, unmount } = renderPublishedPanel(api);
      await userEvent.click(await screen.findByLabelText(/Everyone in the workspace/));
      const button = screen.getByRole('button', { name: 'Save sharing' });
      await userEvent.click(button);
      expect(button).toHaveAttribute('aria-busy', 'true');

      if (changeAccount) act(() => useAgentRosterStore.getState().reset());
      await act(async () =>
        saved.resolve({ visibility: 'workspace', workspaceName: 'Acme', members: [] }),
      );

      await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'false'));
      if (changeAccount) {
        expect(toast.success).not.toHaveBeenCalled();
        expect(onVisibilityChange).not.toHaveBeenCalled();
      } else {
        expect(toast.success).toHaveBeenCalledWith('Sharing saved.');
        expect(onVisibilityChange).toHaveBeenCalledWith(managedAgent().id, 'workspace');
      }
      unmount();
    }
  });

  it('drops a restore that answers after the account changed, and shows it without one', async () => {
    for (const changeAccount of [true, false]) {
      toast.success.mockReset();
      const restored = deferred<ManagedCloudAgent>();
      const api = fakeApi({
        versions: vi.fn(async () => [VERSION_ONE]),
        restore: vi.fn(() => restored.promise),
      });
      const { onRestored, unmount } = renderPublishedPanel(api);
      await userEvent.click(await screen.findByRole('button', { name: 'Restore version 1' }));
      const dialog = await screen.findByRole('alertdialog');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Restore version' }));
      await waitFor(() => expect(api.restore).toHaveBeenCalledTimes(1));

      if (changeAccount) act(() => useAgentRosterStore.getState().reset());
      await act(async () => restored.resolve(managedAgent()));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      if (changeAccount) {
        expect(toast.success).not.toHaveBeenCalled();
        expect(onRestored).not.toHaveBeenCalled();
      } else {
        expect(toast.success).toHaveBeenCalledWith('Restored version 1 into your draft.');
        expect(onRestored).toHaveBeenCalledTimes(1);
      }
      unmount();
    }
  });
});
