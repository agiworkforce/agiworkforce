import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const http = vi.hoisted(() => ({ requestJson: vi.fn() }));
vi.mock('@/shared/utils/request-json', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...http,
}));
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: vi.fn(), dialog: null }),
}));

import FreeProgramPanel from './FreeProgramPanel';

const PROGRAM = {
  program: {
    settings: {
      cohortEnabled: true,
      cohortMaxAccounts: 100,
      cohortEndsAt: '2099-01-01T00:00:00.000Z',
      disabledProviders: [],
      disabledFeatures: [],
    },
    cohortMembers: 12,
    outsideCohortMode: null,
    lastChange: null,
    rollback: null,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  http.requestJson.mockResolvedValue(PROGRAM);
});

describe('FreeProgramPanel read-only', () => {
  it('shows the programme and disables every control for a role that may only read it', async () => {
    render(<FreeProgramPanel readOnly />);

    expect(await screen.findByText('You can read this. Changing it needs the CEO.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    for (const input of screen.getAllByRole('checkbox')) expect(input).toBeDisabled();
    expect(screen.getByLabelText(/Cohort size/)).toBeDisabled();
  });

  it('leaves the controls live for the CEO', async () => {
    render(<FreeProgramPanel />);

    await screen.findByRole('button', { name: 'Save' });
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    expect(screen.getByLabelText(/^Providers Free may not use/).parentElement).toHaveClass(
      'min-w-44',
    );
    expect(screen.queryByText('You can read this. Changing it needs the CEO.')).toBeNull();
  });
});
