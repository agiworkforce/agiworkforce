import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
type UiModule = typeof import('@agiworkforce/ui');

type ConfirmRequest = { title: string; description: string; onConfirm: () => unknown };

const confirmStub = vi.hoisted(() => ({
  confirm: vi.fn(),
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

const stepUp = vi.hoisted(() => ({ sendWithStepUp: vi.fn(async () => ({})) }));
vi.mock('./staff-admin-request', () => stepUp);
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: vi.fn(), dialog: null }),
}));

import UsagePromotionsPanel from './UsagePromotionsPanel';

const PROMOTION = {
  id: 'code-week',
  kind: 'limit_uplift',
  description: 'More room for code week',
  enabled: true,
  startsAt: '2026-10-22T00:00:00.000Z',
  endsAt: '2099-10-31T00:00:00.000Z',
  plans: ['premium'],
  costCeilingCredits: 200_000,
  committedCredits: 1_000,
  version: 3,
  updatedAt: '2026-10-22T00:00:00.000Z',
  upliftPercent: 50,
  upliftWindows: ['weekly'],
  upliftWorkloads: ['code'],
};

function lastConfirm(): ConfirmRequest {
  const call = confirmStub.confirm.mock.calls.at(-1);
  if (!call) throw new Error('no confirmation was asked');
  return call[0] as ConfirmRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  http.requestJson.mockResolvedValue({ promotions: [PROMOTION], plans: ['premium', 'max'] });
});

describe('UsagePromotionsPanel', () => {
  it('lists each promotion with what it does, its window and what it has given away', async () => {
    render(<UsagePromotionsPanel />);

    const row = (await screen.findByText('Code week')).closest('tr')!;
    expect(row).toHaveTextContent('Running');
    expect(row).toHaveTextContent('Raises the weekly limit by 50%');
    expect(row).toHaveTextContent('1,000 of 200,000 credits');
  });

  it('says the list could not load when the answer is not a promotion list', async () => {
    http.requestJson.mockResolvedValue({});
    render(<UsagePromotionsPanel />);

    expect(await screen.findByText('Could not read the usage promotions.')).toBeVisible();
  });

  it('asks before an edit is saved, naming what it gives away, and sends nothing until confirmed', async () => {
    render(<UsagePromotionsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Raise by, percent'), { target: { value: '75' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save promotion' }));

    expect(stepUp.sendWithStepUp).not.toHaveBeenCalled();
    expect(lastConfirm().title).toBe('Save changes to code-week?');
    expect(lastConfirm().description).toContain('up to 200,000 credits');
    expect(lastConfirm().description).toContain(
      "credits of usage at our cost. Turning it off later doesn't take back what was given.",
    );
  });

  it('saves with a proof bound to the promotion once confirmed, at the version it was loaded', async () => {
    render(<UsagePromotionsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Raise by, percent'), { target: { value: '75' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save promotion' }));

    await lastConfirm().onConfirm();

    expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
      expect.anything(),
      '/api/admin/usage-promotions',
      'PUT',
      {
        expectedVersion: 3,
        promotion: expect.objectContaining({
          id: 'code-week',
          kind: 'limit_uplift',
          upliftPercent: 75,
          plans: ['premium'],
          costCeilingCredits: 200_000,
        }),
      },
      'code-week',
      expect.any(String),
    );
  });

  it('creates a new promotion with no expected version, behind a confirmation', async () => {
    render(<UsagePromotionsPanel />);
    await screen.findByText('Code week');
    fireEvent.change(screen.getByLabelText(/Name, lowercase/), {
      target: { value: 'launch-week' },
    });
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '2027-01-01T00:00' } });
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '2027-01-08T00:00' } });
    fireEvent.change(screen.getByLabelText('Most it may give away, in credits'), {
      target: { value: '5000' },
    });
    fireEvent.click(within(screen.getByRole('group', { name: 'Plans' })).getByLabelText('max'));

    fireEvent.click(screen.getByRole('button', { name: 'Create promotion' }));
    expect(stepUp.sendWithStepUp).not.toHaveBeenCalled();
    expect(lastConfirm().title).toBe('Create launch-week?');
    expect(lastConfirm().description).toContain('It is off, so nothing changes for anyone');

    await lastConfirm().onConfirm();

    expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
      expect.anything(),
      '/api/admin/usage-promotions',
      'PUT',
      {
        expectedVersion: null,
        promotion: expect.objectContaining({ id: 'launch-week', plans: ['max'] }),
      },
      'launch-week',
      expect.any(String),
    );
  });

  it('shows the server refusal and keeps the form when a save fails', async () => {
    stepUp.sendWithStepUp.mockRejectedValueOnce(
      new Error('The promotion changed since it was loaded.'),
    );
    render(<UsagePromotionsPanel />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save promotion' }));

    await lastConfirm().onConfirm();

    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument());
    expect(screen.getByText('Editing code-week')).toBeVisible();
  });

  it('lists the promotions but offers no edit and no form to a role that only reads plans', async () => {
    render(<UsagePromotionsPanel readOnly />);

    await screen.findByText('Code week');
    expect(screen.getByText('You can read this. Changing it needs the CEO.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();
    expect(screen.queryByText('New promotion')).not.toBeInTheDocument();
  });
});

describe('UsagePromotionsPanel master switch', () => {
  it('shows promotions off and turns them on only after a confirmation that names what it gives', async () => {
    http.requestJson.mockResolvedValue({
      promotions: [PROMOTION],
      plans: ['premium', 'max'],
      switch: { on: false, targetingRules: 0, lastChange: null },
    });
    render(<UsagePromotionsPanel />);
    const card = await screen.findByTestId('usage-promotions-switch');
    expect(card).toHaveTextContent('Off');
    expect(card).toHaveTextContent(
      'Off: no banked reset or uplift works, even for an active promotion.',
    );

    fireEvent.click(within(card).getByRole('button', { name: 'Turn promotions on' }));
    expect(stepUp.sendWithStepUp).not.toHaveBeenCalled();
    expect(lastConfirm().description).toMatch(
      /Accounts can use their banked resets, and uplifts raise their limits, up to each promotion['’]s ceiling\. Applies from the next request\./,
    );

    await lastConfirm().onConfirm();
    expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
      expect.anything(),
      '/api/admin/usage-promotions',
      'POST',
      { on: true },
      'usage_promotions_on',
      expect.any(String),
    );
  });

  it('offers no switch to a read-only viewer and says when the switch cannot be read', async () => {
    http.requestJson.mockResolvedValue({ promotions: [PROMOTION], plans: ['premium'] });
    render(<UsagePromotionsPanel readOnly />);
    const card = await screen.findByTestId('usage-promotions-switch');
    expect(card).toHaveTextContent('Unknown');
    expect(within(card).queryByRole('button')).toBeNull();
  });
});
