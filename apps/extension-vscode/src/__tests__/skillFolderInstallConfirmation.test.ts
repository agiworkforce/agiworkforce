import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { manageSkills } from '../features/surfaces/capabilityManagement';
import type { CliCapabilityAdapter } from '../features/surfaces/cliCapabilities';

const FOLDER = '/Users/example/skills/release-notes';

function adapterOffering(): { adapter: CliCapabilityAdapter; call: ReturnType<typeof vi.fn> } {
  const call = vi.fn(async (method: string) =>
    method === 'skills'
      ? { status: 'ok', value: { skills: [], projectSkillsDigest: '' } }
      : { status: 'ok', value: undefined },
  );
  return {
    adapter: { offers: vi.fn(async () => true), call } as unknown as CliCapabilityAdapter,
    call,
  };
}

async function chooseInstall(adapter: CliCapabilityAdapter): Promise<void> {
  const managed = manageSkills(adapter);
  await vi.waitFor(() => {
    const pick = vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)?.value;
    expect(pick?.items.map((item: vscode.QuickPickItem) => item.label)).toContain(
      '$(cloud-download) Install a skill',
    );
  });
  const pick = vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)?.value;
  pick.selectedItems = pick.items.filter(
    (item: vscode.QuickPickItem) => item.label === '$(cloud-download) Install a skill',
  );
  pick.fire('accept');
  await vi.waitFor(() => expect(vscode.window.showOpenDialog).toHaveBeenCalled());
  await vi.waitFor(() => expect(vscode.window.showWarningMessage).toHaveBeenCalled());
  const reopened = vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)?.value;
  reopened?.hide();
  await managed;
}

describe('installing a skill from a folder (VSCODE-SKILL-FOLDER-TRUST-CONFIRMATION-01)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(vscode.window.showOpenDialog).mockResolvedValue([vscode.Uri.file(FOLDER)]);
  });

  it('asks first, naming the folder and what the skill can do, and installs nothing when declined', async () => {
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue(undefined as never);
    const { adapter, call } = adapterOffering();

    await chooseInstall(adapter);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining(FOLDER),
      expect.objectContaining({
        modal: true,
        detail: expect.stringContaining('with your permissions'),
      }),
      'Install',
    );
    expect(call).not.toHaveBeenCalledWith('skillsInstall', expect.anything());
  });

  it('installs the chosen folder once the person confirms', async () => {
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue('Install' as never);
    const { adapter, call } = adapterOffering();

    await chooseInstall(adapter);

    expect(call).toHaveBeenCalledWith('skillsInstall', FOLDER);
  });
});

describe('an action that runs inside an open list', () => {
  it('runs once however often Return is pressed while it works', async () => {
    const skill = { name: 'notes', consented: false, enabled: true, scope: 'project' };
    let finish!: () => void;
    const consented = new Promise<{ status: 'ok' }>((resolve) => {
      finish = () => resolve({ status: 'ok' });
    });
    const call = vi.fn((method: string) =>
      method === 'skills'
        ? Promise.resolve({
            status: 'ok',
            value: {
              skills: [
                {
                  ...skill,
                  path: '/w/notes/SKILL.md',
                  description: 'Notes',
                  missingTools: [],
                  missingEnvVars: [],
                  requiredTools: [],
                  requiredEnvVars: [],
                },
              ],
              projectSkillsDigest: 'digest',
            },
          })
        : consented,
    );
    const managed = manageSkills({
      offers: vi.fn(async () => false),
      call,
    } as unknown as CliCapabilityAdapter);
    const allow = '$(shield) Allow this folder’s project skills';
    await vi.waitFor(() => {
      const open = vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)?.value;
      expect(open?.items.map((item: vscode.QuickPickItem) => item.label)).toContain(allow);
    });
    const pick = vi.mocked(vscode.window.createQuickPick).mock.results.at(-1)?.value;
    pick.selectedItems = pick.items.filter((item: vscode.QuickPickItem) => item.label === allow);

    pick.fire('accept');
    pick.fire('accept');
    pick.fire('accept');
    finish();
    await vi.waitFor(() => expect(call.mock.calls.filter(([m]) => m === 'skills')).toHaveLength(2));
    pick.hide();
    await managed;

    expect(call.mock.calls.filter(([method]) => method === 'skillsConsent')).toHaveLength(1);
  });
});
