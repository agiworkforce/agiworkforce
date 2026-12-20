import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResearchReport } from '@agiworkforce/types';

import { researchReportToMarkdown } from '@agiworkforce/unified-chat/research-report';

import { ResearchReportView } from './ResearchReportView';

function makeReport(overrides: Partial<ResearchReport> = {}): ResearchReport {
  return {
    id: 'report-1',
    queryId: 'req-1',
    title: 'Node.js release status',
    summary: 'Node 24 is the active LTS line.',
    content: '## Overview\n\nNode 24 is LTS [1]. Node 26 is Current [2].',
    citations: [
      {
        id: '1',
        title: 'nodejs.org releases',
        url: 'https://nodejs.org/en/about/previous-releases',
        accessedAt: '2026-08-05T10:00:00.000Z',
      },
      {
        id: '2',
        title: 'Node blog',
        url: 'https://nodejs.org/en/blog',
        accessedAt: '2026-08-05T10:00:00.000Z',
      },
    ],
    keyFindings: ['v24.18.0 is LTS', 'v26.5.0 is Current'],
    status: 'completed',
    sourcesConsulted: 2,
    totalDurationMs: 45_000,
    createdAt: '2026-08-05T10:00:00.000Z',
    completedAt: '2026-08-05T10:00:45.000Z',
    ...overrides,
  };
}

describe('ResearchReportView', () => {
  it('renders the report title, findings, content, and citation list', () => {
    render(<ResearchReportView report={makeReport()} />);

    expect(screen.getByRole('heading', { name: 'Node.js release status' })).toBeInTheDocument();
    expect(screen.getByText('Node 24 is the active LTS line.')).toBeInTheDocument();
    expect(screen.getByText('v24.18.0 is LTS')).toBeInTheDocument();
    expect(screen.getByTestId('research-report-content')).toHaveTextContent('Node 24 is LTS');
    expect(screen.getByTestId('research-report-content')).not.toHaveTextContent('**');
    // Regression: the body was rendered with `whitespace-pre-wrap`, so a saved
    // report showed literal markdown syntax instead of formatting.
    expect(screen.getByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.getByTestId('research-report-content')).not.toHaveTextContent('## Overview');
    expect(screen.getByText('nodejs.org releases')).toBeInTheDocument();
    expect(screen.getByText('2 sources · 45s')).toBeInTheDocument();
  });

  it('renders a favicon per citation, matching the Sources tab', () => {
    const { container } = render(<ResearchReportView report={makeReport()} />);

    const favicons = [
      ...container.querySelectorAll('section[aria-labelledby="research-report-sources"] img'),
    ].map((img) => img.getAttribute('src'));
    expect(favicons).toEqual(['/api/favicon?domain=nodejs.org', '/api/favicon?domain=nodejs.org']);
  });

  it('falls back to the globe placeholder when a citation url is not a url', () => {
    const { container } = render(
      <ResearchReportView
        report={makeReport({
          citations: [
            {
              id: '1',
              title: 'A source with no parseable url',
              url: 'not-a-url',
              accessedAt: '2026-08-05T10:00:00.000Z',
            },
          ],
        })}
      />,
    );

    expect(container.querySelectorAll('img')).toHaveLength(0);
    const sources = container.querySelector(
      'section[aria-labelledby="research-report-sources"]',
    ) as HTMLElement;
    expect(within(sources).getByText('A source with no parseable url')).toBeInTheDocument();
  });

  it('invokes the existing export service with the assembled markdown', async () => {
    const exportDocument = vi.fn().mockResolvedValue(undefined);
    const report = makeReport();
    render(<ResearchReportView report={report} exportService={{ exportDocument }} />);

    await userEvent.click(screen.getByTestId('research-report-download'));
    await userEvent.click(await screen.findByTestId('research-report-export-markdown'));

    await waitFor(() => expect(exportDocument).toHaveBeenCalledTimes(1));
    expect(exportDocument).toHaveBeenCalledWith(
      researchReportToMarkdown(report),
      'markdown',
      'node-js-release-status',
      expect.objectContaining({
        title: 'Node.js release status',
        metadata: expect.objectContaining({ status: 'completed', sources: '2' }),
      }),
    );
  });

  it('offers the other formats the shared service already supports', async () => {
    const exportDocument = vi.fn().mockResolvedValue(undefined);
    render(<ResearchReportView report={makeReport()} exportService={{ exportDocument }} />);

    await userEvent.click(screen.getByTestId('research-report-download'));
    await userEvent.click(await screen.findByTestId('research-report-export-pdf'));

    await waitFor(() => expect(exportDocument).toHaveBeenCalledTimes(1));
    expect(exportDocument.mock.calls[0]?.[1]).toBe('pdf');
  });

  it('surfaces an export failure instead of swallowing it', async () => {
    const exportDocument = vi.fn().mockRejectedValue(new Error('disk full'));
    render(<ResearchReportView report={makeReport()} exportService={{ exportDocument }} />);

    await userEvent.click(screen.getByTestId('research-report-download'));
    await userEvent.click(await screen.findByTestId('research-report-export-markdown'));

    expect(await screen.findByRole('alert')).toHaveTextContent('disk full');
  });

  it('flags an interrupted report with its honest error text', () => {
    render(
      <ResearchReportView
        report={makeReport({ status: 'interrupted', error: 'Research was cancelled.' })}
      />,
    );

    expect(screen.getByText(/interrupted/)).toBeInTheDocument();
    expect(screen.getByText(/Research was cancelled\./)).toBeInTheDocument();
  });

  it('renders nothing for sections the report genuinely lacks', () => {
    render(
      <ResearchReportView
        report={makeReport({
          keyFindings: [],
          citations: [],
          content: '## Overview\n\nNode 24 is LTS. Node 26 is Current.',
        })}
      />,
    );

    expect(screen.queryByText('Key findings')).not.toBeInTheDocument();
    expect(screen.queryByText('Sources')).not.toBeInTheDocument();
  });

  it('says so when the report cites sources the run never captured', () => {
    // Every stored report on the QA account is in this state: the prose cites
    // [1]..[n] and the citations array is empty. Hiding the section left
    // numbered references pointing at nothing, with no way for the reader to
    // tell whether the report had no sources or the product lost them.
    render(<ResearchReportView report={makeReport({ citations: [] })} />);

    expect(screen.getByText('Sources')).toBeInTheDocument();
    expect(screen.getByTestId('research-report-uncaptured-sources')).toHaveTextContent(
      'refers to 2 numbered sources',
    );
  });

  it('turns an inline marker into a chip that opens the source it names', () => {
    render(<ResearchReportView report={makeReport()} />);

    const chip = screen.getByRole('link', { name: /^Source 2/ });
    expect(chip).toHaveAttribute('href', 'https://nodejs.org/en/blog');
    expect(screen.queryByText('[2]')).not.toBeInTheDocument();
    expect(document.getElementById('research-source-2')).toBeInTheDocument();
  });
});

