import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const downloadTextFile = vi.hoisted(() => vi.fn());
vi.mock('../downloadTextFile', () => ({ downloadTextFile }));

import { DelimitedTable, delimitedTableFrom } from '../DelimitedTable';

const CSV = ',Name\n1, Ana \n2,Ben';

function show(language: string, code: string) {
  const data = delimitedTableFrom(language, code);
  if (!data) throw new Error('the text is no table');
  render(<DelimitedTable data={data} code={code} language={language} />);
}

describe('a CSV or TSV answer drawn as a table', () => {
  const writeText = vi.fn(async () => undefined);

  beforeEach(() => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('copies and downloads the text of the answer, not the drawn table', async () => {
    show('csv', CSV);
    expect(screen.getByRole('columnheader', { name: 'Column 1' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Copy table' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(CSV));

    fireEvent.click(screen.getByRole('button', { name: 'Download as CSV' }));
    expect(downloadTextFile).toHaveBeenCalledWith(
      CSV,
      expect.stringMatching(/\.csv$/u),
      expect.stringContaining('csv'),
    );
  });

  it('keeps a tab separated block apart at its tabs, and its own file type', () => {
    const code = 'City, State\tSales\nAustin, TX\t12';
    const data = delimitedTableFrom('tsv', code);
    expect(data?.columns).toEqual(['City, State', 'Sales']);
    expect(data?.rows).toEqual([['Austin, TX', '12']]);

    show('tsv', code);
    fireEvent.click(screen.getByRole('button', { name: 'Download as CSV' }));
    expect(downloadTextFile.mock.calls[0]?.[1]).toMatch(/\.tsv$/u);
  });
});
