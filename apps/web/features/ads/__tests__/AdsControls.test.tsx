import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProductNoticeStack } from '@shared/components/ProductNotice';

import { AdsControls } from '../AdsControls';
import { AD, CONTROLS, installRoutes, json } from './AdsTestKit';

type CsrfModule = typeof import('@/lib/client/csrf');
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: HeadersInit = {}) => ({ ...headers, 'x-csrf-token': 'test' }),
}));

const initial = structuredClone(CONTROLS) as unknown as Parameters<
  typeof AdsControls
>[0]['initial'];
const historyRegion = () => screen.getByRole('region', { name: 'Ads shown in the last 30 days' });
const empty = { history: [], hiddenAds: [], hiddenTopics: [] };

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('AdsControls under the status notice', () => {
  it('hosts the notice itself and reserves its band above the heading instead of sitting under it', () => {
    installRoutes();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement,
    ) {
      return { bottom: this.hasAttribute('data-product-notice-stack') ? 104 : 0 } as DOMRect;
    });
    const { container } = render(
      <>
        <AdsControls initial={initial} adsOn />
        <ProductNoticeStack>
          <p>Some requests may fail right now.</p>
        </ProductNoticeStack>
      </>,
    );

    const host = container.querySelector('[data-product-notice-host]');
    const shell = host?.parentElement as HTMLElement;
    expect(shell.contains(screen.getByRole('main'))).toBe(true);
    expect(shell.contains(screen.getByText('Some requests may fail right now.'))).toBe(true);
    expect(shell.style.getPropertyValue('--agi-product-notice-inset')).toBe('104px');
    expect(shell.className).toContain('pt-[var(--agi-product-notice-inset,0px)]');
  });
});

describe('AdsControls with ads on', () => {
  it('shows the history with why, the hidden ads and the topics', () => {
    installRoutes();
    render(<AdsControls initial={initial} adsOn />);

    expect(screen.getByRole('heading', { level: 1, name: 'Ads controls' })).toBeInTheDocument();
    const history = screen.getByRole('region', { name: 'Ads shown in the last 30 days' });
    expect(within(history).getByText(`${AD.advertiser} · ${AD.title}`)).toBeInTheDocument();
    expect(within(history).getByText(/Matched topic: Productivity/)).toBeInTheDocument();
    const hidden = screen.getByRole('region', { name: 'Hidden ads' });
    expect(within(hidden).getByRole('button', { name: `Unhide ${AD.title}` })).toBeInTheDocument();
    const topics = screen.getByRole('region', { name: 'Topics' });
    expect(
      within(topics).getByRole('button', { name: 'Show ads about Travel' }),
    ).toBeInTheDocument();
    expect(
      within(topics).getByRole('button', { name: 'Hide ads about Software' }),
    ).toBeInTheDocument();
    expect(within(topics).getByText('Hidden')).toBeInTheDocument();
  });

  it('shows the empty lines when there is nothing yet', () => {
    installRoutes();
    render(<AdsControls initial={empty} adsOn />);

    expect(screen.getByText('No ads shown in the last 30 days.')).toBeInTheDocument();
    expect(screen.getByText("You haven't hidden any ads.")).toBeInTheDocument();
  });

  it('hides a topic and takes the server answer as the new state', async () => {
    const routes = installRoutes({
      patch: () => json({ ...empty, hiddenTopics: ['travel', 'software'] }),
    });
    render(<AdsControls initial={initial} adsOn />);

    fireEvent.click(screen.getByRole('button', { name: 'Hide ads about Software' }));

    expect(
      await screen.findByRole('button', { name: 'Show ads about Software' }),
    ).toBeInTheDocument();
    expect(routes.to('/api/ads/controls')[0]).toMatchObject({
      method: 'PATCH',
      body: { action: 'hide_topic', topic: 'software' },
    });
  });

  it('shows a hidden topic again', async () => {
    const routes = installRoutes({ patch: () => json(empty) });
    render(<AdsControls initial={initial} adsOn />);

    fireEvent.click(screen.getByRole('button', { name: 'Show ads about Travel' }));

    expect(
      await screen.findByRole('button', { name: 'Hide ads about Travel' }),
    ).toBeInTheDocument();
    expect(routes.to('/api/ads/controls')[0]?.body).toEqual({
      action: 'show_topic',
      topic: 'travel',
    });
  });

  it('unhides an ad', async () => {
    const routes = installRoutes({ patch: () => json({ ...CONTROLS, hiddenAds: [] }) });
    render(<AdsControls initial={initial} adsOn />);

    fireEvent.click(screen.getByRole('button', { name: `Unhide ${AD.title}` }));

    expect(await screen.findByText("You haven't hidden any ads.")).toBeInTheDocument();
    expect(routes.to('/api/ads/controls')[0]?.body).toEqual({ action: 'unhide_ad', adId: AD.id });
  });

  it('says so, in one line, when a change cannot be saved, and keeps the old state', async () => {
    installRoutes({ patch: () => json({ error: 'nope' }, 500) });
    render(<AdsControls initial={initial} adsOn />);

    fireEvent.click(screen.getByRole('button', { name: 'Hide ads about Software' }));

    expect(await screen.findByText("Couldn't save that change.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide ads about Software' })).toBeEnabled();
  });
});

describe('AdsControls delete', () => {
  it('names what is lost and deletes nothing until it is confirmed', async () => {
    const routes = installRoutes();
    render(<AdsControls initial={initial} adsOn />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete ads data' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Delete your ads data?')).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "This permanently deletes your ad history, hidden ads and hidden topics. You can't undo it.",
      ),
    ).toBeInTheDocument();
    expect(routes.to('/api/ads/controls/data')).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(routes.to('/api/ads/controls/data')).toHaveLength(0);
    expect(within(historyRegion()).getByText(`${AD.advertiser} · ${AD.title}`)).toBeInTheDocument();
  });

  it('deletes on confirmation and shows the empty page', async () => {
    const routes = installRoutes();
    render(<AdsControls initial={initial} adsOn />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete ads data' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete ads data' }));

    expect(await screen.findByText('Your ads data was deleted.')).toBeInTheDocument();
    expect(routes.to('/api/ads/controls/data')).toHaveLength(1);
    expect(screen.getByText('No ads shown in the last 30 days.')).toBeInTheDocument();
  });

  it('says so when the delete fails and keeps what is shown', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 500 })),
    );
    render(<AdsControls initial={initial} adsOn />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete ads data' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete ads data' }));

    expect(await screen.findByText("Couldn't delete your ads data.")).toBeInTheDocument();
    expect(within(historyRegion()).getByText(`${AD.advertiser} · ${AD.title}`)).toBeInTheDocument();
  });
});

describe('AdsControls with ads off for a person who still holds rows', () => {
  it('offers history and delete only, nothing that would create ad data', () => {
    installRoutes();
    render(<AdsControls initial={initial} adsOn={false} />);

    expect(
      screen.getByRole('region', { name: 'Ads shown in the last 30 days' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete ads data' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Hidden ads' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Topics' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: /Unhide|Hide ads about|Show ads about/ }),
    ).toBeNull();
  });

  it('can still delete', async () => {
    const routes = installRoutes();
    render(<AdsControls initial={initial} adsOn={false} />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete ads data' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete ads data' }));

    await screen.findByText('Your ads data was deleted.');
    expect(routes.to('/api/ads/controls/data')).toHaveLength(1);
  });
});
