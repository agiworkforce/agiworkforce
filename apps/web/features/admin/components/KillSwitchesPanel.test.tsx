import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
type UiModule = typeof import('@agiworkforce/ui');

type ConfirmRequest = { title: string; description: string; onConfirm: () => unknown };

const confirmStub = vi.hoisted(() => ({
  confirm: vi.fn((request: ConfirmRequest) => {
    void request.onConfirm();
  }),
  dialog: null as React.ReactNode,
}));

vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<UiModule>()),
  useConfirmAction: () => confirmStub,
}));

const http = vi.hoisted(() => ({ requestJson: vi.fn() }));
vi.mock('@/shared/utils/request-json', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...http,
}));
const stepUp = vi.hoisted(() => ({ sendWithStepUp: vi.fn(async () => ({ flag: {} })) }));
vi.mock('./staff-admin-request', () => stepUp);
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: vi.fn(), dialog: null }),
}));

import KillSwitchesPanel from './KillSwitchesPanel';

const CHANGE = {
  actorId: 'user_admin',
  actorLabel: 'ops@example.com',
  at: '2026-11-30T10:00:00.000Z',
  status: 'restored',
  before: ['engaged'],
  after: ['released'],
};

beforeEach(() => {
  vi.clearAllMocks();
  http.requestJson.mockImplementation(async (_url: string, init?: { method?: string }) => {
    if (init?.method) return { flag: {} };
    return {
      active: [
        {
          key: 'model.some-model',
          scope: 'model',
          subject: 'some-model',
          global: true,
          versionRules: [],
          lastChange: { ...CHANGE, status: 'killed', before: ['released'], after: ['engaged'] },
        },
      ],
      recent: [
        {
          key: 'capability.can_use_voice',
          scope: 'capability',
          subject: 'can_use_voice',
          lastChange: CHANGE,
        },
      ],
      capabilities: ['can_use_voice', 'can_use_browser'],
    };
  });
});

function sent(): unknown[] {
  return stepUp.sendWithStepUp.mock.calls.map((call) => (call as unknown[])[3]);
}

function proofTargets(): unknown[] {
  return stepUp.sendWithStepUp.mock.calls.map((call) => (call as unknown[])[4]);
}

describe('KillSwitchesPanel', () => {
  it('says the list could not load when the answer is not a kill switch list', async () => {
    http.requestJson.mockResolvedValueOnce({});
    render(<KillSwitchesPanel />);
    expect(await screen.findByText('Could not load the kill switches.')).toBeVisible();
  });

  it('switches a capability off only after the phrase naming it is typed', async () => {
    render(<KillSwitchesPanel />);
    await screen.findByText('Switched off now');
    fireEvent.change(screen.getByLabelText('Capability'), { target: { value: 'can_use_browser' } });
    const button = screen.getByRole('button', { name: 'Switch off' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Type turn off can_use_browser to confirm/), {
      target: { value: 'turn off can_use_browser' },
    });
    fireEvent.click(button);

    await waitFor(() =>
      expect(sent()).toEqual([
        {
          scope: 'capability',
          subject: 'can_use_browser',
          engaged: true,
          confirm: 'turn off can_use_browser',
        },
      ]),
    );
    expect(proofTargets()).toEqual(['capability:can_use_browser']);
    expect(confirmStub.confirm.mock.calls[0]?.[0].description).toMatch(/loses this capability/);
  });

  it('shows who switched a subject off and switches it back on', async () => {
    render(<KillSwitchesPanel />);
    const row = await screen.findByRole('group', { name: 'model some-model' });
    expect(within(row).getByText(/Switched off by ops@example.com/)).toBeTruthy();
    const switchBackOn = within(row).getByRole('button', {
      name: 'Switch back on',
    }) as HTMLButtonElement;
    expect(switchBackOn.disabled).toBe(true);
    fireEvent.change(within(row).getByLabelText(/Type turn on some-model to switch back on/), {
      target: { value: 'turn on some-model' },
    });
    fireEvent.click(switchBackOn);
    await waitFor(() =>
      expect(sent()).toEqual([
        { scope: 'model', subject: 'some-model', engaged: false, confirm: 'turn on some-model' },
      ]),
    );
    expect(proofTargets()).toEqual(['model:some-model']);
    expect(confirmStub.confirm).toHaveBeenCalledTimes(1);
  });

  it('rolls a release back by switching off again, behind the phrase', async () => {
    render(<KillSwitchesPanel />);
    const row = await screen.findByRole('group', { name: 'Recent capability can_use_voice' });
    fireEvent.change(within(row).getByLabelText(/Type turn off can_use_voice to roll back/), {
      target: { value: 'turn off can_use_voice' },
    });
    fireEvent.click(within(row).getByRole('button', { name: 'Roll back: switch off again' }));
    await waitFor(() =>
      expect(sent()).toEqual([
        {
          scope: 'capability',
          subject: 'can_use_voice',
          engaged: true,
          confirm: 'turn off can_use_voice',
        },
      ]),
    );
  });

  it('rolls a switch-off back on behind the phrase for switching on', async () => {
    http.requestJson.mockImplementation(async () => ({
      active: [
        {
          key: 'capability.can_use_voice',
          scope: 'capability',
          subject: 'can_use_voice',
          global: false,
          versionRules: [],
          lastChange: null,
        },
      ],
      recent: [
        {
          key: 'capability.can_use_voice',
          scope: 'capability',
          subject: 'can_use_voice',
          lastChange: { ...CHANGE, status: 'killed', before: ['released'], after: ['engaged'] },
        },
      ],
      capabilities: ['can_use_voice'],
    }));
    render(<KillSwitchesPanel />);
    const row = await screen.findByRole('group', { name: 'Recent capability can_use_voice' });
    const rollBack = within(row).getByRole('button', {
      name: 'Roll back: switch back on',
    }) as HTMLButtonElement;
    expect(rollBack.disabled).toBe(true);
    fireEvent.change(within(row).getByLabelText(/Type turn on can_use_voice to roll back/), {
      target: { value: 'turn on can_use_voice' },
    });
    fireEvent.click(rollBack);
    await waitFor(() =>
      expect(sent()).toEqual([
        {
          scope: 'capability',
          subject: 'can_use_voice',
          engaged: false,
          confirm: 'turn on can_use_voice',
        },
      ]),
    );
  });
});
