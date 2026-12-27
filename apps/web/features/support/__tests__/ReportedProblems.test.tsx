import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReportedProblem } from '@agiworkforce/cloud-contracts/improvement';

import { ReportedProblems } from '../components/ReportedProblems';

vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => headers),
  clearCsrfToken: vi.fn(),
}));

const RELEASED: ReportedProblem = {
  reportId: '7d3c1f9e-2b4a-4c8e-9f1d-5a6b7c8d9e0f',
  subject: 'Export is empty',
  surface: 'desktop',
  reportedAt: '2026-12-20T10:00:00.000Z',
  status: 'fix_released',
  releasedVersion: '1.4.0',
  mayReportStillHappening: true,
};
const OPEN: ReportedProblem = {
  ...RELEASED,
  reportId: '7d3c1f9e-2b4a-4c8e-9f1d-5a6b7c8d9e10',
  subject: 'Voice stops',
  status: 'investigating',
  releasedVersion: null,
  mayReportStillHappening: false,
};

function answer(list: () => Response, post: () => Response = () => new Response('{}')) {
  const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
    init?.method === 'POST' ? post() : list(),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const listed =
  (...problems: ReportedProblem[]) =>
  () =>
    new Response(JSON.stringify({ problems }), { status: 200 });

describe('problems a person reported, in Settings, Help', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows each with its status, and the way to say a released fix did not help', async () => {
    const fetchMock = answer(
      listed(RELEASED, { ...OPEN, status: 'fix_in_progress' }),
      () =>
        new Response(
          JSON.stringify({
            problem: {
              ...RELEASED,
              status: 'investigating',
              releasedVersion: null,
              mayReportStillHappening: false,
            },
          }),
        ),
    );
    render(<ReportedProblems />);
    expect(await screen.findByText('Export is empty')).toBeInTheDocument();
    expect(screen.getByText(/Fix released in version 1\.4\.0/)).toBeInTheDocument();
    expect(screen.getByText(/Fix in progress/)).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: /It still happens/ });
    expect(buttons).toHaveLength(1);

    fireEvent.click(buttons[0]!);
    expect(await screen.findByRole('status')).toHaveTextContent('still happens');
    expect(screen.getByText(/Being investigated/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /It still happens/ })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenLastCalledWith(
      `/api/feedback/reports/${RELEASED.reportId}/still-happens`,
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('keeps the button when it was not sent', async () => {
    answer(listed(RELEASED), () => new Response('{}', { status: 500 }));
    render(<ReportedProblems />);
    fireEvent.click(await screen.findByRole('button', { name: /It still happens/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('was not sent');
    expect(screen.getByRole('button', { name: /It still happens/ })).toBeEnabled();
  });

  it('shows nothing to someone who reported nothing, and says when the list failed', async () => {
    const fetchMock = answer(listed());
    const { container, unmount } = render(<ReportedProblems />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();

    answer(() => new Response('{}', { status: 500 }));
    render(<ReportedProblems />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded');
    answer(listed(OPEN));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Voice stops')).toBeInTheDocument();
  });
});
