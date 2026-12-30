import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import {
  BYPASS_CANCEL_ACTION,
  BYPASS_CONFIRM_ACTION,
  MAX_BYPASS_CANCEL_ACTION,
  MAX_BYPASS_CONFIRM_ACTION,
  allowedAgentEffort,
  enforceAgentModeConsent,
  initializeAgentModeConsent,
  reconcileAgentControlConsent,
  reconcileAgentEffortConsent,
  reconcileAgentModeConsent,
  setAgentEffortWithConsent,
  setAgentModeWithConsent,
} from '../features/permissions/agentModeConsent';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { noticesLikeVsCode } from './noticesLikeVsCode';

function configurationHarness(
  initialMode: 'ask' | 'auto' | 'plan' | 'bypass' = 'auto',
  initialEffort: 'low' | 'medium' | 'high' | 'max' = 'medium',
) {
  let mode = initialMode;
  let effort = initialEffort;
  const update = vi.fn(async (key: string, value: string) => {
    if (key === 'agent.mode') mode = value as typeof mode;
    if (key === 'agent.effort') effort = value as typeof effort;
  });
  vi.mocked(vscode.workspace.getConfiguration).mockReturnValue({
    get: vi.fn((key: string, fallback?: unknown) => {
      if (key === 'agent.mode') return mode;
      if (key === 'agent.effort') return effort;
      return fallback;
    }),
    update,
    has: vi.fn(),
    inspect: vi.fn(),
  } as unknown as ReturnType<typeof vscode.workspace.getConfiguration>);
  return { update, mode: () => mode, effort: () => effort };
}

const BYPASS_CONSENT_STATE_KEY = 'agiWorkforce.agentMode.bypassConsentVersion';

function mutableWorkspace(): { workspaceFolders: unknown; name: string | undefined } {
  return vscode.workspace as unknown as { workspaceFolders: unknown; name: string | undefined };
}

function openWorkspace(folder: string): void {
  const workspace = mutableWorkspace();
  workspace.workspaceFolders = [{ uri: vscode.Uri.file(folder) }];
  workspace.name = folder;
}

