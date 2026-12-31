import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultTerminalSandboxPreferences, useSettingsStore } from '../../stores/settingsStore';
import { AgentExecutionSettings, agentCommandSandboxStatus } from './AgentExecutionSettings';

if (typeof Element.prototype.hasPointerCapture === 'undefined') {
  Element.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
}
if (typeof Element.prototype.setPointerCapture === 'undefined') {
  Element.prototype.setPointerCapture = vi.fn();
}
if (typeof Element.prototype.releasePointerCapture === 'undefined') {
  Element.prototype.releasePointerCapture = vi.fn();
}
if (typeof Element.prototype.scrollIntoView === 'undefined') {
  Element.prototype.scrollIntoView = vi.fn();
}

describe('AgentExecutionSettings sandbox consent', () => {
  beforeEach(() => {
    const state = useSettingsStore.getState();
    useSettingsStore.setState({
      executionPreferences: {
        ...state.executionPreferences,
        terminalSandbox: {
          ...defaultTerminalSandboxPreferences,
          enabled: true,
          backend: 'srt',
          policy: 'workspace-write',
        },
      },
    });
  });

  afterEach(() => cleanup());

  it('does not persist danger-full-access until the user confirms the risk modal', async () => {
    const user = userEvent.setup();
    render(<AgentExecutionSettings />);

    await user.click(screen.getByRole('combobox', { name: 'Access policy' }));
    await user.click(await screen.findByRole('option', { name: 'Danger full access' }));

    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(
      screen.getByText(
        /The agent still asks for approval, but a mistaken approval or a prompt injection can lose or expose your data\./i,
      ),
    ).toBeTruthy();
    expect(useSettingsStore.getState().executionPreferences.terminalSandbox.policy).toBe(
      'workspace-write',
    );

    await user.click(screen.getByRole('button', { name: 'Run Without Sandbox' }));

    expect(useSettingsStore.getState().executionPreferences.terminalSandbox.policy).toBe(
      'danger-full-access',
    );
  });

  it('keeps the sandbox enabled when the user cancels', async () => {
    const user = userEvent.setup();
    render(<AgentExecutionSettings />);

    await user.click(screen.getByRole('switch', { name: 'Enable terminal sandbox' }));

    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(useSettingsStore.getState().executionPreferences.terminalSandbox.enabled).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(useSettingsStore.getState().executionPreferences.terminalSandbox.enabled).toBe(true);
  });

  it('gates the equivalent Disabled backend path behind the same modal', async () => {
    const user = userEvent.setup();
    render(<AgentExecutionSettings />);

    await user.click(screen.getByRole('combobox', { name: 'Runtime backend' }));
    await user.click(await screen.findByRole('option', { name: 'Disabled' }));

    expect(screen.getByRole('alertdialog')).toBeTruthy();
    expect(useSettingsStore.getState().executionPreferences.terminalSandbox.backend).toBe('srt');

    await user.click(screen.getByRole('button', { name: 'Run Without Sandbox' }));

    expect(useSettingsStore.getState().executionPreferences.terminalSandbox.backend).toBe('none');
  });
});

describe('agent command sandbox status', () => {
  afterEach(() => cleanup());

  it('shows the agent-command mode even while the srt runtime is off', () => {
    const state = useSettingsStore.getState();
    useSettingsStore.setState({
      executionPreferences: {
        ...state.executionPreferences,
        terminalSandbox: { ...defaultTerminalSandboxPreferences, enabled: false },
      },
    });
    render(<AgentExecutionSettings />);

    expect(screen.getByRole('combobox', { name: 'Access policy' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(
      /^Agent commands are sandboxed\. They can read files, write only in the chat['’]s folder, and can['’]t reach services on this computer\./,
    );
  });

  it('says plainly when agent commands are not sandboxed', () => {
    expect(agentCommandSandboxStatus('danger-full-access', false)).toMatch(
      /Agent commands aren['’]t sandboxed\. After you approve one, it runs with your full file and network access\./,
    );
    expect(agentCommandSandboxStatus('workspace-write', true)).toMatch(
      /Agent commands aren['’]t sandboxed on Windows\. Each one asks before it runs\./,
    );
    expect(agentCommandSandboxStatus('workspace-write', false)).toMatch(
      /write only in the chat’s folder/,
    );
    expect(agentCommandSandboxStatus('read-only', false)).toMatch(
      /Agent commands are sandboxed\. They can read files, write only to a private temporary folder, and can['’]t reach services on this computer\./,
    );
  });
});
