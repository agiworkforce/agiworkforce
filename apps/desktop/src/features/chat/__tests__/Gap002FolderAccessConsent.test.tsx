import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { enableMapSet } from 'immer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApprovalRequest } from '@/stores/chat/toolStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { useToolStore } from '@/stores/chat/toolStore';
import { FolderAccessConsentDialog } from '../FolderAccessConsentDialog';
import { McpToolConfirmationPrompt } from '../McpToolConfirmationPrompt';

const approvalActionsMock = vi.hoisted(() => ({
  resolveApproval: vi.fn(),
}));

enableMapSet();

vi.mock('@/hooks/useApprovalActions', () => ({
  useApprovalActions: () => ({
    resolveApproval: approvalActionsMock.resolveApproval,
  }),
}));

function folderApproval(
  overrides: Partial<ApprovalRequest> = {},
  argumentOverrides: Record<string, unknown> = {},
): ApprovalRequest {
  return {
    id: 'folder-access:request-1',
    type: 'mcp_tool',
    description: 'Allow file read to access new folders',
    riskLevel: 'high',
    details: {
      tool: 'Folder Access',
      toolName: 'folder_access',
      arguments: {
        requesting_tool: 'file_read',
        paths: ['/Users/someone/Projects/notes.txt', '/Users/someone/Research/paper.pdf'],
        directories: ['/Users/someone/Projects', '/Users/someone/Research'],
        capabilities: ['read', 'modify', 'execute'],
        ...argumentOverrides,
      },
    },
    status: 'pending',
    timeoutSeconds: 120,
    createdAt: new Date('2026-07-30T12:00:00.000Z'),
    ...overrides,
  };
}

describe('GAP-002 folder access consent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    approvalActionsMock.resolveApproval.mockResolvedValue({ allowedDirectories: null });
    useSettingsStore.setState({ allowedDirectories: [] });
    useToolStore.getState().resetOnLogout();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows exact resolved paths and capabilities with safe defaults', async () => {
    const user = userEvent.setup();
    const approval = folderApproval();
    render(<FolderAccessConsentDialog approval={approval} pendingCount={2} />);

    expect(screen.getByText('/Users/someone/Projects/notes.txt')).toBeInTheDocument();
    expect(screen.getByText('/Users/someone/Research/paper.pdf')).toBeInTheDocument();
    expect(screen.getByText('/Users/someone/Projects')).toBeInTheDocument();
    expect(screen.getByText('/Users/someone/Research')).toBeInTheDocument();
    expect(screen.getByText('Read files')).toBeInTheDocument();
    expect(screen.getByText('Modify files')).toBeInTheDocument();
    expect(screen.getByText('Run commands')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    expect(screen.getByText('1 of 2 requests awaiting a decision')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(approvalActionsMock.resolveApproval).toHaveBeenCalledWith(approval, 'reject', {
      trust: false,
      reason: 'Folder access cancelled by user',
    });
  });

  it('mirrors only the native-confirmed persistent folders into Settings', async () => {
    const user = userEvent.setup();
    const approval = folderApproval({}, { capabilities: ['modify'] });
    approvalActionsMock.resolveApproval.mockResolvedValue({
      allowedDirectories: ['/Users/someone/Projects', '/Users/someone/Research'],
    });
    render(<FolderAccessConsentDialog approval={approval} pendingCount={1} />);

    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Allow' }));

    expect(approvalActionsMock.resolveApproval).toHaveBeenCalledWith(approval, 'approve', {
      trust: true,
      reason: undefined,
    });
    await waitFor(() => {
      expect(useSettingsStore.getState().allowedDirectories).toEqual([
        '/Users/someone/Projects',
        '/Users/someone/Research',
      ]);
    });
  });

  it('offers no way to remember a read-only request and grants it for this session', async () => {
    const user = userEvent.setup();
    const approval = folderApproval({}, { capabilities: ['read'] });
    render(<FolderAccessConsentDialog approval={approval} pendingCount={1} />);

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByText(/Read-only access lasts for this session\./)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Allow' }));
    expect(approvalActionsMock.resolveApproval).toHaveBeenCalledWith(approval, 'approve', {
      trust: false,
      reason: undefined,
    });
    expect(useSettingsStore.getState().allowedDirectories).toEqual([]);
  });

  it('says a remembered request to run commands also lets the agent change files', () => {
    render(
      <FolderAccessConsentDialog
        approval={folderApproval({}, { capabilities: ['execute'] })}
        pendingCount={1}
      />,
    );

    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    expect(
      screen.getByText(/lets the agent read and change files and run commands in them/),
    ).toBeInTheDocument();
  });

  it('keeps the tool blocked and the dialog visible when native persistence fails', async () => {
    const user = userEvent.setup();
    approvalActionsMock.resolveApproval.mockRejectedValue(new Error('settings.json is read-only'));
    render(<FolderAccessConsentDialog approval={folderApproval()} pendingCount={1} />);

    await user.click(screen.getByRole('button', { name: 'Allow' }));

    expect(await screen.findByText(/The tool remains blocked/)).toHaveTextContent(
      'settings.json is read-only',
    );
    expect(screen.getByTestId('folder-access-consent-dialog')).toBeInTheDocument();
    expect(useSettingsStore.getState().allowedDirectories).toEqual([]);
  });

  it('routes native folder requests to the specialized mounted prompt', () => {
    const approval = folderApproval();
    act(() => {
      useToolStore.getState().addApprovalRequest({
        id: approval.id,
        type: approval.type,
        description: approval.description,
        riskLevel: approval.riskLevel,
        details: approval.details,
        timeoutSeconds: approval.timeoutSeconds,
      });
    });

    render(<McpToolConfirmationPrompt />);

    expect(screen.getByTestId('folder-access-consent-dialog')).toBeInTheDocument();
    expect(screen.queryByTestId('mcp-tool-confirmation-prompt')).not.toBeInTheDocument();
  });
});
