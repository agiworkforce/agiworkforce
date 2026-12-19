import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import type { McpApprovalRequest } from '@agiworkforce/types/protocol';
import {
  describeMcpApproval,
  manageMcpServers,
  reviewMcpApproval,
} from '../features/surfaces/capabilityManagement';
import type { CliCapabilityAdapter } from '../features/surfaces/cliCapabilities';
import type { McpServerDetailsProvider } from '../features/surfaces/mcpServerDetails';

const REQUEST: McpApprovalRequest = {
  name: 'proj-good',
  scope: 'project',
  question: 'Start proj-good from this project?',
  fingerprint: 'fp-1',
  launch: {
    project: '/work/repo',
    program: '/usr/bin/node',
    args: ['server.mjs', 'good'],
    env: [{ name: 'API_TOKEN' }, { name: 'NODE_OPTIONS', notPassed: true }],
    workingFolder: '/work/repo',
    files: ['server.mjs'],
    sandbox: 'sandboxed',
    network: 'internet',
    headerNames: [],
  },
};

afterEach(() => {
  vi.mocked(vscode.window.showWarningMessage).mockReset();
  vi.mocked(vscode.window.showInformationMessage).mockReset();
});

describe('describing a project MCP launch', () => {
  it('names the program, its arguments, the variable names, the sandbox and the reach, then the question', () => {
    const detail = describeMcpApproval(REQUEST);
    expect(detail).toContain('Program: /usr/bin/node server.mjs good');
    expect(detail).toContain('Environment: API_TOKEN, NODE_OPTIONS (not passed)');
    expect(detail).toContain('Runs inside the AGI sandbox');
    expect(detail).toContain(
      "It can change files only in this project and can't read your keys, cloud logins or keychains.",
    );
    expect(detail).toContain('It can reach the internet and read your other files.');
    expect(detail).toContain("An edit to the project's files changes what runs next time.");
    expect(detail).not.toContain(REQUEST.question);
    expect(detail.split('/usr/bin/node').length - 1).toBe(1);
  });

  it('falls back to the question alone from a host that sends no launch', () => {
    const { launch: _launch, ...bare } = REQUEST;
    expect(describeMcpApproval(bare)).toBe(REQUEST.question);
  });
});

describe('approving a project MCP server', () => {
  it('approves exactly the launch it showed, in a modal that says a program will run', async () => {
    const call = vi.fn(async (capability: string) =>
      capability === 'mcpApprovalRead'
        ? { status: 'ok', value: REQUEST }
        : { status: 'ok', value: { status: 'granted', servers: { servers: [] } } },
    );
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce(
      'Approve and start' as unknown as vscode.MessageItem,
    );
    await reviewMcpApproval({ call } as unknown as CliCapabilityAdapter, 'proj-good', 'project');
    const [question, options] = vi.mocked(vscode.window.showWarningMessage).mock.calls[0]!;
    expect(question).toContain('run a program on your computer');
    expect(options).toMatchObject({ modal: true });
    expect(call).toHaveBeenCalledWith('mcpApprovalGrant', 'proj-good', 'project', 'fp-1');
  });

  it('grants nothing when the person closes the dialog', async () => {
    const call = vi.fn(async () => ({ status: 'ok', value: REQUEST }));
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce(undefined);
    await reviewMcpApproval({ call } as unknown as CliCapabilityAdapter, 'proj-good', 'project');
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith('mcpApprovalRead', 'proj-good', 'project');
  });

  it('shows a launch that changed during review again instead of approving it', async () => {
    const changed = {
      ...REQUEST,
      fingerprint: 'fp-2',
      launch: { ...REQUEST.launch!, args: ['server.mjs', 'changed'] },
    };
    const call = vi
      .fn()
      .mockResolvedValueOnce({ status: 'ok', value: REQUEST })
      .mockResolvedValueOnce({ status: 'ok', value: { status: 'stale', request: changed } })
      .mockResolvedValueOnce({
        status: 'ok',
        value: { status: 'granted', servers: { servers: [] } },
      });
    vi.mocked(vscode.window.showWarningMessage)
      .mockResolvedValueOnce('Approve and start' as unknown as vscode.MessageItem)
      .mockResolvedValueOnce('Approve and start' as unknown as vscode.MessageItem);
    await reviewMcpApproval({ call } as unknown as CliCapabilityAdapter, 'proj-good', 'project');
    expect(vi.mocked(vscode.window.showWarningMessage)).toHaveBeenCalledTimes(2);
    const second = vi.mocked(vscode.window.showWarningMessage).mock.calls[1]!;
    expect((second[1] as { detail: string }).detail).toContain('server.mjs changed');
    expect(call).toHaveBeenLastCalledWith('mcpApprovalGrant', 'proj-good', 'project', 'fp-2');
  });
});

describe('a project server waiting for approval in the MCP list', () => {
  it('offers only review and approval, never a test, tool list or details that would start it', async () => {
    const offers = vi.fn(async () => true);
    const call = vi.fn(async () => ({
      status: 'ok',
      value: {
        servers: [
          { name: 'proj-good', status: 'needs_approval', transport: 'stdio', scope: 'project' },
        ],
      },
    }));
    const managed = manageMcpServers(
      { offers, call } as unknown as CliCapabilityAdapter,
      {} as McpServerDetailsProvider,
    );
    await vi.waitFor(() => {
      const pick = vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)?.value;
      expect(
        pick?.items.some((item: vscode.QuickPickItem) => item.label.includes('proj-good')),
      ).toBe(true);
    });
    const pick = vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)?.value;
    const row = pick?.items.find((item: vscode.QuickPickItem) => item.label.includes('proj-good'));
    expect(row?.description).toContain('Needs approval');
    expect(row?.detail).toContain('Review and approve');
    expect(row?.buttons ?? []).toEqual([]);
    expect(row).toHaveProperty('run');
    pick?.hide();
    await managed;
  });
});
