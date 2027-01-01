import { describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { manageProviderKeys } from '../features/surfaces/capabilityManagement';
import type { CliCapabilityAdapter } from '../features/surfaces/cliCapabilities';

describe('the provider key list', () => {
  it('says once, above the providers, where the keys are saved', async () => {
    const storage = 'a private file on this computer';
    const call = vi.fn(async () => ({
      status: 'ok',
      value: {
        storage,
        providers: [
          { provider: 'first', label: 'First', envVar: 'FIRST_API_KEY', configured: true },
          { provider: 'second', label: 'Second', envVar: 'SECOND_API_KEY', configured: false },
        ],
      },
    }));
    void manageProviderKeys({ call } as unknown as CliCapabilityAdapter);
    const items = await vi.waitFor(() => {
      const pick = vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)?.value;
      expect(pick?.items).toHaveLength(3);
      return pick!.items as vscode.QuickPickItem[];
    });
    expect(items[0]).toMatchObject({
      label: `Keys are saved in ${storage}.`,
      kind: vscode.QuickPickItemKind.Separator,
    });
    expect(items.slice(1).map((item) => item.detail)).toEqual([
      'Can also be read from FIRST_API_KEY',
      'Can also be read from SECOND_API_KEY',
    ]);
  });
});
