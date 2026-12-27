import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { OutputsList } from './OutputsList';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('OutputsList · output uris that are not a path of this app or http(s)', () => {
  it.each([
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['host-less', 'example.com/report.pdf'],
    ['protocol-relative', '//attacker.example/report.pdf'],
  ])('offers no open action for a %s uri', (_, uri) => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<OutputsList outputs={[{ id: 'out-1', name: 'report.pdf', uri }]} />);

    expect(screen.getByText('report.pdf')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open report.pdf' })).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    ['a path of this app', '/api/files/file-report'],
    ['an https address', 'https://files.example.org/report.pdf?sig=abc'],
  ])('opens %s as written', (_, uri) => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(<OutputsList outputs={[{ id: 'out-2', name: 'report.pdf', uri }]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Open report.pdf' }));
    expect(open).toHaveBeenCalledWith(uri, '_blank', 'noopener,noreferrer');
  });
});
