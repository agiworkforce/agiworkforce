import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EMBEDDED_PAGE_PARAM, EMBEDDED_PAGE_PARAM_VALUE } from '@agiworkforce/types';

type NavigationModule = typeof import('next/navigation');

const route = vi.hoisted(() => ({ search: '' }));

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  usePathname: () => '/help',
  useSearchParams: () => new URLSearchParams(route.search),
}));

import { EmbeddedPageProvider } from '@shared/components/layout/EmbeddedPage';
import { STATIC_FAQS } from '@/lib/support/static-data';

import { HelpSearch } from '../components/HelpSearch';

/**
 * A live sweep only measures the states the corpus happens to produce. Empty,
 * unreachable and failed are covered here, where each one is deterministic.
 */

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('HelpSearch', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    route.search = '';
  });

  it('tells the search it was opened from the phone, so purchase articles stay out', async () => {
    route.search = `${EMBEDDED_PAGE_PARAM}=${EMBEDDED_PAGE_PARAM_VALUE}`;
    fetchMock.mockResolvedValue(
      jsonResponse({ query: 'upgrade', corpus: 'available', results: [] }),
    );

    render(
      <EmbeddedPageProvider>
        <HelpSearch initialQuery="upgrade" />
      </EmbeddedPageProvider>,
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]), 'https://agiworkforce.com');
    expect(url.searchParams.get('q')).toBe('upgrade');
    expect(url.searchParams.getAll(EMBEDDED_PAGE_PARAM)).toEqual([EMBEDDED_PAGE_PARAM_VALUE]);
  });

  it('sends no phone marker from the web help centre', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ query: 'upgrade', corpus: 'available', results: [] }),
    );

    render(
      <EmbeddedPageProvider>
        <HelpSearch initialQuery="upgrade" />
      </EmbeddedPageProvider>,
    );

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]), 'https://agiworkforce.com');
    expect(url.searchParams.has(EMBEDDED_PAGE_PARAM)).toBe(false);
  });

  it('gives the field a name for assistive technology and the placeholder for everyone else', () => {
    render(<HelpSearch />);
    const input = screen.getByRole('searchbox', { name: 'Search the help center' });
    expect(input).toHaveAttribute('placeholder', 'Search help articles');
    const status = document.getElementById(input.getAttribute('aria-describedby') ?? '');
    expect(status).toHaveAttribute('aria-live', 'polite');
  });

  it('stretches the field across the row so the placeholder is not clipped', () => {
    const css = readFileSync(
      join(process.cwd(), 'features/site/reading/search-desk.module.css'),
      'utf8',
    );
    expect(css).toMatch(/\.desk\s*\{[^}]*inline-size:\s*100%;/);
    expect(css).toMatch(/\.field input\s*\{[^}]*inline-size:\s*100%;/);
  });

  it.each(['', 'privacy'])(
    'discards pending results when the query changes to %j',
    async (query) => {
      let resolveBody!: (body: unknown) => void;
      const body = new Promise((resolve) => {
        resolveBody = resolve;
      });
      fetchMock.mockResolvedValue({ ok: true, status: 200, json: () => body });
      render(<HelpSearch initialQuery="billing" />);
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      const signal = fetchMock.mock.calls[0]?.[1].signal as AbortSignal;
      fireEvent.change(screen.getByLabelText('Search the help center'), {
        target: { value: query },
      });
      await act(async () => {
        resolveBody({
          results: [
            {
              docId: 'old',
              title: 'Old billing answer',
              path: '/pricing',
              category: 'billing',
              snippet: 'Old result',
            },
          ],
        });
        await body;
      });
      expect(screen.queryByRole('link', { name: 'Old billing answer' })).not.toBeInTheDocument();
      expect(signal.aborted).toBe(true);
    },
  );

  it('does not search until the query is long enough to mean anything', async () => {
    const user = userEvent.setup();
    render(<HelpSearch />);

    await user.type(screen.getByLabelText('Search the help center'), 'a');

    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('renders each match as a link into the page that answers it', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        query: 'byok',
        corpus: 'available',
        results: [
          {
            docId: 'byok',
            title: 'Bring your own key',
            url: 'https://agiworkforce.com/byok',
            path: '/byok',
            category: 'product',
            snippet: 'Use your own provider key.',
          },
        ],
      }),
    );

    const user = userEvent.setup();
    render(<HelpSearch />);
    await user.type(screen.getByLabelText('Search the help center'), 'byok');

    const link = await screen.findByRole('link', { name: 'Bring your own key' });
    expect(link).toHaveAttribute('href', '/byok');
    expect(await screen.findByText('1 page matches.')).toBeInTheDocument();
  });

  it('shows each result title once, above its own excerpt, and reaches it by keyboard', async () => {
    const faq = STATIC_FAQS.find((entry) => entry.id === 'faq-004');
    if (!faq) throw new Error('faq-004 is missing from the static FAQs');
    const sectionTitle = 'Plans and invoices, Invoices';
    const sectionExcerpt = 'Invoices appear once you are billed on a paid plan.';
    fetchMock.mockResolvedValue(
      jsonResponse({
        query: 'billing',
        corpus: 'available',
        results: [
          {
            docId: `static-faq:${faq.id}`,
            title: faq.question,
            url: 'https://agiworkforce.com/pricing',
            path: '/pricing',
            category: faq.category,
            snippet: faq.answer,
          },
          {
            docId: 'billing-fixture',
            title: sectionTitle,
            url: 'https://agiworkforce.com/help/billing-fixture',
            path: '/help/billing-fixture',
            category: 'billing',
            snippet: sectionExcerpt,
          },
        ],
      }),
    );

    const user = userEvent.setup();
    const { container } = render(<HelpSearch />);
    await user.type(screen.getByLabelText('Search the help center'), 'billing');

    const heading = await screen.findByRole('heading', { name: faq.question });
    expect(screen.getAllByRole('heading')).toHaveLength(2);
    expect(container.textContent?.split(faq.question)).toHaveLength(2);
    expect(screen.getByText(faq.answer)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: sectionTitle })).toBeInTheDocument();
    expect(screen.getByText(sectionExcerpt)).toBeInTheDocument();

    await user.tab();
    const link = within(heading).getByRole('link', { name: faq.question });
    expect(link).toHaveFocus();
    expect(link).toHaveAttribute('href', '/pricing');
  });

  it('renders readable excerpt formatting without embedded links, images or HTML', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        results: [
          {
            docId: 'credits',
            title: 'Credits',
            path: '/pricing',
            category: 'billing',
            snippet:
              '**Top-up purchase** uses `credits`. [Credit history](/billing) ![remote](https://example.invalid/image.png) <img src="https://example.invalid/raw.png">',
          },
        ],
      }),
    );
    const { container } = render(<HelpSearch initialQuery="credits" />);
    const emphasis = await screen.findByText('Top-up purchase');
    expect(emphasis.tagName).toBe('STRONG');
    expect(screen.getByText('credits').tagName).toBe('CODE');
    expect(container.textContent).not.toContain('**');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('p p')).toBeNull();
  });

  it('searches a query it was opened with, so a contextual link lands on the answer', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ query: 'permissions', corpus: 'available', results: [] }),
    );

    render(<HelpSearch initialQuery="permissions" />);

    expect(screen.getByLabelText('Search the help center')).toHaveValue('permissions');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('q=permissions');
  });

  it('says nothing covers it, and where to go instead, rather than showing a blank panel', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ query: 'zzz', corpus: 'available', results: [] }));

    const user = userEvent.setup();
    render(<HelpSearch />);
    await user.type(screen.getByLabelText('Search the help center'), 'zzz');

    expect(await screen.findByText(/Nothing here covers that yet/u)).toBeInTheDocument();
  });

  it('distinguishes an unloadable index from a query that matched nothing', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ query: 'billing', corpus: 'unavailable', results: [] }, 503),
    );

    const user = userEvent.setup();
    render(<HelpSearch />);
    await user.type(screen.getByLabelText('Search the help center'), 'billing');

    expect(
      await screen.findByText(/Search isn['’]t working right now\. Use the links below, or/u),
    ).toBeInTheDocument();
  });

  it('offers a way forward when the request itself fails', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));

    const user = userEvent.setup();
    render(<HelpSearch />);
    await user.type(screen.getByLabelText('Search the help center'), 'billing');

    expect(await screen.findByText(/That search did not go through/u)).toBeInTheDocument();
  });

  it('announces every outcome in one polite live region', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ query: 'zzz', corpus: 'available', results: [] }));

    const user = userEvent.setup();
    render(<HelpSearch />);
    await user.type(screen.getByLabelText('Search the help center'), 'zzz');

    await waitFor(() => {
      const status = screen.getByRole('status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toMatch(/Nothing here covers that yet/u);
    });
  });
});
