import { afterEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';

import {
  chooseSessionTools,
  type SessionPermissions,
} from '../features/surfaces/capabilityManagement';
import { CliCapabilityAdapter } from '../features/surfaces/cliCapabilities';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';

const EDITOR_TOOLS = ['editor_problems', 'editor_tabs', 'editor_terminal'];

function cli(capabilities: Record<string, boolean>): CliCapabilityAdapter {
  const runtime = { initialize: async () => ({ capabilities }) };
  return new CliCapabilityAdapter(
    { forWorkspace: () => runtime } as unknown as LocalRuntimePool,
    '/workspace',
  );
}

function session(off: readonly string[]) {
  const setDisallowedTools = vi.fn<SessionPermissions['setDisallowedTools']>();
  return { mode: () => 'auto' as const, disallowedTools: () => off, setDisallowedTools };
}

/** Ticks what is ticked already, like pressing OK without a change. */
function acceptAsShown(): { labels: () => string[] } {
  let labels: string[] = [];
  vi.mocked(vscode.window.showQuickPick).mockImplementationOnce((async (
    items: Array<{ label: string; picked: boolean }>,
  ) => {
    labels = items.map((item) => item.label);
    return items.filter((item) => item.picked);
  }) as never);
  return { labels: () => labels };
}

describe('Tools for this session', () => {
  afterEach(() => vi.clearAllMocks());

  it('offers the editor tools only when the CLI has them', async () => {
    const current = acceptAsShown();
    await chooseSessionTools(cli({ turnToolFilters: true, editorContext: true }), session([]));
    expect(current.labels()).toContain('Editor');

    const older = acceptAsShown();
    await chooseSessionTools(cli({ turnToolFilters: true }), session([]));
    expect(older.labels()).toContain('Shell commands');
    expect(older.labels()).not.toContain('Editor');
  });

  it('keeps the editor tools off when they were off and the row is not shown', async () => {
    acceptAsShown();
    const chat = session(['Bash', ...EDITOR_TOOLS]);
    await chooseSessionTools(cli({ turnToolFilters: true }), chat);
    expect(chat.setDisallowedTools).toHaveBeenCalledWith(['Bash', ...EDITOR_TOOLS]);
  });
});
