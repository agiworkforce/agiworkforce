import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalMcpSettings } from '../components/LocalMcpSettings';

const GROUP = {
  rootId: 'root-1',
  name: 'app',
  path: '/work/app',
  branch: 'main',
  sessions: [],
};

const SERVERS = [
  { name: 'files', transport: 'stdio', scope: 'user', status: 'configured' },
  { name: 'repo-tools', transport: 'stdio', scope: 'project', status: 'needs_approval' },
];

function installHost(overrides: Record<string, (args: Record<string, unknown>) => unknown> = {}) {
  const invokeRuntime = vi.fn(async (command: string, args: Record<string, unknown> = {}) => {
    if (overrides[command]) return { ok: true, value: overrides[command](args) };
    switch (command) {
      case 'developer_session_list':
        return { ok: true, value: { groups: [GROUP] } };
      case 'developer_mcp_list':
        return { ok: true, value: SERVERS };
      case 'developer_mcp_test':
        return { ok: true, value: { name: 'files', connected: true, elapsedMs: 42, toolCount: 3 } };
      case 'developer_mcp_open_config':
        return { ok: true, value: true };
      default:
        return { ok: true, value: {} };
    }
  });
  Object.assign(window, {
    agiHost: {
      shell: 'electron',
      platform: 'electron-darwin',
      appVersion: '1.2.0',
      onRuntimeEvent: vi.fn(() => () => undefined),
      onDeepLink: vi.fn(() => () => undefined),
      onVoiceHotkey: vi.fn(() => () => undefined),
      onHostCommand: vi.fn(() => () => undefined),
      readPreferences: vi.fn(async () => ({ preferences: {} })),
      invokeRuntime,
    },
  });
  return { invokeRuntime };
}

afterEach(() => {
  Reflect.deleteProperty(window, 'agiHost');
  vi.restoreAllMocks();
});

function rowOf(name: string): HTMLElement {
  return screen.getByText(name).closest('div.flex.flex-col') as HTMLElement;
}

