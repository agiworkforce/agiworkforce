import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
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
const stepUp = vi.hoisted(() => ({
  sendWithStepUp: vi.fn(async (..._args: unknown[]) => ({ overrides: [] })),
}));
vi.mock('./staff-admin-request', () => stepUp);
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: vi.fn(), dialog: null }),
}));

import {
  routeOverrideStepUpScope,
  routeRollbackStepUpScope,
} from '@agiworkforce/cloud-contracts/staff-console';
import RoutingControlPanel from './RoutingControlPanel';

const MODEL = 'model-under-test';
const HEALTH = {
  available: true,
  sampleCount: 40,
  successRate: 0.99,
  serverErrorRate: 0.01,
  timeoutRate: 0,
  ttftP95Ms: 900,
};

const OVERRIDE = {
  modelKey: MODEL,
  flagKey: `routing.route.${MODEL}`,
  compiledRouteId: `direct/${MODEL}`,
  provider: 'gateway',
  stage: 'cohort',
  label: 'gateway:cohort',
  cohortAccountCount: 0,
  routes: [
    { routeId: `direct/${MODEL}`, provider: 'direct', compiled: true, health: HEALTH },
    { routeId: `gateway/${MODEL}`, provider: 'gateway', compiled: false, health: HEALTH },
  ],
  healthReadable: true,
  lastChange: {
    actorId: 'user_ceo',
    actorLabel: 'ceo@company.test',
    at: '2026-12-08T00:00:00.000Z',
    status: 'set',
    before: ['off'],
    after: ['gateway:cohort'],
  },
  rollbackTo: 'off',
  rollbackProvider: 'gateway',
  proposal: null,
};

function respond(viewer: { canApply: boolean; canPropose: boolean }, override = OVERRIDE) {
  http.requestJson.mockResolvedValue({ overrides: [override], viewer });
}

beforeEach(() => {
  http.requestJson.mockReset();
  stepUp.sendWithStepUp.mockClear();
  confirmStub.confirm.mockClear();
});

describe('RoutingControlPanel', () => {
  it('reports an answer that is not the routing view instead of failing to render it', async () => {
    http.requestJson.mockResolvedValue({});
    render(<RoutingControlPanel />);
    expect(await screen.findByText(/cannot read|Could not load/i)).toBeTruthy();
  });

  it.each([
    [1, '1 named account in the cohort'],
    [3, '3 named accounts in the cohort'],
  ])('counts %i named account(s) in the singular or the plural', async (count, words) => {
    respond({ canApply: true, canPropose: true }, { ...OVERRIDE, cohortAccountCount: count });
    render(<RoutingControlPanel />);
    const card = await screen.findByRole('group', { name: MODEL });
    expect(within(card).getByText(new RegExp(words))).toBeTruthy();
  });

  it('shows the stage, each admitted route with its health, and the last change', async () => {
    respond({ canApply: true, canPropose: true });
    render(<RoutingControlPanel />);

    const card = await screen.findByRole('group', { name: MODEL });
    expect(within(card).getByText(/Serving gateway for the staff cohort/)).toBeTruthy();
    expect(within(card).getByText('compiled route')).toBeTruthy();
    expect(within(card).getAllByText(/40 samples/)).toHaveLength(2);
    expect(within(card).getByText(/by ceo@company.test/)).toBeTruthy();
  });

  it('keeps Apply disabled until the phrase names the model and the provider', async () => {
    respond({ canApply: true, canPropose: true });
    render(<RoutingControlPanel />);
    const card = await screen.findByRole('group', { name: MODEL });
    const apply = within(card).getByRole('button', { name: 'Apply' }) as HTMLButtonElement;

    expect(apply.disabled).toBe(true);
    fireEvent.change(within(card).getByLabelText(/Type .* to confirm/), {
      target: { value: `${MODEL} via gateway` },
    });
    expect(apply.disabled).toBe(false);
  });

  it('confirms the consequence, then sends the stage with the step-up bound to model, provider and stage', async () => {
    respond({ canApply: true, canPropose: true });
    render(<RoutingControlPanel />);
    const card = await screen.findByRole('group', { name: MODEL });
    fireEvent.change(within(card).getByLabelText(/Who it reaches/), { target: { value: 'all' } });
    fireEvent.change(within(card).getByLabelText(/Type .* to confirm/), {
      target: { value: `${MODEL} via gateway` },
    });
    fireEvent.click(within(card).getByRole('button', { name: 'Apply' }));

    expect(confirmStub.confirm.mock.calls[0]?.[0].description).toMatch(/warm cache/);
    await vi.waitFor(() => expect(stepUp.sendWithStepUp).toHaveBeenCalled());
    expect(stepUp.sendWithStepUp.mock.calls[0]).toEqual([
      expect.any(Function),
      '/api/admin/routing',
      'POST',
      { modelKey: MODEL, provider: 'gateway', stage: 'all', confirm: `${MODEL} via gateway` },
      routeOverrideStepUpScope(MODEL, 'gateway', 'all'),
      expect.any(String),
    ]);
  });

  it('stops the override and rolls back with the same phrase', async () => {
    respond({ canApply: true, canPropose: true });
    render(<RoutingControlPanel />);
    const card = await screen.findByRole('group', { name: MODEL });
    fireEvent.change(within(card).getByLabelText(/Type .* to confirm/), {
      target: { value: `${MODEL} via gateway` },
    });

    fireEvent.click(within(card).getByRole('button', { name: 'Stop override' }));
    await vi.waitFor(() => expect(stepUp.sendWithStepUp).toHaveBeenCalledTimes(1));
    expect(stepUp.sendWithStepUp.mock.calls[0]?.[3]).toMatchObject({ stage: 'off' });
    expect(stepUp.sendWithStepUp.mock.calls[0]?.[4]).toBe(
      routeOverrideStepUpScope(MODEL, 'gateway', 'off'),
    );

    const rollback = within(card).getByRole('button', {
      name: /Roll back to compiled route for everyone/,
    }) as HTMLButtonElement;
    await vi.waitFor(() => expect(rollback.disabled).toBe(false));
    fireEvent.click(rollback);
    await vi.waitFor(() => expect(stepUp.sendWithStepUp).toHaveBeenCalledTimes(2));
    expect(stepUp.sendWithStepUp.mock.calls[1]?.slice(1, 4)).toEqual([
      '/api/admin/routing',
      'DELETE',
      { modelKey: MODEL, confirm: `${MODEL} via gateway` },
    ]);
    expect(stepUp.sendWithStepUp.mock.calls[1]?.[4]).toBe(routeRollbackStepUpScope(MODEL));
  });

  it('gives Engineering a proposal and no way to apply', async () => {
    respond({ canApply: false, canPropose: true });
    render(<RoutingControlPanel />);
    const card = await screen.findByRole('group', { name: MODEL });

    expect(within(card).queryByRole('button', { name: 'Apply' })).toBeNull();
    expect(within(card).queryByRole('button', { name: 'Stop override' })).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: 'Propose to the CEO' }));
    await vi.waitFor(() => expect(stepUp.sendWithStepUp).toHaveBeenCalled());
    expect(stepUp.sendWithStepUp.mock.calls[0]?.slice(1, 4)).toEqual([
      '/api/admin/routing/proposals',
      'POST',
      { modelKey: MODEL, provider: 'gateway', stage: 'cohort' },
    ]);
  });
});
