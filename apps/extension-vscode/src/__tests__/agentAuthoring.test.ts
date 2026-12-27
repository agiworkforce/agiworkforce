import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { agentFile, createAgent } from '../features/surfaces/agentAuthoring';
import { manageAgents } from '../features/surfaces/capabilityManagement';
import {
  CliCapabilityAdapter,
  type CliCapabilityAdapter as Adapter,
} from '../features/surfaces/cliCapabilities';
import type { LocalRuntimePool } from '../integrations/localRuntimePool';

const DESCRIPTION =
  'Use before a release: checks the notes,\n the version and each "breaking" change';

describe('the file a new agent starts from', () => {
  it('is the one the CLI test reads back with the same name and description', async () => {
    const fixture = path.join(__dirname, 'fixtures', 'release-reviewer.agent.txt');
    expect(agentFile('release-reviewer', DESCRIPTION)).toBe(await fs.readFile(fixture, 'utf8'));
  });

  it('keeps a quote at either end, which the CLI strips when it is a straight one', () => {
    expect(agentFile('a', "'quoted'")).toContain('description: "‘quoted’"');
    expect(agentFile('a', '"quoted"')).toContain('description: "“quoted”"');
  });
});

describe('creating an agent', () => {
  let home: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'agi-agents-'));
    vi.stubEnv('AGIWORKFORCE_HOME', home);
    vi.mocked(vscode.window.showQuickPick).mockImplementation(
      (async (items: readonly { root: string }[]) => items[0]) as never,
    );
    vi.mocked(vscode.window.showInputBox)
      .mockResolvedValueOnce('release-reviewer')
      .mockResolvedValueOnce(DESCRIPTION);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.mocked(vscode.window.showInputBox).mockReset();
    vi.mocked(vscode.window.showQuickPick).mockReset();
    await fs.rm(home, { recursive: true, force: true });
  });

  it('writes it to the personal agents folder and opens it', async () => {
    vi.mocked(vscode.workspace.fs.stat).mockRejectedValueOnce(new Error('no such file'));

    await expect(createAgent()).resolves.toBe(true);

    const [file, bytes] = vi.mocked(vscode.workspace.fs.writeFile).mock.calls[0]!;
    expect(file.fsPath).toBe(path.join(home, 'agents', 'release-reviewer.md'));
    expect(Buffer.from(bytes).toString('utf8')).toBe(agentFile('release-reviewer', DESCRIPTION));
    expect(vscode.window.showTextDocument).toHaveBeenCalledWith(file);
  });

  it('never writes over an agent that is already there', async () => {
    vi.mocked(vscode.workspace.fs.stat).mockResolvedValueOnce({} as vscode.FileStat);

    await expect(createAgent()).resolves.toBe(false);

    expect(vscode.workspace.fs.writeFile).not.toHaveBeenCalled();
  });
});

describe('the list of agents', () => {
  const agent = {
    name: 'reviewer',
    description: 'Reads a change',
    scope: 'project',
    path: '/workspace/.agiworkforce/agents/reviewer.md',
    trusted: true,
    overridden: false,
  };

  async function open(agents: unknown[]) {
    const call = vi.fn(async () => ({ status: 'ok', value: { agents } }));
    const adapter = { offers: vi.fn(async () => true), call } as unknown as Adapter;
    const managed = manageAgents(adapter);
    await vi.waitFor(() => expect(lastPick().items.length).toBeGreaterThan(agents.length));
    return { managed, pick: lastPick() };
  }

  const lastPick = () => vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)!.value;

  async function remove(answer: string | undefined): Promise<void> {
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue(answer as never);
    const { managed, pick } = await open([agent]);
    const item = pick.items[1];
    const button = item.buttons.find(
      (candidate: vscode.QuickInputButton) => candidate.tooltip === 'Remove',
    );
    pick.fire('itemButton', { item, button });
    await vi.waitFor(() => expect(lastPick()).not.toBe(pick));
    lastPick().hide();
    await managed;
  }

  beforeEach(() => vi.clearAllMocks());

  it('says which ones are not used and why, and what each may do', async () => {
    const { managed, pick } = await open([
      { ...agent, tools: ['read_file', 'grep'] },
      { ...agent, name: 'waiting', trusted: false },
      { ...agent, name: 'hidden', overridden: true },
      { ...agent, name: 'from-plugin', scope: 'plugin' },
    ]);

    expect(pick.items[1]).toMatchObject({
      label: '$(pass-filled) reviewer',
      description: 'This project',
      detail: 'Reads a change · Only uses read_file, grep',
    });
    expect(pick.items[2].label).toBe('$(circle-large-outline) waiting');
    expect(pick.items[2].detail).toContain('until you trust this folder');
    expect(pick.items[3].detail).toContain('another agent has this name');
    expect(pick.items[4].buttons.map((button: vscode.QuickInputButton) => button.tooltip)).toEqual([
      'Open agent file',
    ]);
    pick.hide();
    await managed;
  });

  it('moves a file to the Trash only after a question that names it', async () => {
    await remove(undefined);
    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      'Remove the agent “reviewer”?',
      expect.objectContaining({ modal: true, detail: expect.stringContaining(agent.path) }),
      'Remove',
    );
    expect(vscode.workspace.fs.delete).not.toHaveBeenCalled();

    await remove('Remove');
    expect(vscode.workspace.fs.delete).toHaveBeenCalledWith(
      expect.objectContaining({ fsPath: agent.path }),
      { useTrash: true },
    );
  });

  it('is refused in words by a CLI that has no such list, which is never asked', async () => {
    const listAgents = vi.fn();
    const adapter = new CliCapabilityAdapter(
      {
        forWorkspace: () => ({
          initialize: async () => ({ capabilities: { hooks: true } }),
          listAgents,
        }),
      } as unknown as LocalRuntimePool,
      '/workspace',
    );

    await expect(adapter.call('agents')).resolves.toEqual({
      status: 'unavailable',
      reason: 'The AGI CLI for this workspace does not offer custom agents.',
    });
    expect(listAgents).not.toHaveBeenCalled();
  });
});
