import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => headers,
}));

import { CONSOLE_ACCOUNTS_PAGE, staffAccountsPage } from '../lib/account-links';
import type { FeedbackInboxPage, FeedbackRow } from '../lib/feedback-inbox';
import FeedbackInboxPanel from './FeedbackInboxPanel';

const REPORT: FeedbackRow = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  userId: 'user_1',
  email: 'ada@example.com',
  subject: 'Export',
  message: 'The export button does nothing.',
  createdAt: '2026-12-04T10:00:00.000Z',
  writtenAt: null,
  pagePath: null,
  screenshotKey: 'feedback/user_1/shot.png',
  context: { source: 'mobile', type: 'bug', platform: 'iOS', os_version: '26.1', build: '88' },
  diagnostics: 'surface: mobile',
  triageStatus: 'new',
  supportCase: null,
};

const PAGE: FeedbackInboxPage = {
  feedback: [REPORT],
  nextCursor: null,
  counts: { new: 1, read: 0, resolved: 2, all: 3 },
  totals: { reports: 3, ratings: 150 },
};

const fetchMock = vi.fn();
const json = (body: unknown) =>
  ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
const reads = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method !== 'POST')
    .map(([url]) => new URL(String(url), 'http://localhost').searchParams);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation(async () => json(PAGE));
});

