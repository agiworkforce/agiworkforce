import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CopyLine } from '../CopyLine';

function clipboard(writeText: () => Promise<void>) {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
}

describe('CopyLine', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says when the command was copied', async () => {
    clipboard(() => Promise.resolve());
    render(<CopyLine command="agi login" />);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText('Copied')).toBeInTheDocument();
  });

  it('selects the command and says so when the browser refuses to copy', async () => {
    clipboard(() => Promise.reject(new Error('denied')));
    render(<CopyLine command="agi login" />);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText('Selected, copy it now')).toBeInTheDocument();
    expect(window.getSelection()?.toString().replace(/\s+/gu, ' ')).toContain('agi login');
  });
});