describe('agent-mode bypass consent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    const workspace = mutableWorkspace();
    workspace.workspaceFolders = undefined;
    workspace.name = undefined;
  });

  it('keeps a cancelled bypass escalation on the current safe mode', async () => {
    const context = new vscode.ExtensionContext();
    const config = configurationHarness('auto');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: BYPASS_CANCEL_ACTION,
      isCloseAffordance: true,
    });

    await expect(setAgentModeWithConsent(context, 'bypass')).resolves.toBe(false);

    expect(config.mode()).toBe('auto');
    expect(config.update).not.toHaveBeenCalled();
    expect(enforceAgentModeConsent('bypass')).toBe('auto');
  });

  it('names the granted scopes and risks before enabling bypass', async () => {
    const context = new vscode.ExtensionContext();
    const config = configurationHarness('auto');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: BYPASS_CONFIRM_ACTION,
    });

    await expect(setAgentModeWithConsent(context, 'bypass')).resolves.toBe(true);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      'Turn on Bypass Permissions?',
      expect.objectContaining({
        modal: true,
        detail: expect.stringMatching(
          /AGI runs every enabled tool without asking\. It can change or delete files here and in folders you granted, run any terminal command with your account['’]s access, use the network and use MCP tools\. This raises the risk of data loss, leaked data and prompt injection\. It applies only to/s,
        ),
      }),
      expect.objectContaining({ title: BYPASS_CANCEL_ACTION, isCloseAffordance: true }),
      expect.objectContaining({ title: BYPASS_CONFIRM_ACTION }),
    );
    expect(config.mode()).toBe('bypass');
    expect(enforceAgentModeConsent('bypass')).toBe('bypass');
  });

  it('fails closed and reverts an unconfirmed raw Settings edit', async () => {
    const context = new vscode.ExtensionContext();
    const config = configurationHarness('bypass');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage)
      .mockResolvedValueOnce('Review' as never)
      .mockResolvedValueOnce({ title: BYPASS_CANCEL_ACTION, isCloseAffordance: true });

    expect(enforceAgentModeConsent('bypass')).toBe('auto');
    await reconcileAgentModeConsent(context);

    expect(config.mode()).toBe('auto');
    expect(config.update).toHaveBeenCalledWith(
      'agent.mode',
      'auto',
      vscode.ConfigurationTarget.Global,
    );
    await vi.waitFor(() =>
      expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
        `${PRODUCT_NAMES.code} is set to Edit and run. Bypass permissions was not turned on.`,
      ),
    );
  });

  it.each(['bypass', 'max'])(
    'announces a raw %s edit before it asks, so no key of a person who types answers it',
    async (edit) => {
      const context = new vscode.ExtensionContext();
      const config = configurationHarness('auto', 'high');
      initializeAgentModeConsent(context);
      if (edit === 'max') {
        vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
          title: BYPASS_CONFIRM_ACTION,
        });
        await setAgentModeWithConsent(context, 'bypass');
        await config.update('agent.effort', 'max');
      } else await config.update('agent.mode', 'bypass');
      vi.mocked(vscode.window.showWarningMessage).mockClear();

      if (edit === 'max') await reconcileAgentEffortConsent(context);
      else await reconcileAgentModeConsent(context);

      expect(vi.mocked(vscode.window.showWarningMessage).mock.calls).toEqual([
        [
          `${PRODUCT_NAMES.code}: ${edit === 'max' ? 'Use Max reasoning with Bypass Permissions?' : 'Turn on Bypass Permissions?'}`,
          'Review',
        ],
      ]);
      expect(edit === 'max' ? config.effort() : config.mode()).toBe(
        edit === 'max' ? 'high' : 'auto',
      );
    },
  );

  describe('while the notice about a raw edit waits', () => {
    const bypassNotice = `${PRODUCT_NAMES.code}: Turn on Bypass Permissions?`;
    const maxNotice = `${PRODUCT_NAMES.code}: Use Max reasoning with Bypass Permissions?`;
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const confirmEverything = (question: string) => ({
      title: question.startsWith('Use Max') ? MAX_BYPASS_CONFIRM_ACTION : BYPASS_CONFIRM_ACTION,
    });
    afterEach(() => vi.mocked(vscode.window.showWarningMessage).mockReset());

    it('still withdraws a consent given later, so the next raw edit asks again', async () => {
      const context = new vscode.ExtensionContext();
      const config = configurationHarness('bypass');
      initializeAgentModeConsent(context);
      const notices = noticesLikeVsCode(confirmEverything);

      await reconcileAgentControlConsent(context);
      expect(config.mode()).toBe('auto');
      expect(notices.open()).toEqual([bypassNotice]);

      await expect(setAgentModeWithConsent(context, 'bypass')).resolves.toBe(true);
      await reconcileAgentControlConsent(context);
      expect(enforceAgentModeConsent('bypass')).toBe('bypass');

      await config.update('agent.mode', 'ask');
      await reconcileAgentControlConsent(context);
      expect(enforceAgentModeConsent('bypass')).toBe('auto');

      await config.update('agent.mode', 'bypass');
      await reconcileAgentControlConsent(context);
      expect(config.mode()).toBe('auto');
      expect(notices.open()).toEqual([bypassNotice]);
    });

    it('asks once, however often the setting was written, and never what was agreed since', async () => {
      const context = new vscode.ExtensionContext();
      const config = configurationHarness('bypass');
      initializeAgentModeConsent(context);
      const modals: string[] = [];
      const notices = noticesLikeVsCode((question) => {
        modals.push(question);
        return confirmEverything(question);
      });
      await reconcileAgentControlConsent(context);
      await config.update('agent.mode', 'bypass');
      await reconcileAgentControlConsent(context);
      notices.press(bypassNotice);
      await settle();
      expect(modals).toEqual(['Turn on Bypass Permissions?']);
      expect(config.mode()).toBe('bypass');

      await config.update('agent.mode', 'auto');
      await reconcileAgentControlConsent(context);
      await config.update('agent.mode', 'bypass');
      await reconcileAgentControlConsent(context);
      await setAgentModeWithConsent(context, 'bypass');
      modals.length = 0;
      notices.press(bypassNotice);
      await settle();
      expect(modals).toEqual([]);
      expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
    });

    it('leaves the effort alone when Bypass was turned off before the notice was opened', async () => {
      const context = new vscode.ExtensionContext();
      const config = configurationHarness('auto', 'high');
      initializeAgentModeConsent(context);
      const notices = noticesLikeVsCode(confirmEverything);
      await setAgentModeWithConsent(context, 'bypass');
      await config.update('agent.effort', 'max');
      await reconcileAgentControlConsent(context);
      expect(config.effort()).toBe('high');

      await setAgentModeWithConsent(context, 'ask');
      await setAgentEffortWithConsent(context, 'low');
      notices.press(maxNotice);
      await settle();
      expect(config.effort()).toBe('low');
      expect(config.mode()).toBe('ask');
    });
  });

  it('restores a raw Settings edit only after explicit confirmation', async () => {
    const context = new vscode.ExtensionContext();
    const config = configurationHarness('bypass');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage)
      .mockResolvedValueOnce('Review' as never)
      .mockResolvedValueOnce({ title: BYPASS_CONFIRM_ACTION });

    await reconcileAgentModeConsent(context);
    await vi.waitFor(() => expect(config.update).toHaveBeenCalledTimes(2));

    expect(config.update).toHaveBeenNthCalledWith(
      1,
      'agent.mode',
      'auto',
      vscode.ConfigurationTarget.Global,
    );
    expect(config.update).toHaveBeenNthCalledWith(
      2,
      'agent.mode',
      'bypass',
      vscode.ConfigurationTarget.Global,
    );
    expect(enforceAgentModeConsent('bypass')).toBe('bypass');
  });

  it('clears durable consent when the user returns to a safe mode', async () => {
    const context = new vscode.ExtensionContext();
    const config = configurationHarness('auto');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: BYPASS_CONFIRM_ACTION,
    });
    await setAgentModeWithConsent(context, 'bypass');

    await setAgentModeWithConsent(context, 'plan');

    expect(config.mode()).toBe('plan');
    expect(enforceAgentModeConsent('bypass')).toBe('auto');
  });

  it('requires compound-risk consent before entering Max with Bypass Permissions', async () => {
    const context = new vscode.ExtensionContext();
    const config = configurationHarness('auto', 'max');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage)
      .mockResolvedValueOnce({ title: BYPASS_CONFIRM_ACTION })
      .mockResolvedValueOnce({
        title: MAX_BYPASS_CANCEL_ACTION,
        isCloseAffordance: true,
      });

    await expect(setAgentModeWithConsent(context, 'bypass')).resolves.toBe(false);

    expect(config.mode()).toBe('auto');
    expect(enforceAgentModeConsent('bypass')).toBe('auto');
    expect(vscode.window.showWarningMessage).toHaveBeenNthCalledWith(
      2,
      'Use Max reasoning with Bypass Permissions?',
      expect.objectContaining({
        modal: true,
        detail: expect.stringMatching(
          /This pairs the highest effort with an agent that runs commands, uses the network and edits granted files without asking\. It uses your plan faster and makes mistakes and prompt injection more costly\./s,
        ),
      }),
      expect.objectContaining({ title: MAX_BYPASS_CANCEL_ACTION, isCloseAffordance: true }),
      expect.objectContaining({ title: MAX_BYPASS_CONFIRM_ACTION }),
    );
  });

  it('guards Max effort while bypass is active and remembers the active-pair acknowledgement', async () => {
    const context = new vscode.ExtensionContext();
    const config = configurationHarness('auto', 'high');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: BYPASS_CONFIRM_ACTION,
    });
    await setAgentModeWithConsent(context, 'bypass');
    expect(allowedAgentEffort('max', 'bypass')).toBe('high');
    vi.mocked(vscode.window.showWarningMessage).mockClear();
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: MAX_BYPASS_CONFIRM_ACTION,
    });

    await expect(setAgentEffortWithConsent(context, 'max')).resolves.toBe(true);
    await expect(setAgentEffortWithConsent(context, 'max')).resolves.toBe(true);

    expect(config.effort()).toBe('max');
    expect(allowedAgentEffort('max', 'bypass')).toBe('max');
    expect(vscode.window.showWarningMessage).toHaveBeenCalledOnce();
  });

  it('fails a raw Max effort edit closed to High and restores it only after confirmation', async () => {
    const context = new vscode.ExtensionContext();
    const config = configurationHarness('auto', 'high');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: BYPASS_CONFIRM_ACTION,
    });
    await setAgentModeWithConsent(context, 'bypass');

    await config.update('agent.effort', 'max');
    vi.mocked(vscode.window.showWarningMessage)
      .mockResolvedValueOnce('Review' as never)
      .mockResolvedValueOnce({ title: MAX_BYPASS_CANCEL_ACTION, isCloseAffordance: true });
    await reconcileAgentEffortConsent(context);
    expect(config.effort()).toBe('high');
    await vi.waitFor(() => expect(vscode.window.showInformationMessage).toHaveBeenCalled());
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      `${PRODUCT_NAMES.code} kept high effort. Max with Bypass Permissions wasn't turned on.`,
    );

    await config.update('agent.effort', 'max');
    vi.mocked(vscode.window.showWarningMessage)
      .mockResolvedValueOnce('Review' as never)
      .mockResolvedValueOnce({ title: MAX_BYPASS_CONFIRM_ACTION });
    await reconcileAgentEffortConsent(context);
    await vi.waitFor(() => expect(config.effort()).toBe('max'));
  });

  it('requires fresh compound-risk consent after leaving the elevated pair', async () => {
    const context = new vscode.ExtensionContext();
    configurationHarness('auto', 'high');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage)
      .mockResolvedValueOnce({ title: BYPASS_CONFIRM_ACTION })
      .mockResolvedValueOnce({ title: MAX_BYPASS_CONFIRM_ACTION });
    await setAgentModeWithConsent(context, 'bypass');
    await setAgentEffortWithConsent(context, 'max');
    await setAgentEffortWithConsent(context, 'high');
    vi.mocked(vscode.window.showWarningMessage).mockClear();
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: MAX_BYPASS_CANCEL_ACTION,
      isCloseAffordance: true,
    });

    await expect(setAgentEffortWithConsent(context, 'max')).resolves.toBe(false);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledOnce();
  });

  it('serializes overlapping raw configuration events without duplicating consent prompts', async () => {
    const context = new vscode.ExtensionContext();
    const config = configurationHarness('auto', 'max');
    initializeAgentModeConsent(context);
    await config.update('agent.mode', 'bypass');
    vi.mocked(vscode.window.showWarningMessage)
      .mockResolvedValueOnce('Review' as never)
      .mockResolvedValueOnce({ title: BYPASS_CONFIRM_ACTION })
      .mockResolvedValueOnce({ title: MAX_BYPASS_CONFIRM_ACTION });

    await Promise.all([
      reconcileAgentControlConsent(context),
      reconcileAgentControlConsent(context),
    ]);

    await vi.waitFor(() => expect(config.mode()).toBe('bypass'));
    expect(config.effort()).toBe('max');
    expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(3);
  });

  it('never lets a second workspace inherit the consent a first workspace granted', async () => {
    const context = new vscode.ExtensionContext();
    openWorkspace('/trusted-project');
    const trusted = configurationHarness('auto');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: BYPASS_CONFIRM_ACTION,
    });
    await expect(setAgentModeWithConsent(context, 'bypass')).resolves.toBe(true);
    expect(trusted.mode()).toBe('bypass');
    expect(enforceAgentModeConsent('bypass')).toBe('bypass');

    openWorkspace('/cloned-hostile-repo');
    const hostile = configurationHarness('bypass');
    initializeAgentModeConsent(context);

    expect(enforceAgentModeConsent('bypass')).toBe('auto');

    vi.mocked(vscode.window.showWarningMessage).mockClear();
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: BYPASS_CANCEL_ACTION,
      isCloseAffordance: true,
    });
    await reconcileAgentModeConsent(context);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledOnce();
    expect(hostile.mode()).toBe('auto');
    expect(enforceAgentModeConsent('bypass')).toBe('auto');
  });

  it('keeps consent for the workspace that granted it across a reload', async () => {
    const context = new vscode.ExtensionContext();
    openWorkspace('/trusted-project');
    configurationHarness('auto');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: BYPASS_CONFIRM_ACTION,
    });
    await setAgentModeWithConsent(context, 'bypass');

    configurationHarness('bypass');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage).mockClear();
    await reconcileAgentModeConsent(context);

    expect(enforceAgentModeConsent('bypass')).toBe('bypass');
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });

  it('records the consent in workspace state and leaves device-global state empty', async () => {
    const context = new vscode.ExtensionContext();
    openWorkspace('/trusted-project');
    configurationHarness('auto');
    initializeAgentModeConsent(context);
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValueOnce({
      title: BYPASS_CONFIRM_ACTION,
    });
    await setAgentModeWithConsent(context, 'bypass');

    expect(context.globalState.get(BYPASS_CONSENT_STATE_KEY)).toBeUndefined();
    expect(context.workspaceState.get(BYPASS_CONSENT_STATE_KEY)).toEqual({
      version: expect.any(Number),
      workspace: expect.stringContaining('/trusted-project'),
    });
  });
});
