import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MANAGED_CLOUD_ORGANIZATION_HEADER,
  MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
  MANAGED_CLOUD_WORKSPACES_PATH,
} from '@agiworkforce/cloud-contracts';

import {
  createCloudMemoryFixture,
  getCloudMemoryFixtureSession,
} from '@/features/memory/__tests__/CloudMemoryFixture';

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  useSessionSnapshot: () => getCloudMemoryFixtureSession,
  useReadonlyIdentityLifetime: () => () => {
    const session = getCloudMemoryFixtureSession();
    return { isCurrent: () => session?.isCurrent() === true };
  },
}));

let cloud: ReturnType<typeof createCloudMemoryFixture>;
beforeEach(() => {
  cloud = createCloudMemoryFixture();
});
afterEach(() => {
  cloud.retire();
  vi.unstubAllGlobals();
});

import type { ManagedMemoryRecord } from '@agiworkforce/types';
let rows: ManagedMemoryRecord[] = [];
const transport = vi.fn<typeof fetch>();

const fetchPreferenceNamespace = vi.fn(async (_namespace: string, fallback: unknown) => fallback);
const savePreferenceNamespace = vi.fn(async (_namespace: string, _value: unknown) => undefined);

vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  readOwnedPreferences: async () => ({
    settings: { capabilities: await fetchPreferenceNamespace('capabilities', {}) },
    version: null,
  }),
  saveOwnedPreferenceNamespace: (_owner: unknown, ...args: unknown[]) =>
    savePreferenceNamespace(...(args as [string, unknown])),
  fetchOwnedPreferenceNamespace: async () => ({}),
}));

vi.mock('@/lib/runtime/memory-capability', () => ({
  resetMemoryCapabilityCache: vi.fn(),
}));

import { MemorySection } from '../MemorySection';

let factSequence = 0;
function fact(): ManagedMemoryRecord {
  return {
    id: `fact-${++factSequence}`,
    content: 'Ships on Fridays.',
    category: null,
    source: 'web',
    createdAt: '2026-08-20T00:00:00.000Z',
    updatedAt: '2026-08-20T00:00:00.000Z',
  };
}

