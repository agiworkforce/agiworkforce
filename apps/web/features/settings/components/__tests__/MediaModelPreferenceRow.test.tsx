import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());
// The real owner is one object per signed-in session, so the fixture is too.
const owner = vi.hoisted(() => ({ session: {}, isCurrent: () => true }));
vi.mock('../../hooks/use-preference-owner', async (importOriginal) => ({
  ...(await importOriginal<UsePreferenceOwnerModule>()),
  usePreferenceOwner: () => owner,
}));
vi.mock('@/lib/identity/request-authority', () => ({
  createRequestAuthority: () => ({ fetch: fetchMock, retire: () => undefined }),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: object) => headers,
}));

import { MediaModelPreferenceRow } from '../MediaModelPreferenceRow';

type UsePreferenceOwnerModule = typeof import('../../hooks/use-preference-owner');
type CsrfModule = typeof import('@/lib/client/csrf');

const IMAGE = {
  automatic: { model_id: 'fixture-auto', name: 'Fixture Auto' },
  options: [
    { model_id: 'fixture-gpt-image', name: 'Fixture GPT Image', runnable: true },
    {
      model_id: 'fixture-blocked',
      name: 'Fixture Blocked',
      runnable: false,
      reason: "This model isn't available right now.",
    },
  ],
};
const OPTIONS = {
  image: IMAGE,
  video: {
    automatic: null,
    options: [{ model_id: 'fixture-video', name: 'Fixture Video', runnable: true }],
  },
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.endsWith('/media-models')) return json(OPTIONS);
    if (init?.method === 'PUT') return json(JSON.parse(String(init.body)));
    return json({ us_only: true });
  });
});

describe('MediaModelPreferenceRow', () => {
  it('offers Automatic first and shows why a model cannot be chosen', async () => {
    render(<MediaModelPreferenceRow media="image" />);

    const select = await screen.findByRole('combobox', { name: 'Image model' });
    const options = [...(select as HTMLSelectElement).options];
    expect(options[0]?.textContent).toBe('Automatic (Fixture Auto)');
    const blocked = options.find((option) => option.value === 'fixture-blocked');
    expect(blocked?.disabled).toBe(true);
    expect(blocked?.textContent).toContain("isn't available right now");
  });

  it('saves only its own choice, which the route merges', async () => {
    render(<MediaModelPreferenceRow media="image" />);
    const select = await screen.findByRole('combobox', { name: 'Image model' });

    fireEvent.change(select, { target: { value: 'fixture-gpt-image' } });

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/me/routing-preferences',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ image_model: 'fixture-gpt-image' }),
        }),
      ),
    );
  });

  it('shows the server reason when a save is refused', async () => {
    fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.endsWith('/media-models')) return json(OPTIONS);
      if (init?.method === 'PUT') return json({ error: { message: 'Not on your plan.' } }, 400);
      return json({});
    });
    render(<MediaModelPreferenceRow media="image" />);
    const select = await screen.findByRole('combobox', { name: 'Image model' });

    fireEvent.change(select, { target: { value: 'fixture-gpt-image' } });

    expect(await screen.findByText('Not on your plan.')).toBeTruthy();
  });

  it('offers the video models under its own label', async () => {
    render(<MediaModelPreferenceRow media="video" />);

    const select = await screen.findByRole('combobox', { name: 'Video model' });
    expect([...(select as HTMLSelectElement).options].map((option) => option.textContent)).toEqual([
      'Automatic',
      'Fixture Video',
    ]);
  });
});
