import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ManagedCloudAgent } from '@agiworkforce/cloud-contracts';

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

import { AgentManagePanel } from '../components/AgentManagePanel';
import { useAgentRosterStore } from '../stores/agent-roster-store';
import { fakeApi, managedAgent } from './agent-test-api';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const MEMBER = { userId: 'user-b', name: 'Priya Shah', email: null, hasAccess: true };

function renderPanel(api: ReturnType<typeof fakeApi>) {
  const callbacks = { onAgentChange: vi.fn(), onDeleted: vi.fn(), onTransferred: vi.fn() };
  const { unmount } = render(<AgentManagePanel api={api} agent={managedAgent()} {...callbacks} />);
  return { ...callbacks, unmount };
}

const createObjectURL = vi.fn(() => 'blob:agent');

beforeEach(() => {
  toast.error.mockReset();
  toast.success.mockReset();
  createObjectURL.mockClear();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
  useAgentRosterStore.getState().reset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AgentManagePanel across an account change', () => {
  it('drops a status change that answers after the account changed, and applies it without one', async () => {
    for (const changeAccount of [true, false]) {
      const changed = deferred<ManagedCloudAgent>();
      const api = fakeApi({ setStatus: vi.fn(() => changed.promise) });
      const { onAgentChange, unmount } = renderPanel(api);
      const pause = screen.getByRole('button', { name: 'Pause' });
      await userEvent.click(pause);
      expect(pause).toBeDisabled();

      if (changeAccount) act(() => useAgentRosterStore.getState().reset());
      const paused = managedAgent({ status: 'paused' });
      await act(async () => changed.resolve(paused));

      await waitFor(() => expect(pause).toBeEnabled());
      if (changeAccount) {
        expect(onAgentChange).not.toHaveBeenCalled();
      } else {
        expect(onAgentChange).toHaveBeenCalledTimes(1);
        expect(onAgentChange).toHaveBeenCalledWith(paused);
      }
      unmount();
    }
  });

  it('drops a transfer that answers after the account changed, and reports it without one', async () => {
    for (const changeAccount of [true, false]) {
      toast.success.mockReset();
      const transferred = deferred<undefined>();
      const api = fakeApi({
        share: vi.fn(async () => ({
          visibility: 'workspace' as const,
          workspaceName: 'Acme',
          members: [MEMBER],
        })),
        transfer: vi.fn(() => transferred.promise),
      });
      const { onTransferred, unmount } = renderPanel(api);
      await userEvent.selectOptions(
        await screen.findByLabelText('Transfer ownership'),
        MEMBER.userId,
      );
      await userEvent.click(screen.getByRole('button', { name: 'Transfer' }));
      const dialog = await screen.findByRole('alertdialog');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Transfer ownership' }));
      await waitFor(() => expect(api.transfer).toHaveBeenCalledTimes(1));

      if (changeAccount) act(() => useAgentRosterStore.getState().reset());
      await act(async () => transferred.resolve(undefined));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      if (changeAccount) {
        expect(toast.success).not.toHaveBeenCalled();
        expect(onTransferred).not.toHaveBeenCalled();
      } else {
        expect(toast.success).toHaveBeenCalledWith(
          `${MEMBER.name} now owns ${managedAgent().name}.`,
        );
        expect(onTransferred).toHaveBeenCalledTimes(1);
      }
      unmount();
    }
  });

  it('drops a delete that answers after the account changed, and reports it without one', async () => {
    for (const changeAccount of [true, false]) {
      toast.success.mockReset();
      const removed = deferred<undefined>();
      const api = fakeApi({ remove: vi.fn(() => removed.promise) });
      const { onDeleted, unmount } = renderPanel(api);
      await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
      const dialog = await screen.findByRole('alertdialog');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Delete agent' }));
      await waitFor(() => expect(api.remove).toHaveBeenCalledTimes(1));

      if (changeAccount) act(() => useAgentRosterStore.getState().reset());
      await act(async () => removed.resolve(undefined));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      if (changeAccount) {
        expect(toast.success).not.toHaveBeenCalled();
        expect(onDeleted).not.toHaveBeenCalled();
      } else {
        expect(toast.success).toHaveBeenCalledWith(`Deleted ${managedAgent().name}.`);
        expect(onDeleted).toHaveBeenCalledTimes(1);
      }
      unmount();
    }
  });

  it('drops an export that answers after the account changed, and downloads it without one', async () => {
    for (const changeAccount of [true, false]) {
      createObjectURL.mockClear();
      const exported = deferred<string>();
      const api = fakeApi({ exportMarkdown: vi.fn(() => exported.promise) });
      const { unmount } = renderPanel(api);
      const button = screen.getByRole('button', { name: 'Export as Claude Code agent' });
      await userEvent.click(button);
      expect(button).toHaveAttribute('aria-busy', 'true');

      if (changeAccount) act(() => useAgentRosterStore.getState().reset());
      await act(async () => exported.resolve('---\nname: x\n---\n'));

      await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'false'));
      expect(createObjectURL).toHaveBeenCalledTimes(changeAccount ? 0 : 1);
      unmount();
    }
  });
});