describe('Unexecuted cloud MemorySection top-level settings entry', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rows = [];
    fetchPreferenceNamespace.mockImplementation(async (_namespace, fallback) => fallback);
    transport.mockReset();
    transport.mockImplementation(async (input, init) => {
      const path = String(input);
      if (path === '/api/settings/preferences?namespace=capabilities') {
        return new Response(JSON.stringify({ organizationMemoryAllowed: true }));
      }
      if (path === '/api/memory' && init?.method === 'DELETE') {
        const deleted = rows.length;
        rows = [];
        return new Response(JSON.stringify({ deleted }));
      }
      const body = path.startsWith('/api/memory?')
        ? { memories: rows, hasMore: false }
        : path === '/api/memory/conflicts'
          ? { conflicts: [] }
          : path === '/api/memory/summary'
            ? {
                summary: { about: [], preferences: [] },
                memoryCount: rows.length,
                generatedAt: null,
              }
            : {};
      return new Response(JSON.stringify(body));
    });
    vi.stubGlobal('fetch', transport);
  });

  it('says why the switches are greyed out when the settings cannot be read, and reads again', async () => {
    fetchPreferenceNamespace.mockRejectedValueOnce(new Error('Settings could not be read here.'));
    const user = userEvent.setup();
    render(<MemorySection />, { wrapper: cloud.wrapper });

    const alert = await screen.findByText('Settings could not be read here.');
    expect(screen.getByRole('switch', { name: 'Persistent memory' })).toBeDisabled();
    await user.click(within(alert.parentElement!).getByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Persistent memory' })).toBeEnabled(),
    );
    expect(screen.queryByText('Settings could not be read here.')).not.toBeInTheDocument();
  });

  describe('while it is unknown whether the workspace allows memory', () => {
    const CAPABILITIES = '/api/settings/preferences?namespace=capabilities';
    const PERSONAL = {
      scope: 'personal',
      activeWorkspaceId: 'personal',
      activeOrganizationId: null,
      workspaces: [],
    };
    const refused = () => new Response(JSON.stringify({}), { status: 500 });

    function failing(path: string) {
      const answers = transport.getMockImplementation()!;
      const server = { down: true };
      transport.mockImplementation(async (input, init) => {
        if (String(input) === path && server.down) return refused();
        if (String(input) === MANAGED_CLOUD_WORKSPACES_PATH)
          return new Response(JSON.stringify(PERSONAL));
        return answers(input, init);
      });
      return server;
    }

    const memorySwitch = () => screen.getByRole('switch', { name: 'Persistent memory' });

    it('does not call it forbidden while the answer is still on its way', async () => {
      const answers = transport.getMockImplementation()!;
      transport.mockImplementation((input, init) =>
        String(input) === CAPABILITIES ? new Promise(() => undefined) : answers(input, init),
      );
      render(<MemorySection />, { wrapper: cloud.wrapper });

      await screen.findByText('0 saved memories');
      expect(screen.queryByText(/workspace has memory off/)).toBeNull();
      expect(
        screen.queryByText(/We couldn['’]t check if memory is allowed here\. Try again\./),
      ).toBeNull();
      expect(memorySwitch()).toBeDisabled();
    });

    it('says the answer could not be read, saves nothing, and reads it again on a press', async () => {
      const server = failing(CAPABILITIES);
      fetchPreferenceNamespace.mockResolvedValue({ memory: true });
      const user = userEvent.setup();
      render(<MemorySection />, { wrapper: cloud.wrapper });

      const notice = await screen.findByText(
        /We couldn['’]t check if memory is allowed here\. Try again\./,
      );
      expect(screen.queryByText(/workspace has memory off/)).toBeNull();
      expect(memorySwitch()).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Start import' })).toBeDisabled();
      expect(savePreferenceNamespace).not.toHaveBeenCalled();

      server.down = false;
      await user.click(within(notice.parentElement!).getByRole('button', { name: 'Try again' }));

      await waitFor(() => expect(memorySwitch()).toBeEnabled());
      expect(
        screen.queryByText(/We couldn['’]t check if memory is allowed here\. Try again\./),
      ).toBeNull();
    });

    it('says the same when the server answered but could not read the workspace policy', async () => {
      const answers = transport.getMockImplementation()!;
      const server = { policy: null as boolean | null };
      transport.mockImplementation(async (input, init) =>
        String(input) === CAPABILITIES
          ? new Response(JSON.stringify({ organizationMemoryAllowed: server.policy }))
          : answers(input, init),
      );
      const user = userEvent.setup();
      render(<MemorySection />, { wrapper: cloud.wrapper });

      const notice = await screen.findByText(
        /We couldn['’]t check if memory is allowed here\. Try again\./,
      );
      expect(screen.queryByText(/workspace has memory off/)).toBeNull();
      expect(memorySwitch()).toBeDisabled();

      server.policy = true;
      await user.click(within(notice.parentElement!).getByRole('button', { name: 'Try again' }));

      await waitFor(() => expect(memorySwitch()).toBeEnabled());
    });

    it('comes back on a press after the workspace itself could not be read', async () => {
      cloud.retire();
      cloud = createCloudMemoryFixture({ admitted: false });
      const server = failing(MANAGED_CLOUD_WORKSPACES_PATH);
      const user = userEvent.setup();
      render(<MemorySection />, { wrapper: cloud.wrapper });

      const list = (await screen.findByText(/Cloud memory is unavailable/)).parentElement!;
      const again = await within(list).findByRole('button', { name: 'Try again' });
      expect(screen.queryByText(/workspace has memory off/)).toBeNull();
      expect(
        screen.getByText(/We couldn['’]t check if memory is allowed here\. Try again\./),
      ).toBeInTheDocument();

      server.down = false;
      await user.click(again);

      await waitFor(() => expect(memorySwitch()).toBeEnabled());
      expect(await screen.findByRole('textbox', { name: 'Add a new fact' })).toBeInTheDocument();
      expect(screen.getByText('What AGI knows about you')).toBeInTheDocument();
      expect(screen.getByText('When memories disagree')).toBeInTheDocument();
    });

    it('comes back by itself once the server answers again', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        cloud.retire();
        cloud = createCloudMemoryFixture({ admitted: false });
        const server = failing(MANAGED_CLOUD_WORKSPACES_PATH);
        fetchPreferenceNamespace.mockRejectedValueOnce(
          Object.assign(new Error('Settings could not be read here.'), { status: 500 }),
        );
        render(<MemorySection />, { wrapper: cloud.wrapper });
        await screen.findByText('Settings could not be read here.');

        server.down = false;
        await vi.advanceTimersByTimeAsync(60_000);

        await waitFor(() => expect(memorySwitch()).toBeEnabled());
        expect(screen.queryByText('Settings could not be read here.')).toBeNull();
        expect(screen.queryByText(/Cloud memory is unavailable/)).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps a term being typed when only the workspace was unread and comes back', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        cloud.retire();
        cloud = createCloudMemoryFixture({ admitted: false });
        const server = failing(MANAGED_CLOUD_WORKSPACES_PATH);
        const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTimeAsync });
        render(<MemorySection />, { wrapper: cloud.wrapper });
        await screen.findByText(/We couldn['’]t check if memory is allowed here\. Try again\./);
        const term = screen.getByRole('textbox', { name: 'Term to never remember' });
        await waitFor(() => expect(term).toBeEnabled());
        await user.type(term, 'my home address');

        server.down = false;
        await vi.advanceTimersByTimeAsync(60_000);

        await waitFor(() => expect(memorySwitch()).toBeEnabled());
        expect(await screen.findByRole('textbox', { name: 'Add a new fact' })).toBeInTheDocument();
        const after = screen.getByRole('textbox', { name: 'Term to never remember' });
        expect(after).toHaveValue('my home address');
        expect(after).toHaveFocus();
      } finally {
        vi.useRealTimers();
      }
    });

    it('takes back a question about memories when their workspace is no longer the one shown', async () => {
      const { admitWorkspace } = await import('@/features/workspaces/lib/workspace-admission');
      rows = [fact()];
      const user = userEvent.setup();
      render(<MemorySection />, { wrapper: cloud.wrapper });
      const clear = screen.getByRole('button', { name: 'Clear all memories' });
      await waitFor(() => expect(clear).toBeEnabled());
      await user.click(clear);
      await screen.findByRole('alertdialog');

      act(() => admitWorkspace(cloud.owner, cloud.owner.epoch, 'another workspace'));

      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    });

    it('asks for a reload, not another try, when the workspace changed elsewhere', async () => {
      const { admitWorkspace } = await import('@/features/workspaces/lib/workspace-admission');
      admitWorkspace(cloud.owner, cloud.owner.epoch, 'another workspace');
      render(<MemorySection />, { wrapper: cloud.wrapper });

      expect((await screen.findAllByText(/Reload this page/)).length).toBeGreaterThan(0);
      expect(screen.queryByText(/workspace has memory off/)).toBeNull();
      expect(memorySwitch()).toBeDisabled();
    });
  });

  it('says the session ended when adding a memory is refused for it, with a way in', async () => {
    const answers = transport.getMockImplementation()!;
    transport.mockImplementation(async (input, init) =>
      String(input) === '/api/memory' && init?.method === 'POST'
        ? new Response(JSON.stringify({ error: { message: 'Unauthorized' } }), { status: 401 })
        : answers(input, init),
    );
    const user = userEvent.setup();
    render(<MemorySection />, { wrapper: cloud.wrapper });
    const box = await screen.findByRole('textbox', { name: 'Add a new fact' });

    await user.type(box, 'Likes green tea.');
    await user.click(within(box.closest('form')!).getByRole('button', { name: 'Add' }));

    expect(await screen.findByRole('link', { name: 'Sign in again' })).toBeInTheDocument();
    expect(screen.getByText(/Your session has expired\./)).toBeInTheDocument();
  });

  it('renders a persistent memory toggle that saves the capabilities namespace', async () => {
    const user = userEvent.setup();
    render(<MemorySection />, { wrapper: cloud.wrapper });

    const toggle = await screen.findByRole('switch', { name: 'Persistent memory' });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    const policyRequest = transport.mock.calls.find(
      ([input]) => String(input) === '/api/settings/preferences?namespace=capabilities',
    );
    expect(policyRequest?.[1]).toMatchObject({ credentials: 'omit', cache: 'no-store' });
    expect(new Headers(policyRequest?.[1]?.headers).get(MANAGED_CLOUD_ORGANIZATION_HEADER)).toBe(
      MANAGED_CLOUD_PERSONAL_WORKSPACE_HEADER_VALUE,
    );

    await user.click(toggle);

    await waitFor(() =>
      expect(savePreferenceNamespace).toHaveBeenCalledWith(
        'capabilities',
        { memory: true },
        { merge: true, expectedVersion: null },
      ),
    );
  });

  it('offers Include sensitive topics in memory, off by default and saved to capabilities', async () => {
    fetchPreferenceNamespace.mockImplementation(async (_namespace: string, fallback: unknown) => ({
      ...(fallback as Record<string, unknown>),
      memory: true,
    }));
    const user = userEvent.setup();
    render(<MemorySection />, { wrapper: cloud.wrapper });

    const toggle = await screen.findByRole('switch', {
      name: 'Include sensitive topics in memory',
    });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    expect(screen.getByText(/from chats, not only when you ask/)).toBeInTheDocument();
    expect(screen.getByText(/^Remember your .+ from chats/)).toBeInTheDocument();

    await user.click(toggle);

    await waitFor(() =>
      expect(savePreferenceNamespace).toHaveBeenCalledWith(
        'capabilities',
        { includeSensitiveTopics: true },
        { merge: true, expectedVersion: null },
      ),
    );
  });

  it('keeps Start import unavailable while persistent memory is off', async () => {
    render(<MemorySection />, { wrapper: cloud.wrapper });

    const toggle = await screen.findByRole('switch', { name: 'Persistent memory' });
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Start import' })).toBeDisabled();
  });

  it('offers Start import once persistent memory is on', async () => {
    fetchPreferenceNamespace.mockImplementation(async (_namespace: string, fallback: unknown) => ({
      ...(fallback as Record<string, unknown>),
      memory: true,
    }));
    render(<MemorySection />, { wrapper: cloud.wrapper });

    const button = await screen.findByRole('button', { name: 'Start import' });
    await waitFor(() => expect(button).toBeEnabled());
  });

  it('keeps Include sensitive topics in memory unavailable while memory is off', async () => {
    render(<MemorySection />, { wrapper: cloud.wrapper });

    const toggle = await screen.findByRole('switch', {
      name: 'Include sensitive topics in memory',
    });
    expect(toggle).toBeDisabled();
  });

  it('keeps the acknowledged state and offers a retry when a save is rejected', async () => {
    savePreferenceNamespace.mockRejectedValueOnce(new Error('Network unreachable'));
    const user = userEvent.setup();
    render(<MemorySection />, { wrapper: cloud.wrapper });

    const toggle = await screen.findByRole('switch', { name: 'Persistent memory' });
    await waitFor(() => expect(toggle).toBeEnabled());
    await user.click(toggle);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Your memory settings were not saved, so nothing changed.');
    await waitFor(() => expect(toggle).not.toBeChecked());

    await user.click(within(alert).getByRole('button', { name: 'Try again' }));

    await waitFor(() => expect(toggle).toBeChecked());
    expect(savePreferenceNamespace).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a live count of saved cloud memories', async () => {
    rows = [fact(), fact(), fact()];

    render(<MemorySection />, { wrapper: cloud.wrapper });

    expect(await screen.findByText('3 saved memories')).toBeVisible();
  });

  it('disables Manage memories and Clear all memories when there are none', () => {
    render(<MemorySection />, { wrapper: cloud.wrapper });

    expect(screen.getByRole('button', { name: 'Manage memories' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear all memories' })).toBeDisabled();
  });

  it('asks before clearing cloud memories, then refreshes the acknowledged count', async () => {
    rows = [fact(), fact()];
    const user = userEvent.setup();
    render(<MemorySection />, { wrapper: cloud.wrapper });

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Clear all memories' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: 'Clear all memories' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Delete all memory facts?');
    expect(rows).toHaveLength(2);
    expect(transport.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Forget everything' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Clear all memories' })).toBeDisabled(),
    );
    expect(rows).toHaveLength(0);
    expect(transport.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toHaveLength(1);
  });
});

type ImportedModule0 = typeof import('@/lib/identity/useSessionSnapshot');
type ImportedModule1 = typeof import('@/app/settings/_lib/preferences-client');
