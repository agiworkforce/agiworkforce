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
const stepUp = vi.hoisted(() => ({
  sendWithStepUp: vi.fn(async (): Promise<unknown> => ({ lever: {} })),
}));
vi.mock('./staff-admin-request', () => stepUp);
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: vi.fn(), dialog: null }),
}));

import PlatformLeversPanel from './PlatformLeversPanel';

const PURGE = {
  key: 'platform.soft_deleted_purge',
  label: 'Purge of soft-deleted data',
  envVar: 'SOFT_DELETED_RESOURCE_PURGE_ENABLED',
  envValue: null,
  stored: 'absent',
  effective: 'off',
  pinnedByEnv: false,
  source: 'default',
  onEffect: 'Deletes for good.',
  offEffect: 'Only reports.',
  typedPhrase: { on: 'purge soft-deleted data' },
  lastChange: null,
  rollbackTo: null,
  refused: {},
};

const CHECKOUT = {
  ...PURGE,
  key: 'platform.checkout',
  label: 'Checkout and top-ups',
  envVar: 'STRIPE_CHECKOUT_ENABLED',
  envValue: 'false',
  effective: 'off',
  pinnedByEnv: true,
  source: 'env_pin',
  onEffect: 'Accounts can pay.',
  offEffect: 'Nobody can pay.',
  typedPhrase: {},
  lastChange: {
    actorId: 'user_admin',
    actorLabel: 'ops@example.com',
    at: '2026-11-30T10:00:00.000Z',
    status: 'set',
    before: ['on'],
    after: ['off'],
  },
  rollbackTo: 'on',
};

const SUPPORT = {
  ...PURGE,
  key: 'platform.support_agent',
  label: 'Automated support answers',
  envVar: 'SUPPORT_AGENT_ENABLED',
  effective: 'off',
  source: 'runtime',
  stored: 'off',
  typedPhrase: {},
  lastChange: {
    actorId: 'user_admin',
    actorLabel: 'ops@example.com',
    at: '2026-11-30T11:00:00.000Z',
    status: 'set',
    before: ['on'],
    after: ['off'],
  },
  rollbackTo: 'on',
};

beforeEach(() => {
  vi.clearAllMocks();
  http.requestJson.mockImplementation(async () => ({ levers: [PURGE, CHECKOUT, SUPPORT] }));
});

function lever(name: string): HTMLElement {
  return screen.getByRole('group', { name });
}

describe('PlatformLeversPanel', () => {
  it('shows an env pin and offers no way to turn a pinned lever on', async () => {
    render(<PlatformLeversPanel />);
    const checkout = await waitFor(() => lever('Checkout and top-ups'));

    expect(within(checkout).getByText(/STRIPE_CHECKOUT_ENABLED=false/)).toBeTruthy();
    expect(
      (within(checkout).getByRole('button', { name: 'Turn on' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (within(checkout).getByRole('button', { name: /Roll back/ }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('says who may turn a lever on, and offers nothing that would be refused', async () => {
    http.requestJson.mockResolvedValue({
      levers: [{ ...SUPPORT, refused: { on: 'Only the CEO can switch this on.' } }],
    });
    render(<PlatformLeversPanel />);
    const support = await waitFor(() => lever('Automated support answers'));
    expect(within(support).getByText('Only the CEO can switch this on.')).toBeTruthy();
    expect(within(support).queryByRole('button')).toBeNull();
  });

  it('asks for the typed phrase before the purge can be turned on, and sends it', async () => {
    render(<PlatformLeversPanel />);
    const purge = await waitFor(() => lever('Purge of soft-deleted data'));
    const turnOn = within(purge).getByRole('button', { name: 'Turn on' }) as HTMLButtonElement;
    expect(turnOn.disabled).toBe(true);

    fireEvent.change(within(purge).getByLabelText(/Type purge soft-deleted data/), {
      target: { value: 'purge soft-deleted data' },
    });
    expect(turnOn.disabled).toBe(false);
    fireEvent.click(turnOn);

    expect(confirmStub.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining('Deletes for good.') }),
    );
    await waitFor(() =>
      expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
        expect.anything(),
        '/api/admin/platform-levers',
        'POST',
        {
          action: 'set',
          key: 'platform.soft_deleted_purge',
          setting: 'on',
          confirm: 'purge soft-deleted data',
        },
        'platform.soft_deleted_purge',
        expect.any(String),
      ),
    );
  });

  it('shows who changed a lever last and rolls it back to the value that change replaced', async () => {
    render(<PlatformLeversPanel />);
    const support = await waitFor(() => lever('Automated support answers'));

    expect(within(support).getByText(/Turned off by ops@example.com/)).toBeTruthy();
    fireEvent.click(within(support).getByRole('button', { name: 'Roll back to on' }));

    await waitFor(() =>
      expect(stepUp.sendWithStepUp).toHaveBeenCalledWith(
        expect.anything(),
        '/api/admin/platform-levers',
        'POST',
        { action: 'rollback', key: 'platform.support_agent' },
        'platform.support_agent',
        expect.any(String),
      ),
    );
  });

  it('warns when the public pages could not be told of a change', async () => {
    stepUp.sendWithStepUp.mockResolvedValueOnce({
      lever: { warning: 'The public pages could not be told.' },
    });
    render(<PlatformLeversPanel />);
    const support = await waitFor(() => lever('Automated support answers'));
    fireEvent.click(within(support).getByRole('button', { name: 'Turn on' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'The public pages could not be told.',
    );
  });
});
