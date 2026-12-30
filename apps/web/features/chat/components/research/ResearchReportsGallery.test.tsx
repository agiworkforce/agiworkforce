/**
 * The gallery is the FIRST call site in the repo for `GET
 * /api/research/reports` without a `conversationId`, the "newest reports for
 * the caller" branch the endpoint always had and nothing ever reached. These
 * tests pin that request shape, because losing it silently turns the gallery
 * back into a per-conversation view.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { listChatModels, type ResearchReport } from '@agiworkforce/types';

type CsrfModule = typeof import('@/lib/client/csrf');
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: Record<string, string>) => ({ ...headers, 'x-csrf': 'token' }),
}));

import { ResearchReportsGallery } from './ResearchReportsGallery';
import { httpStatusMessage } from '@/lib/user-error-message';

function makeReport(overrides: Partial<ResearchReport> & { query?: string } = {}) {
  return {
    id: 'report-1',
    queryId: 'req-1',
    title: 'Node.js release status',
    summary: 'Node 24 is the active LTS line.',
    content: '## Overview\n\nNode 24 is LTS [1].',
    citations: [
      {
        id: '1',
        title: 'nodejs.org releases',
        url: 'https://nodejs.org/en/about/previous-releases',
        accessedAt: '2026-08-05T10:00:00.000Z',
      },
    ],
    status: 'completed' as const,
    sourcesConsulted: 1,
    createdAt: '2026-08-05T10:00:00.000Z',
    completedAt: '2026-08-05T10:00:45.000Z',
    ...overrides,
  };
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function respondWith(reports: unknown[]) {
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ reports }),
  });
}

describe('ResearchReportsGallery', () => {
  it('names the model as people know it, not by its id', async () => {
    const model = listChatModels()[0]!;
    respondWith([makeReport({ model: model.id } as Partial<ResearchReport>)]);
    render(<ResearchReportsGallery />);
    expect(await screen.findByText((text) => text.endsWith(`, ${model.name}`))).toBeInTheDocument();
    expect(screen.queryByText((text) => text.includes(model.id))).toBeNull();
  });

  it('asks the reports endpoint for every report the caller owns, not one conversation', async () => {
    respondWith([makeReport()]);

    render(<ResearchReportsGallery />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/research/reports');
    // The whole point of the gallery: no conversation scope.
    expect(url).not.toContain('conversationId');
    expect(init.credentials).toBe('same-origin');
  });

  it('lists the returned reports and opens one in the report view', async () => {
    respondWith([
      makeReport(),
      makeReport({
        id: 'report-2',
        title: '',
        query: 'how did the pricing change land?',
        status: 'interrupted',
        sourcesConsulted: 3,
        createdAt: '2026-08-04T09:00:00.000Z',
      }),
    ]);

    render(<ResearchReportsGallery />);

    expect(await screen.findByText('Node.js release status')).toBeInTheDocument();
    // A report with no synthesized title falls back to the question it started
    // from rather than rendering a blank row.
    expect(screen.getByText('how did the pricing change land?')).toBeInTheDocument();
    expect(screen.getByText('interrupted')).toBeInTheDocument();

    await userEvent.click(screen.getByText('Node.js release status'));

    expect(await screen.findByTestId('research-report-view')).toBeInTheDocument();
    expect(screen.getByTestId('research-report-content')).toHaveTextContent('Node 24 is LTS');
    // No second request: the list response already carried the full body.
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByText('All reports'));
    expect(screen.queryByTestId('research-report-view')).not.toBeInTheDocument();
    expect(screen.getByTestId('research-reports-gallery')).toBeInTheDocument();
  });

  it('follows the cursor the server returned to load older reports and appends them', async () => {
    const firstPage = Array.from({ length: 50 }, (_, index) =>
      makeReport({ id: `report-${index}`, title: `Report ${index}` }),
    );
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ reports: firstPage, nextCursor: 'cursor-after-49' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          reports: [makeReport({ id: 'report-old', title: 'Oldest report' })],
          nextCursor: null,
        }),
      });

    render(<ResearchReportsGallery />);

    await userEvent.click(await screen.findByText('Load older reports'));

    expect(await screen.findByText('Oldest report')).toBeInTheDocument();
    const olderUrl = (fetchMock.mock.calls[1] as [string])[0];
    expect(olderUrl).toContain('cursor=cursor-after-49');
    expect(olderUrl).not.toContain('offset');
    expect(screen.getByText('Report 0')).toBeInTheDocument();
    expect(screen.queryByText('Load older reports')).not.toBeInTheDocument();
  });

  it('offers older reports whenever the server returns a cursor, even for a short page', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ reports: [makeReport()], nextCursor: 'cursor-1' }),
    });

    render(<ResearchReportsGallery />);

    expect(await screen.findByText('Load older reports')).toBeInTheDocument();
  });

  it('keeps the reports on screen when loading older ones fails and retries from the same cursor', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ reports: [makeReport()], nextCursor: 'cursor-1' }),
      })
      .mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          reports: [makeReport({ id: 'report-old', title: 'Oldest report' })],
          nextCursor: null,
        }),
      });

    render(<ResearchReportsGallery />);

    await userEvent.click(await screen.findByText('Load older reports'));

    expect(await screen.findByRole('alert')).toHaveTextContent(httpStatusMessage(503)!);
    expect(screen.getByText('Node.js release status')).toBeInTheDocument();

    await userEvent.click(screen.getByText('Load older reports'));

    expect(await screen.findByText('Oldest report')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect((fetchMock.mock.calls[2] as [string])[0]).toContain('cursor=cursor-1');
    expect(screen.getByText('Node.js release status')).toBeInTheDocument();
  });

  it('does not offer older reports when the server returned no cursor', async () => {
    respondWith([makeReport()]);

    render(<ResearchReportsGallery />);

    expect(await screen.findByText('Node.js release status')).toBeInTheDocument();
    expect(screen.queryByText('Load older reports')).not.toBeInTheDocument();
  });

  it('shows an honest empty state instead of inventing rows', async () => {
    respondWith([]);

    render(<ResearchReportsGallery />);

    expect(await screen.findByText('No reports yet')).toBeInTheDocument();
    expect(screen.queryByTestId('research-reports-gallery')).not.toBeInTheDocument();
  });

  it('surfaces a failed read instead of rendering an empty gallery', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });

    render(<ResearchReportsGallery />);

    expect(await screen.findByRole('alert')).toHaveTextContent(httpStatusMessage(500)!);
    expect(screen.queryByText('No reports yet')).not.toBeInTheDocument();
  });

  it('loads the library again when Retry is pressed after a failed read', async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ reports: [makeReport()] }),
      });
    render(<ResearchReportsGallery />);

    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Node.js release status')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps an opened report in the library as a file', async () => {
    respondWith([makeReport()]);
    render(<ResearchReportsGallery />);
    await userEvent.click(await screen.findByText('Node.js release status'));

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ id: 'file-1' }),
    });
    await userEvent.click(screen.getByTitle('Save to library'));

    expect(await screen.findByTitle('In your library')).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe('/api/library');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body as string) as {
      fileName: string;
      content: string;
      researchReportId: string;
    };
    expect(body.researchReportId).toBe(makeReport().id);
    expect(body.fileName).toBe('node-js-release-status.md');
    expect(body.content).toContain('Node 24 is LTS');

    await userEvent.click(screen.getByRole('button', { name: 'All reports' }));
    await userEvent.click(await screen.findByText('Node.js release status'));
    expect(screen.getByTitle('In your library')).toBeInTheDocument();
  });
});
