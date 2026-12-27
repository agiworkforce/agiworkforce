import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const preferences = vi.hoisted(() => ({
  fetchPreferenceNamespace: vi.fn(),
  savePreferenceNamespace: vi.fn(),
  readAutonomousToolApprovalsAllowed: vi.fn(),
}));

vi.mock('@/app/settings/_lib/preferences-client', () => preferences);

import { ToolApprovalDefaultsPanel } from './ToolApprovalDefaultsPanel';
import { WEB_SETTINGS_NAV_FIELDS } from '@/features/settings/components/web-settings-navigation';

const SKIP_APPROVALS = /Run actions without asking/i;

describe('ToolApprovalDefaultsPanel', () => {
  beforeEach(() => {
    preferences.fetchPreferenceNamespace.mockReset();
    preferences.savePreferenceNamespace.mockReset();
    preferences.readAutonomousToolApprovalsAllowed.mockReset();
    preferences.savePreferenceNamespace.mockResolvedValue(undefined);
    preferences.readAutonomousToolApprovalsAllowed.mockResolvedValue(true);
  });

  it('shows Run actions without asking for an unconfigured website account', async () => {
    preferences.fetchPreferenceNamespace.mockResolvedValue({ defaultPolicy: 'autonomous' });

    render(<ToolApprovalDefaultsPanel />);

    expect(preferences.fetchPreferenceNamespace).toHaveBeenCalledWith('tool-approvals', {
      defaultPolicy: 'autonomous',
    });
    await waitFor(() => expect(screen.getByRole('radio', { name: SKIP_APPROVALS })).toBeChecked());
    expect(screen.getByRole('radio', { name: /Ask before every action/i })).not.toBeChecked();
  });

  it('marks and offers nothing until the saved default has loaded', async () => {
    preferences.fetchPreferenceNamespace.mockReturnValue(new Promise(() => undefined));

    render(<ToolApprovalDefaultsPanel />);

    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toBeChecked();
      expect(radio).toBeDisabled();
    }
    expect(screen.queryByText('Synced to your account')).toBeNull();
  });

  it('can load the saved default again after it failed', async () => {
    preferences.fetchPreferenceNamespace
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ defaultPolicy: 'ask_every_time' });

    render(<ToolApprovalDefaultsPanel />);
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /Ask before every action/i })).toBeChecked(),
    );
  });

  it('persists the account-wide default when the user opts into read-only auto-approval', async () => {
    preferences.fetchPreferenceNamespace.mockResolvedValue({ defaultPolicy: 'ask_every_time' });

    render(<ToolApprovalDefaultsPanel />);
    await userEvent.click(
      await screen.findByRole('radio', { name: /Run read-only actions without asking/i }),
    );

    await waitFor(() =>
      expect(preferences.savePreferenceNamespace).toHaveBeenCalledWith('tool-approvals', {
        defaultPolicy: 'auto_approve_read_only',
      }),
    );
  });

  it('restores the previous choice when the save fails', async () => {
    preferences.fetchPreferenceNamespace.mockResolvedValue({ defaultPolicy: 'ask_every_time' });
    preferences.savePreferenceNamespace.mockRejectedValue(new Error('offline'));

    render(<ToolApprovalDefaultsPanel />);
    await userEvent.click(
      await screen.findByRole('radio', { name: /Run read-only actions without asking/i }),
    );

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: /Ask before every action/i })).toBeChecked(),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Save failed: offline');
  });

  it('persists the autonomous default where the workspace permits it', async () => {
    preferences.fetchPreferenceNamespace.mockResolvedValue({ defaultPolicy: 'ask_every_time' });

    render(<ToolApprovalDefaultsPanel />);
    const skip = await screen.findByRole('radio', { name: SKIP_APPROVALS });
    await waitFor(() => expect(skip).toBeEnabled());
    await userEvent.click(skip);

    await waitFor(() =>
      expect(preferences.savePreferenceNamespace).toHaveBeenCalledWith('tool-approvals', {
        defaultPolicy: 'autonomous',
      }),
    );
  });

  it('offers the autonomous option as unavailable when the workspace forbids it', async () => {
    preferences.fetchPreferenceNamespace.mockResolvedValue({ defaultPolicy: 'ask_every_time' });
    preferences.readAutonomousToolApprovalsAllowed.mockResolvedValue(false);

    render(<ToolApprovalDefaultsPanel />);
    const skip = await screen.findByRole('radio', { name: SKIP_APPROVALS });

    await waitFor(() => expect(skip).toBeDisabled());
    expect(screen.getByText(/workspace does not allow skipping approvals/i)).toBeInTheDocument();
    await userEvent.click(skip);
    expect(preferences.savePreferenceNamespace).not.toHaveBeenCalled();
  });

  it('leaves the option off when the workspace answer cannot be read', async () => {
    preferences.fetchPreferenceNamespace.mockResolvedValue({ defaultPolicy: 'ask_every_time' });
    preferences.readAutonomousToolApprovalsAllowed.mockRejectedValue(new Error('offline'));

    render(<ToolApprovalDefaultsPanel />);

    await waitFor(() => expect(screen.getByRole('radio', { name: SKIP_APPROVALS })).toBeDisabled());
  });

  it('names no workspace rule and keeps the default mark when nothing could be read', async () => {
    preferences.fetchPreferenceNamespace.mockRejectedValue(new Error('offline'));
    preferences.readAutonomousToolApprovalsAllowed.mockRejectedValue(new Error('offline'));

    render(<ToolApprovalDefaultsPanel />);

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText(/workspace does not allow/i)).toBeNull();
    const skip = screen.getByRole('radio', { name: /Run actions without asking\s*Default/i });
    expect(skip).toBeDisabled();
  });

  it('marks Run actions without asking as the website default in the list', async () => {
    preferences.fetchPreferenceNamespace.mockResolvedValue({ defaultPolicy: 'autonomous' });

    render(<ToolApprovalDefaultsPanel />);

    expect(
      await screen.findByRole('radio', { name: /Run actions without asking\s*Default/i }),
    ).toBeInTheDocument();
  });

  it('renders the approval default the settings search lists under Capabilities', async () => {
    preferences.fetchPreferenceNamespace.mockResolvedValue({ defaultPolicy: 'autonomous' });

    render(<ToolApprovalDefaultsPanel />);

    const labels = (WEB_SETTINGS_NAV_FIELDS.capabilities ?? []).map((field) => field.label);
    expect(labels).toContain('Default approval for tool actions');
    expect(
      await screen.findByRole('radiogroup', { name: 'Default approval for tool actions' }),
    ).toBeInTheDocument();
  });
});