describe('the developer page', () => {
  it('lists servers with where they come from and what they need', async () => {
    installHost();
    render(<LocalMcpSettings />);
    expect(await screen.findByText('files')).toBeInTheDocument();
    expect(screen.getByText(/Yours, Ready/)).toBeInTheDocument();
    expect(screen.getByText(/Project, Needs approval/)).toBeInTheDocument();
    expect(screen.getByText(/Review it in the Code rail/)).toBeInTheDocument();
    expect(within(rowOf('repo-tools')).queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('tests a server', async () => {
    const user = userEvent.setup();
    installHost();
    render(<LocalMcpSettings />);
    await screen.findByText('files');
    await user.click(within(rowOf('files')).getByRole('button', { name: 'Test' }));
    expect(await screen.findByText('Connected in 42 ms with 3 tools.')).toBeInTheDocument();
  });

  it('asks before removing a server and names what is lost', async () => {
    const user = userEvent.setup();
    const { invokeRuntime } = installHost();
    render(<LocalMcpSettings />);
    await screen.findByText('files');
    await user.click(within(rowOf('files')).getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(
        /The server and its settings are removed from your MCP config\. This can['’]t be undone here\./,
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    await waitFor(() =>
      expect(invokeRuntime).toHaveBeenCalledWith('developer_mcp_remove', {
        rootId: 'root-1',
        name: 'files',
      }),
    );
  });

  it('adds a program with its arguments and environment', async () => {
    const user = userEvent.setup();
    const { invokeRuntime } = installHost();
    render(<LocalMcpSettings />);
    await screen.findByText('files');
    await user.click(screen.getByRole('button', { name: 'Add server' }));
    await user.type(screen.getByLabelText('Name'), 'search');
    await user.type(screen.getByLabelText('Command'), 'npx');
    await user.type(screen.getByLabelText('Arguments, one per line'), '-y{Enter}search-mcp');
    await user.type(screen.getByLabelText('Environment, NAME=value per line'), 'TOKEN=abc');
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Add server' }),
    );
    await waitFor(() =>
      expect(invokeRuntime).toHaveBeenCalledWith('developer_mcp_add', {
        rootId: 'root-1',
        name: 'search',
        command: 'npx',
        args: ['-y', 'search-mcp'],
        env: { TOKEN: 'abc' },
      }),
    );
  });

  it('reads the list again when the window comes back, after the config was edited elsewhere', async () => {
    const { invokeRuntime } = installHost();
    render(<LocalMcpSettings />);
    await screen.findByText('files');
    const listed = () =>
      invokeRuntime.mock.calls.filter(([command]) => command === 'developer_mcp_list').length;
    const before = listed();
    window.dispatchEvent(new Event('focus'));
    await waitFor(() => expect(listed()).toBe(before + 1));
  });

  it('offers to allow a folder whose permission ended with the last run, then lists its servers', async () => {
    const user = userEvent.setup();
    let allowed = false;
    const { invokeRuntime } = installHost({
      developer_session_list: () => ({
        groups: [allowed ? GROUP : { ...GROUP, sessionsWithheld: true }],
      }),
      developer_sessions_allow: () => {
        allowed = true;
        return true;
      },
    });
    render(<LocalMcpSettings />);
    const allow = await screen.findByRole('button', { name: 'Allow app' });
    expect(screen.queryByText(/Approve a folder for coding sessions first/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Add server' })).toBeDisabled();
    expect(invokeRuntime).not.toHaveBeenCalledWith('developer_mcp_list', expect.anything());

    await user.click(allow);
    expect(await screen.findByText('files')).toBeInTheDocument();
    expect(invokeRuntime).toHaveBeenCalledWith('developer_sessions_allow', { rootId: 'root-1' });
    expect(screen.getByRole('button', { name: 'Add server' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Allow app' })).toBeNull();
  });

  it('says a folder was refused instead of offering to ask again', async () => {
    installHost({
      developer_session_list: () => ({
        groups: [{ ...GROUP, sessionsWithheld: true, commandAccessRefused: true }],
      }),
    });
    render(<LocalMcpSettings />);
    expect(await screen.findByText(/was refused/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Allow app' })).toBeNull();
  });

  it('drops the offer once the question is answered with a refusal', async () => {
    const user = userEvent.setup();
    let refused = false;
    const { invokeRuntime } = installHost({
      developer_session_list: () => ({
        groups: [
          { ...GROUP, sessionsWithheld: true, ...(refused ? { commandAccessRefused: true } : {}) },
        ],
      }),
    });
    const answer = invokeRuntime.getMockImplementation();
    invokeRuntime.mockImplementation(async (command, args) => {
      if (command !== 'developer_sessions_allow') return answer!(command, args);
      refused = true;
      return { ok: false, error: { code: 'permission-denied', message: 'Not granted.' } } as never;
    });
    render(<LocalMcpSettings />);
    await user.click(await screen.findByRole('button', { name: 'Allow app' }));
    expect(await screen.findByText(/was refused/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Allow app' })).toBeNull();
    expect(invokeRuntime).not.toHaveBeenCalledWith('developer_mcp_list', expect.anything());
  });

  it('finds a folder allowed elsewhere when the window comes back', async () => {
    let allowed = false;
    installHost({
      developer_session_list: () => ({
        groups: [allowed ? GROUP : { ...GROUP, sessionsWithheld: true }],
      }),
    });
    render(<LocalMcpSettings />);
    await screen.findByRole('button', { name: 'Allow app' });
    allowed = true;
    window.dispatchEvent(new Event('focus'));
    expect(await screen.findByText('files')).toBeInTheDocument();
  });

  it('says why the CLI could not start in an approved folder', async () => {
    installHost({
      developer_session_list: () => ({
        groups: [
          {
            ...GROUP,
            unavailable: { message: 'The AGI CLI is missing.', hint: 'Reinstall the app.' },
          },
        ],
      }),
    });
    render(<LocalMcpSettings />);
    expect(await screen.findByText(/The AGI CLI is missing\./)).toBeInTheDocument();
    expect(screen.getByText(/Reinstall the app\./)).toBeInTheDocument();
    expect(screen.queryByText(/Approve a folder for coding sessions first/)).toBeNull();
  });

  it('keeps a failed add and its reason inside the dialog', async () => {
    const user = userEvent.setup();
    const { invokeRuntime } = installHost();
    render(<LocalMcpSettings />);
    await screen.findByText('files');
    const answer = invokeRuntime.getMockImplementation();
    invokeRuntime.mockImplementation(async (command, args) =>
      command === 'developer_mcp_add'
        ? ({
            ok: false,
            error: { code: 'invalid-arguments', message: 'That name is already used.' },
          } as never)
        : answer!(command, args),
    );
    await user.click(screen.getByRole('button', { name: 'Add server' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name'), 'files');
    await user.type(within(dialog).getByLabelText('Command'), 'npx');
    await user.click(within(dialog).getByRole('button', { name: 'Add server' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'That name is already used.',
    );
    expect(within(dialog).getByLabelText('Name')).toHaveValue('files');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByText('That name is already used.')).toBeNull();
  });

  it('explains what to do with no approved folder', async () => {
    installHost({ developer_session_list: () => ({ groups: [] }) });
    render(<LocalMcpSettings />);
    expect(
      await screen.findByText(/Approve a folder for coding sessions first/),
    ).toBeInTheDocument();
  });
});