describe('ResearchReportView follow-up', () => {
  it('renders no composer when the host cannot send the question anywhere', () => {
    render(<ResearchReportView report={makeReport()} />);

    expect(screen.queryByTestId('research-report-follow-up')).toBeNull();
  });

  it('sends the question with the report carried along as grounding', async () => {
    const onAskFollowUp = vi.fn();
    render(<ResearchReportView report={makeReport()} onAskFollowUp={onAskFollowUp} />);

    await userEvent.type(
      screen.getByLabelText('Ask a follow-up about this report'),
      'Which line should we pin?',
    );
    await userEvent.click(screen.getByTestId('research-report-follow-up-send'));

    expect(onAskFollowUp).toHaveBeenCalledTimes(1);
    const prompt = onAskFollowUp.mock.calls[0]![0] as string;
    expect(prompt).toContain('Which line should we pin?');
    expect(prompt).toContain('Node 24 is LTS [1]');
    expect(prompt).toContain('https://nodejs.org/en/about/previous-releases');
  });

  it('refuses to send an empty question', async () => {
    const onAskFollowUp = vi.fn();
    render(<ResearchReportView report={makeReport()} onAskFollowUp={onAskFollowUp} />);

    expect(screen.getByTestId('research-report-follow-up-send')).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Ask a follow-up about this report'), '   {Enter}');
    expect(onAskFollowUp).not.toHaveBeenCalled();
  });
});
