import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DELIVERABLE_DOWNLOAD_ACTION, DeliverableCard } from './DeliverableCard';

afterEach(cleanup);

describe('DeliverableCard · file uris that are not a path of this app or http(s)', () => {
  it.each([
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['host-less', 'attacker.example/report.pdf'],
    ['protocol-relative', '//attacker.example/report.pdf'],
    ['backslash', '/\\attacker.example/report.pdf'],
    ['tab after the slash', '/\t/attacker.example/report.pdf'],
    ['newline after the slash', '/\n/attacker.example/report.pdf'],
    ['sentinel host, protocol-relative', '//in-app.invalid/report.pdf'],
    ['sentinel host, backslash', '/\\in-app.invalid/report.pdf'],
    ['sentinel host, tab', '/\t/in-app.invalid/report.pdf'],
    ['sentinel host with credentials', '//u:p@in-app.invalid/report.pdf'],
  ])('shows a %s file without a download link', (_, uri) => {
    render(<DeliverableCard name="report.pdf" uri={uri} mimeType="application/pdf" />);

    const card = screen.getByTestId('deliverable-card');
    expect(card.tagName).toBe('DIV');
    expect(card).not.toHaveAttribute('href');
    expect(screen.getByText('report.pdf')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText(DELIVERABLE_DOWNLOAD_ACTION)).toBeNull();
  });

  it.each([
    ['a path of this app', '/api/files/gf-pdf'],
    ['an https address', 'https://files.example.org/report.pdf?sig=abc'],
  ])('downloads %s as written', (_, uri) => {
    render(<DeliverableCard name="report.pdf" uri={uri} mimeType="application/pdf" />);

    const link = screen.getByRole('link', { name: /report\.pdf/i });
    expect(link).toHaveAttribute('href', uri);
    expect(link).toHaveAttribute('download', 'report.pdf');
  });
});
