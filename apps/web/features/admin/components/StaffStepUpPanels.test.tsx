import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
type UiModule = typeof import('@agiworkforce/ui');

type ConfirmRequest = { title: string; description: string; onConfirm: () => unknown };

const confirmStub = vi.hoisted(() => ({ confirm: vi.fn(), dialog: null as React.ReactNode }));

vi.mock('@agiworkforce/ui', async (importOriginal) => ({
  ...(await importOriginal<UiModule>()),
  useConfirmAction: () => confirmStub,
}));

const http = vi.hoisted(() => ({ requestJson: vi.fn() }));
vi.mock('@/shared/utils/request-json', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...http,
}));

const stepUp = vi.hoisted(() => ({
  sendWithStepUp: vi.fn(async () => ({ program: PROGRAM, archived: [], retained: [] })),
}));
vi.mock('./staff-admin-request', () => stepUp);
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: vi.fn(), dialog: null }),
}));

import FlagMaintenancePanel from './FlagMaintenancePanel';
import FreeProgramPanel from './FreeProgramPanel';

const PROGRAM = {
  settings: {
    cohortEnabled: true,
    cohortMaxAccounts: 20,
    cohortEndsAt: '2027-01-31T00:00:00.000Z',
    disabledProviders: [],
    disabledFeatures: [],
  },
  cohortMembers: 3,
  outsideCohortMode: null,
  lastChange: null,
  rollback: null,
};

function lastConfirm(): ConfirmRequest {
  const call = confirmStub.confirm.mock.calls.at(-1);
  if (!call) throw new Error('no confirmation was asked');
  return call[0] as ConfirmRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('FreeProgramPanel', () => {
  it('asks first, then sends the change with a proof bound to the programme', async () => {
    http.requestJson.mockResolvedValue({ program: PROGRAM });
    render(<FreeProgramPanel />);

    fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

    expect(stepUp.sendWithStepUp).not.toHaveBeenCalled();
    expect(lastConfirm().title).toBe('Change the Free program?');
    await lastConfirm().onConfirm();
    expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
      expect.anything(),
      '/api/admin/free-program',
      'POST',
      expect.objectContaining({ action: 'set' }),
      'free_program',
      expect.any(String),
    );
  });
});

describe('FlagMaintenancePanel', () => {
  it('asks first, then archives the stale flags with a proof bound to the clean-up', async () => {
    http.requestJson.mockResolvedValue({
      stale: [{ key: 'old.flag', reason: 'expired', ageDays: 90, killSwitch: false }],
      misconfigured: [],
      staleAfterDays: 60,
    });
    render(<FlagMaintenancePanel />);

    fireEvent.click(await screen.findByRole('button', { name: 'Archive stale flags' }));

    expect(stepUp.sendWithStepUp).not.toHaveBeenCalled();
    expect(lastConfirm().title).toBe('Archive 1 stale flag(s)?');
    await lastConfirm().onConfirm();
    expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
      expect.anything(),
      '/api/admin/feature-flags/stale',
      'POST',
      {},
      'stale-flags',
      expect.any(String),
    );
  });
});
