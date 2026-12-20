import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import SupportTicketQueuePanel from './SupportTicketQueuePanel';

const COUNTS = {
  all_open: 9,
  new: 2,
  unassigned: 3,
  mine: 4,
  waiting_support: 5,
  waiting_customer: 1,
  escalated: 0,
  refund_review: 1,
  overdue: 2,
  resolved: 7,
  closed: 8,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SupportTicketQueuePanel', () => {
  it('shows each work view’s count from the inbox route and links into the desk', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ cases: [], nextCursor: null, counts: COUNTS, serverTime: '' }),
        {
          status: 200,
        },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<SupportTicketQueuePanel />);

    expect(await screen.findByText('Overdue')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith('/api/support/staff/tickets?view=all_open', {
      cache: 'no-store',
    });
    const twos = screen
      .getAllByRole('link', { name: '2' })
      .map((link) => link.getAttribute('href'));
    expect(twos).toEqual(['/admin/support?view=overdue', '/admin/support?view=new']);
    expect(screen.getByRole('link', { name: 'Open the support desk' }).getAttribute('href')).toBe(
      '/admin/support',
    );
  });

  it('says so when the counts cannot be read, and retries', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Not found.' }), { status: 404 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ cases: [], nextCursor: null, counts: COUNTS, serverTime: '' }),
          {
            status: 200,
          },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    render(<SupportTicketQueuePanel />);

    expect((await screen.findByRole('alert')).textContent).toContain('could not be loaded');
    screen.getByRole('button', { name: 'Try again' }).click();
    await waitFor(() => expect(screen.getByText('Refund review')).toBeTruthy());
  });

  it('says there is nothing open when the inbox is empty, and still links into the desk', async () => {
    const empty = Object.fromEntries(Object.keys(COUNTS).map((view) => [view, 0]));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ cases: [], nextCursor: null, counts: empty, serverTime: '' }),
          {
            status: 200,
          },
        ),
      ),
    );

    render(<SupportTicketQueuePanel />);

    expect(await screen.findByRole('status', { name: 'No open support cases' })).toBeTruthy();
    expect(screen.queryByText('Overdue')).toBeNull();
    expect(screen.getByRole('link', { name: 'Open the support desk' })).toBeTruthy();
  });
});
