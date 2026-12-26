import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());
// The real owner is one object per signed-in session, so the fixture is too.
const owner = vi.hoisted(() => ({
  session: {
    userId: 'account-a',
    sessionId: 'session-a',
    isCurrent: () => true,
    getToken: async () => 'token-a',
  },
  isCurrent: () => true,
}));
vi.mock('../../hooks/use-preference-owner', async (importOriginal) => ({
  ...(await importOriginal<UsePreferenceOwnerModule>()),
  usePreferenceOwner: () => owner,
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

// A browser fails a body that is still unread once the request's signal aborts,
// even though the server answered. A plain Response would hide that.
function json(body: unknown, init: RequestInit | undefined, status = 200) {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  const signal = init?.signal;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const abort = () =>
        controller.error(new DOMException('The operation was aborted.', 'AbortError'));
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort', abort, { once: true });
    },
    pull(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  return new Response(stream, { status });
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.endsWith('/media-models')) return json(OPTIONS, init);
    if (init?.method === 'PUT') return json(JSON.parse(String(init.body)), init);
    return json({ us_only: true }, init);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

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

  it('takes the same room before the list comes as after it', async () => {
    const answers = fetchMock.getMockImplementation()!;
    let answer: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
      await held;
      return answers(path, init);
    });
    render(<MediaModelPreferenceRow media="image" />);

    const loading = screen.getByRole('status');
    expect(loading).toHaveTextContent('Loading image models');
    expect(loading).toHaveClass('h-8');
    const hint = screen.getByText(/Used when you ask any model for an image/);
    answer();

    expect(await screen.findByRole('combobox', { name: 'Image model' })).toHaveClass('h-8');
    expect(screen.getByText(/Used when you ask any model for an image/)).toBe(hint);
  });

  it('keeps that room when the list could not be read', async () => {
    fetchMock.mockImplementation(async (_path: string, init?: RequestInit) => json({}, init, 500));
    render(<MediaModelPreferenceRow media="video" />);

    expect(await screen.findByRole('button', { name: 'Retry loading' })).toHaveClass('h-8');
    expect(screen.getByText(/Used when you ask any model for a video/)).toBeInTheDocument();
  });

  it('gives the hint the same width while loading, after a failure and with the list', async () => {
    // jsdom has no layout: the hint wraps alike when the column beside it has one fixed share.
    const column = () => screen.getByText('Image model').parentElement!.nextElementSibling!;
    let refuse = true;
    const answers = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (path: string, init?: RequestInit) =>
      refuse ? json({}, init, 500) : answers(path, init),
    );
    render(<MediaModelPreferenceRow media="image" />);

    expect(within(column() as HTMLElement).getByRole('status')).toBeInTheDocument();
    const whileLoading = column().className;
    const retry = await screen.findByRole('button', { name: 'Retry loading' });
    const afterFailure = column().className;
    refuse = false;
    fireEvent.click(retry);
    await screen.findByRole('combobox', { name: 'Image model' });

    expect(column()).toHaveClass('sm:w-1/2', 'sm:shrink-0');
    expect([whileLoading, afterFailure]).toEqual([column().className, column().className]);
  });

  it('reads both answers even though the request is retired once the row has them', async () => {
    render(<MediaModelPreferenceRow media="image" />);

    expect(await screen.findByRole('combobox', { name: 'Image model' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry loading' })).toBeNull();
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
      if (path.endsWith('/media-models')) return json(OPTIONS, init);
      if (init?.method === 'PUT') {
        return json({ error: { message: 'Not on your plan.' } }, init, 400);
      }
      return json({}, init);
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

  it('lets the closed select shrink to the pane instead of its longest option', async () => {
    render(<MediaModelPreferenceRow media="video" />);

    const select = await screen.findByRole('combobox', { name: 'Video model' });
    expect(select.className).toContain('min-w-0');
    expect(select.className).toContain('max-w-full');
    expect(select.className).toContain('truncate');
    expect(select.parentElement?.className).toContain('min-w-0');
  });
});
