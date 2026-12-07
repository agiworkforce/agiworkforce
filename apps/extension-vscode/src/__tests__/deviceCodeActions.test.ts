import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { offerDeviceCodeActions } from '../features/account-auth/deviceCodeActions';

describe('device sign-in code actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the code with Copy code and Open browser', () => {
    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce(undefined as never);

    offerDeviceCodeActions('39RP-3UBB', 'https://example.test/device');

    expect(vscode.window.showInformationMessage).toHaveBeenCalledWith(
      'Your sign-in code is 39RP-3UBB',
      'Copy code',
      'Open browser',
    );
  });

  it('copies only the code when asked to copy', async () => {
    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce('Copy code' as never);
    const write = vi.spyOn(vscode.env.clipboard, 'writeText').mockResolvedValue(undefined);

    offerDeviceCodeActions('39RP-3UBB', 'https://example.test/device');
    await vi.waitFor(() => expect(write).toHaveBeenCalledWith('39RP-3UBB'));
    expect(vscode.env.openExternal).not.toHaveBeenCalled();
  });

  it('opens the verification page when asked to open the browser', async () => {
    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce('Open browser' as never);

    offerDeviceCodeActions('39RP-3UBB', 'https://example.test/device');
    await vi.waitFor(() => expect(vscode.env.openExternal).toHaveBeenCalledTimes(1));
    expect(vi.mocked(vscode.env.openExternal).mock.calls[0]?.[0].toString()).toBe(
      'https://example.test/device',
    );
  });
});
