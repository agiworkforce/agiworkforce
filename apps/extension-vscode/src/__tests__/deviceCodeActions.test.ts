import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import {
  COPY_SIGN_IN_CODE_COMMAND,
  COPY_SIGN_IN_LINK_COMMAND,
  cancelPendingSignIn,
  currentPendingSignIn,
  onDidChangePendingSignIn,
  presentDeviceCode,
  resetDeviceCodePromptForTests,
} from '../features/account-auth/deviceCodeActions';

function registeredCommand(id: string): () => Promise<void> {
  const call = vi
    .mocked(vscode.commands.registerCommand)
    .mock.calls.find(([command]) => command === id);
  if (!call) throw new Error(`${id} was not registered`);
  return call[1] as () => Promise<void>;
}

describe('device sign-in code prompt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDeviceCodePromptForTests();
  });

  it('puts the code and its actions in the progress text, with no separate message', () => {
    const prompt = presentDeviceCode('39RP-3UBB', 'https://example.test/device', 'opened');

    expect(prompt.message).toBe(
      `Approve code 39RP-3UBB in your browser. [Copy code](command:${COPY_SIGN_IN_CODE_COMMAND}), [Open the sign-in page](https://example.test/device)`,
    );
    expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
    expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
  });

  it('has no links but its own, whatever the code says', () => {
    const prompt = presentDeviceCode('[A](command:x)', 'https://example.test/device', 'opened');
    expect(prompt.message.match(/\]\([^)]*\)/gu)).toEqual([
      `](command:${COPY_SIGN_IN_CODE_COMMAND})`,
      '](https://example.test/device)',
    ]);
  });

  it('names the link to open by hand when the page did not open', () => {
    const prompt = presentDeviceCode(
      '39RP-3UBB',
      'https://example.test/device',
      'not-opened',
      'The approval page opens in the browser on this computer.',
    );

    expect(prompt.message).toContain('The sign-in page did not open.');
    expect(prompt.message).toContain('[Open the sign-in page](https://example.test/device)');
    expect(prompt.message).toContain(`[Copy link](command:${COPY_SIGN_IN_LINK_COMMAND})`);
    expect(prompt.message).toContain('approve code 39RP-3UBB');
  });

  it('copies only the code while the sign-in is pending', async () => {
    presentDeviceCode('39RP-3UBB', 'https://example.test/device', 'opened');
    const write = vi.spyOn(vscode.env.clipboard, 'writeText').mockResolvedValue(undefined);

    await registeredCommand(COPY_SIGN_IN_CODE_COMMAND)();

    expect(write).toHaveBeenCalledWith('39RP-3UBB');
    expect(vscode.env.openExternal).not.toHaveBeenCalled();
  });

  it('copies the sign-in link when asked for the link', async () => {
    presentDeviceCode('39RP-3UBB', 'https://example.test/device', 'not-opened');
    const write = vi.spyOn(vscode.env.clipboard, 'writeText').mockResolvedValue(undefined);

    await registeredCommand(COPY_SIGN_IN_LINK_COMMAND)();

    expect(write).toHaveBeenCalledWith('https://example.test/device');
  });

  it('stops offering the code once the sign-in settled', async () => {
    const prompt = presentDeviceCode('39RP-3UBB', 'https://example.test/device', 'opened');
    const write = vi.spyOn(vscode.env.clipboard, 'writeText').mockResolvedValue(undefined);
    prompt.settle();

    await registeredCommand(COPY_SIGN_IN_CODE_COMMAND)();

    expect(write).not.toHaveBeenCalled();
    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      'That sign-in has ended. Start it again to get a new code.',
    );
  });

  it('a settled earlier sign-in does not end the one that replaced it', async () => {
    const first = presentDeviceCode('AAAA-1111', 'https://example.test/device?1', 'opened');
    presentDeviceCode('BBBB-2222', 'https://example.test/device?2', 'opened');
    const write = vi.spyOn(vscode.env.clipboard, 'writeText').mockResolvedValue(undefined);
    first.settle();

    await registeredCommand(COPY_SIGN_IN_CODE_COMMAND)();

    expect(write).toHaveBeenCalledWith('BBBB-2222');
  });

  it('registers each copy command once across sign-ins', () => {
    presentDeviceCode('AAAA-1111', 'https://example.test/device', 'opened');
    presentDeviceCode('BBBB-2222', 'https://example.test/device', 'opened');

    const ids = vi.mocked(vscode.commands.registerCommand).mock.calls.map(([id]) => id);
    expect(ids.filter((id) => id === COPY_SIGN_IN_CODE_COMMAND)).toHaveLength(1);
    expect(ids.filter((id) => id === COPY_SIGN_IN_LINK_COMMAND)).toHaveLength(1);
  });

  it('tells surfaces a sign-in is waiting, then that it ended', () => {
    const seen: unknown[] = [];
    const subscription = onDidChangePendingSignIn((view) => seen.push(view));
    const prompt = presentDeviceCode('39RP-3UBB', 'https://example.test/device', 'opened');
    expect(currentPendingSignIn()).toEqual({
      userCode: '39RP-3UBB',
      verificationUrl: 'https://example.test/device',
    });
    prompt.settle();
    subscription.dispose();

    expect(seen).toEqual([
      { userCode: '39RP-3UBB', verificationUrl: 'https://example.test/device' },
      null,
    ]);
    expect(currentPendingSignIn()).toBeNull();
  });

  it('lets a surface cancel the waiting sign-in once', () => {
    const prompt = presentDeviceCode('39RP-3UBB', 'https://example.test/device', 'opened');
    let cancelled = 0;
    prompt.onCancel(() => {
      cancelled += 1;
    });

    expect(cancelPendingSignIn()).toBe(true);
    expect(cancelPendingSignIn()).toBe(false);
    expect(cancelled).toBe(1);
    expect(prompt.isCancelled()).toBe(true);
    prompt.settle();
    expect(cancelPendingSignIn()).toBe(false);
  });
});