describe('FeedbackInboxPanel', () => {
  it('asks the server for new reports and shows its counts, ratings apart', async () => {
    render(<FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} />);
    await screen.findByTestId('feedback-item');
    expect(Object.fromEntries(reads()[0]!)).toEqual({
      view: 'feedback',
      list: 'reports',
      status: 'new',
    });
    expect(screen.getByRole('button', { name: 'Reports (3)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New (1)' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ratings (150)' }));
    await waitFor(() => expect(reads().at(-1)?.get('list')).toBe('ratings'));
    expect(reads().at(-1)?.get('status')).toBe('all');
  });

  it('filters by kind and source on the server', async () => {
    render(<FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} />);
    await screen.findByTestId('feedback-item');
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'bug' } });
    await waitFor(() => expect(reads().at(-1)?.get('kind')).toBe('bug'));
    fireEvent.change(screen.getByLabelText('Source'), { target: { value: 'desktop' } });
    await waitFor(() => expect(reads().at(-1)?.get('source')).toBe('desktop'));
    expect(reads().at(-1)?.get('kind')).toBe('bug');
  });

  it('loads older rows after the ones on screen', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      json(
        url.includes('cursor=next')
          ? { ...PAGE, feedback: [{ ...REPORT, id: 'older', message: 'An older report.' }] }
          : { ...PAGE, nextCursor: 'next' },
      ),
    );
    render(<FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    expect(await screen.findByText('An older report.')).toBeInTheDocument();
    expect(screen.getByText('The export button does nothing.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('shows the system, version and build a phone report carried', async () => {
    render(<FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} />);
    const item = within(await screen.findByTestId('feedback-item'));
    expect(item.getByText('Platform').nextSibling).toHaveTextContent('iOS');
    expect(item.getByText('System version').nextSibling).toHaveTextContent('26.1');
    expect(item.getByText('Build').nextSibling).toHaveTextContent('88');
  });

  it('says when a report that waited in the app was written', async () => {
    fetchMock.mockImplementation(async () =>
      json({
        ...PAGE,
        feedback: [{ ...REPORT, writtenAt: '2026-12-02T08:00:00.000Z' }],
      }),
    );
    render(<FeedbackInboxPanel accounts={null} />);
    expect(await screen.findByText(/^Written /)).toBeInTheDocument();
  });

  it('opens the account where this viewer’s role may go', async () => {
    const link = async () =>
      (await screen.findByRole('link', { name: 'Open account' })).getAttribute('href');
    const first = render(<FeedbackInboxPanel accounts={staffAccountsPage('support')} />);
    expect(await link()).toBe('/admin/staff/support?account=user_1');
    first.unmount();
    const second = render(<FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} />);
    expect(await link()).toBe('/admin?account=user_1#accounts');
    second.unmount();
    expect(staffAccountsPage('analyst')).toBeNull();
    render(<FeedbackInboxPanel accounts={staffAccountsPage('analyst')} />);
    await screen.findByTestId('feedback-item');
    expect(screen.queryByRole('link', { name: 'Open account' })).not.toBeInTheDocument();
  });

  it('promises no email when it opens a ticket', async () => {
    render(<FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reply with a ticket' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Help and Support');
    expect(dialog).not.toHaveTextContent(/email/i);
  });

  it('keeps a report answered with a ticket in the New list, with the link to its case', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return json({ ticketId: 'ticket_1', created: true });
      const params = new URL(url, 'http://localhost').searchParams;
      if (posts().length === 0) return json(PAGE);
      return json({
        ...PAGE,
        counts: { new: 0, read: 1, resolved: 2, all: 3 },
        // The server's New list no longer holds a linked report.
        feedback: params.has('id')
          ? [
              {
                ...REPORT,
                triageStatus: 'read',
                supportCase: { ticketId: 'ticket_1', reference: 'AGI-1', status: 'open' },
              },
            ]
          : [],
      });
    });
    render(<FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reply with a ticket' }));
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Open ticket' }),
    );
    expect(await screen.findByRole('link', { name: 'Open the case' })).toHaveAttribute(
      'href',
      '/admin/support?case=ticket_1',
    );
    expect(screen.getByRole('button', { name: 'New (0)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: 'Reply with a ticket' })).not.toBeInTheDocument();
  });

  it('reads one report again after a status change, not every page on screen', async () => {
    const older = { ...REPORT, id: '9b2d4c1e-7425-40de-944b-e07fc1f90ae8', message: 'Older.' };
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return json({});
      const params = new URL(url, 'http://localhost').searchParams;
      if (params.has('id')) {
        return json({
          ...PAGE,
          counts: { ...PAGE.counts, new: 0, read: 1 },
          feedback: [{ ...REPORT, triageStatus: 'read' }],
        });
      }
      return json(
        params.has('cursor')
          ? { ...PAGE, feedback: [older] }
          : { ...PAGE, nextCursor: 'next', feedback: [REPORT] },
      );
    });
    render(<FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Show more' }));
    await screen.findByText('Older.');
    const before = reads().length;
    fireEvent.click(screen.getAllByRole('button', { name: 'Mark read' })[0]!);

    expect(await screen.findByRole('button', { name: 'Read (1)' })).toBeInTheDocument();
    expect(
      reads()
        .slice(before)
        .map((params) => Object.fromEntries(params)),
    ).toEqual([{ view: 'feedback', list: 'reports', status: 'new', id: REPORT.id }]);
    expect(screen.queryByText(REPORT.message)).not.toBeInTheDocument();
    expect(screen.getByText('Older.')).toBeInTheDocument();
  });

  it('loads a screenshot only when it comes into view', async () => {
    render(<FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} />);
    expect(await screen.findByAltText('Screenshot attached to this feedback')).toHaveAttribute(
      'loading',
      'lazy',
    );
  });

  it('links a report to its case and leaves its status to the case', async () => {
    fetchMock.mockImplementation(async () =>
      json({
        ...PAGE,
        feedback: [
          {
            ...REPORT,
            triageStatus: 'resolved',
            supportCase: { ticketId: 'ticket_1', reference: 'AGI-1', status: 'resolved' },
          },
        ],
      }),
    );
    render(<FeedbackInboxPanel accounts={CONSOLE_ACCOUNTS_PAGE} />);
    expect(await screen.findByRole('link', { name: 'Open the case' })).toHaveAttribute(
      'href',
      '/admin/support?case=ticket_1',
    );
    expect(screen.queryByRole('button', { name: /^Mark/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reply with a ticket' })).not.toBeInTheDocument();
  });

  it('shows the one report a case links to, with the way back to the list', async () => {
    const onShowAll = vi.fn();
    render(
      <FeedbackInboxPanel
        accounts={CONSOLE_ACCOUNTS_PAGE}
        reportId={REPORT.id}
        onShowAll={onShowAll}
      />,
    );
    await screen.findByTestId('feedback-item');
    expect(Object.fromEntries(reads()[0]!)).toEqual({ view: 'feedback', id: REPORT.id });
    fireEvent.click(screen.getByRole('button', { name: 'Show all feedback' }));
    expect(onShowAll).toHaveBeenCalled();
  });
});
