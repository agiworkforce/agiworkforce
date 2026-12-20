import { describe, expect, it } from 'vitest';
import { render, within } from '@testing-library/react';
import type { Citation, ResearchReport } from '@agiworkforce/types';
import { ResearchReportView } from './ResearchReportView';
import { citationAnchorId } from '../../lib/citation-links';

const SAFE_URL = 'https://nodejs.org/en/about/previous-releases';

function citation(id: string, title: string, url: string): Citation {
  return { id, title, url, accessedAt: '2026-08-05T10:00:00.000Z' };
}

function makeReport(citations: Citation[]): ResearchReport {
  return {
    id: 'report-unsafe',
    queryId: 'req-unsafe',
    title: 'Release status',
    summary: 'Summary.',
    content: 'Body [1] [2] [3] [4].',
    citations,
    keyFindings: [],
    status: 'completed',
    sourcesConsulted: citations.length,
    totalDurationMs: 1_000,
    createdAt: '2026-08-05T10:00:00.000Z',
    completedAt: '2026-08-05T10:00:01.000Z',
  };
}

function sourcesSection(container: HTMLElement): HTMLElement {
  const section = container.querySelector('section[aria-labelledby="research-report-sources"]');
  expect(section).not.toBeNull();
  return section as HTMLElement;
}

describe('ResearchReportView · citation urls that are not http(s)', () => {
  it('lists a javascript:, data: or host-less citation as plain text with no link and no favicon', () => {
    const { container } = render(
      <ResearchReportView
        report={makeReport([
          citation('1', 'Script source', 'javascript:alert(document.cookie)'),
          citation('2', 'Data source', 'data:text/html,<script>alert(1)</script>'),
          citation('3', 'Hostless source', 'example.com/page'),
          citation('4', 'Safe source', SAFE_URL),
        ])}
      />,
    );
    const sources = sourcesSection(container);

    for (const title of ['Script source', 'Data source', 'Hostless source']) {
      expect(within(sources).getByText(title).closest('a')).toBeNull();
    }
    const links = within(sources).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveTextContent('Safe source');
    expect(links[0]).toHaveAttribute('href', SAFE_URL);

    const favicons = [...sources.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(favicons).toEqual(['/api/favicon?domain=nodejs.org']);
  });

  it('keeps the numbered anchor on a refused citation so an in-report [n] still lands', () => {
    const { container } = render(
      <ResearchReportView
        report={makeReport([citation('1', 'Script source', 'javascript:alert(1)')])}
      />,
    );

    const row = within(sourcesSection(container)).getByText('Script source').closest('li');
    expect(row).toHaveAttribute('id', citationAnchorId(1));
  });
});
