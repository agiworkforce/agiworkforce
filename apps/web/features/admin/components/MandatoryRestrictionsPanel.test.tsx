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
  sendWithStepUp: vi.fn(async (..._args: unknown[]) => ({ imposed: true, revision: 1 })),
}));
vi.mock('./staff-admin-request', () => stepUp);
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: vi.fn(), dialog: null }),
}));

import MandatoryRestrictionsPanel from './MandatoryRestrictionsPanel';

beforeEach(() => {
  vi.clearAllMocks();
  http.requestJson.mockResolvedValue({
    revision: 0,
    subjects: [],
    choices: {
      route: ['gateway-a/model-a'],
      model: ['model-a', 'model-b'],
      developer: ['developer-a'],
      operator: ['operator-a'],
      gateway: ['gateway-a'],
    },
  });
});

describe('MandatoryRestrictionsPanel', () => {
  it('says the restrictions could not load when the answer is not a restriction list', async () => {
    http.requestJson.mockResolvedValueOnce({});
    render(<MandatoryRestrictionsPanel />);
    expect(await screen.findByText('Could not load the mandatory restrictions.')).toBeVisible();
  });

  it('offers only the ids the server can hold, and drops the choice with its kind', async () => {
    render(<MandatoryRestrictionsPanel />);
    await screen.findByText('Nothing is restricted.');
    const id = screen.getByLabelText('The id from the catalog') as HTMLSelectElement;
    expect(id.parentElement).toHaveClass('min-w-44');
    const offered = () =>
      within(id)
        .getAllByRole('option')
        .map((option) => (option as HTMLOptionElement).value);

    expect(
      screen.getByText(
        /Legal, privacy or security holds on a route, model, developer, operator or gateway/,
      ),
    ).toBeVisible();
    expect(offered()).toEqual(['', 'model-a', 'model-b']);
    fireEvent.change(id, { target: { value: 'model-b' } });
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'gateway' } });

    expect(offered()).toEqual(['', 'gateway-a']);
    expect(id.value).toBe('');
  });

  it('restricts the chosen subject', async () => {
    render(<MandatoryRestrictionsPanel />);
    await screen.findByText('Nothing is restricted.');
    fireEvent.change(screen.getByLabelText('The id from the catalog'), {
      target: { value: 'model-b' },
    });
    fireEvent.change(screen.getByLabelText('Reason, recorded with the hold'), {
      target: { value: 'Counsel asked' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Restrict' }));

    expect(confirmStub.confirm.mock.lastCall?.[0].description).toMatch(
      /is refused from now on, for everyone, even after a rollback\. Lifting it needs a typed phrase\./,
    );
    await waitFor(() =>
      expect(stepUp.sendWithStepUp.mock.calls[0]?.[3]).toEqual({
        kind: 'model',
        id: 'model-b',
        reason: 'Counsel asked',
      }),
    );
    expect(await screen.findByText('model model-b is restricted.')).toBeVisible();
  });
});
