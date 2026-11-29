import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());
// The real owner is one object per signed-in session, so the fixture is too.
const owner = vi.hoisted(() => ({ session: {}, isCurrent: () => true }));
vi.mock('../../hooks/use-preference-owner', () => ({
  usePreferenceOwner: () => owner,
}));
vi.mock('@/lib/identity/request-authority', () => ({
  createRequestAuthority: () => ({ fetch: fetchMock, retire: () => undefined }),
}));
vi.mock('@/lib/client/csrf', () => ({ addCsrfHeaders: async (headers: object) => headers }));

import { ImageModelPreferenceRow } from '../ImageModelPreferenceRow';

const OPTIONS = {
  automatic_image_model: { model_id: 'fixture-auto', name: 'Fixture Auto' },
  image_model_options: [
    { model_id: 'fixture-gpt-image', name: 'Fixture GPT Image', runnable: true },
    {
      model_id: 'fixture-blocked',
      name: 'Fixture Blocked',
      runnable: false,
      reason: "This model isn't available right now.",
    },
  ],
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.endsWith('/image-models')) return json(OPTIONS);
    if (init?.method === 'PUT') return json(JSON.parse(String(init.body)));
    return json({ us_only: true });
  });
});

describe('ImageModelPreferenceRow', () => {
  it('offers Automatic first and shows why a model cannot be chosen', async () => {
    render(<ImageModelPreferenceRow />);

    const select = await screen.findByRole('combobox', { name: 'Image model' });
    const options = [...(select as HTMLSelectElement).options];
    expect(options[0]?.textContent).toBe('Automatic (Fixture Auto)');
    const blocked = options.find((option) => option.value === 'fixture-blocked');
    expect(blocked?.disabled).toBe(true);
    expect(blocked?.textContent).toContain("isn't available right now");
  });

  it('saves the pick without dropping the other routing preferences', async () => {
    render(<ImageModelPreferenceRow />);
    const select = await screen.findByRole('combobox', { name: 'Image model' });

    fireEvent.change(select, { target: { value: 'fixture-gpt-image' } });

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/me/routing-preferences',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ us_only: true, image_model: 'fixture-gpt-image' }),
        }),
      ),
    );
  });

  it('shows the server reason when a save is refused', async () => {
    fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.endsWith('/image-models')) return json(OPTIONS);
      if (init?.method === 'PUT') return json({ error: { message: 'Not on your plan.' } }, 400);
      return json({});
    });
    render(<ImageModelPreferenceRow />);
    const select = await screen.findByRole('combobox', { name: 'Image model' });

    fireEvent.change(select, { target: { value: 'fixture-gpt-image' } });

    expect(await screen.findByText('Not on your plan.')).toBeTruthy();
  });
});
