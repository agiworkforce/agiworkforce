import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast: { error: toastError } }));

import { SpreadsheetArtifact } from '../SpreadsheetArtifact';
import type { Artifact } from '../../../lib/types';

const artifact = {
  id: 'sheet-1',
  type: 'spreadsheet',
  title: 'Quarterly',
  content: 'region,units\nnorth,10\nsouth,20\neast,30',
} as unknown as Artifact;

function grid() {
  return screen.getByRole('grid');
}

function selectedCell() {
  return grid().querySelector('[aria-selected="true"]');
}

describe('SpreadsheetArtifact keyboard selection', () => {
  it('exposes the sheet as a grid with lettered columns and numbered rows', () => {
    render(<SpreadsheetArtifact artifact={artifact} />);

    expect(grid().getAttribute('aria-label')).toBe('Quarterly');
    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['A', 'B']);
    expect(screen.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(screen.getAllByRole('gridcell').length).toBe(8);
  });

  it('starts on A1 and moves with the arrow keys, which only the mouse could do', () => {
    render(<SpreadsheetArtifact artifact={artifact} />);
    const region = grid();

    expect(selectedCell()?.textContent).toBe('region');
    expect(region.getAttribute('aria-activedescendant')).toBe(selectedCell()?.id);

    fireEvent.keyDown(region, { key: 'ArrowDown' });
    expect(selectedCell()?.textContent).toContain('north');

    fireEvent.keyDown(region, { key: 'ArrowRight' });
    expect(selectedCell()?.textContent).toContain('10');

    fireEvent.keyDown(region, { key: 'ArrowDown' });
    expect(selectedCell()?.textContent).toContain('20');

    fireEvent.keyDown(region, { key: 'ArrowLeft' });
    expect(selectedCell()?.textContent).toContain('south');
  });

  it('stops at the edges instead of wrapping to another row', () => {
    render(<SpreadsheetArtifact artifact={artifact} />);
    const region = grid();

    fireEvent.keyDown(region, { key: 'ArrowLeft' });
    expect(selectedCell()?.textContent).toBe('region');

    fireEvent.keyDown(region, { key: 'ArrowUp' });
    expect(selectedCell()?.textContent).toBe('region');
  });

  it('jumps to the last row and column with a modifier', () => {
    render(<SpreadsheetArtifact artifact={artifact} />);
    const region = grid();

    fireEvent.keyDown(region, { key: 'ArrowDown' });
    fireEvent.keyDown(region, { key: 'ArrowDown', ctrlKey: true });
    expect(selectedCell()?.textContent).toContain('east');

    fireEvent.keyDown(region, { key: 'End' });
    expect(selectedCell()?.textContent).toContain('30');
  });

  it('clears the selection on Escape', () => {
    render(<SpreadsheetArtifact artifact={artifact} />);
    const region = grid();

    expect(selectedCell()).not.toBeNull();

    fireEvent.keyDown(region, { key: 'Escape' });
    expect(selectedCell()).toBeNull();
    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('');
  });

  it('reaches the same cell the mouse reaches, so both paths select one thing', () => {
    render(<SpreadsheetArtifact artifact={artifact} />);
    const region = grid();

    fireEvent.click(screen.getAllByRole('gridcell')[3]!);
    const byMouse = selectedCell()?.textContent;

    fireEvent.keyDown(region, { key: 'Escape' });
    fireEvent.keyDown(region, { key: 'ArrowDown' });
    fireEvent.keyDown(region, { key: 'ArrowDown' });
    fireEvent.keyDown(region, { key: 'ArrowRight' });
    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('B2');

    expect(selectedCell()?.textContent).toBe(byMouse);
  });

  describe('Ctrl+C on the selected cell', () => {
    afterEach(() => {
      toastError.mockClear();
      Object.defineProperty(document, 'execCommand', { value: undefined, configurable: true });
    });

    function setClipboard(writeText: (text: string) => Promise<void>) {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });
    }

    it('copies the cell and says so', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard(writeText);
      render(<SpreadsheetArtifact artifact={artifact} />);
      fireEvent.keyDown(grid(), { key: 'ArrowDown' });

      fireEvent.keyDown(grid(), { key: 'c', ctrlKey: true });

      expect(await screen.findByText('Cell copied')).toBeTruthy();
      expect(writeText).toHaveBeenCalledWith('north');
      expect(toastError).not.toHaveBeenCalled();
    });

    it('tells the user when the browser refuses the write, instead of failing silently', async () => {
      setClipboard(vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')));
      Object.defineProperty(document, 'execCommand', { value: () => false, configurable: true });
      render(<SpreadsheetArtifact artifact={artifact} />);
      fireEvent.keyDown(grid(), { key: 'ArrowDown' });

      fireEvent.keyDown(grid(), { key: 'c', ctrlKey: true });

      await vi.waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
      expect(screen.queryByText('Cell copied')).toBeNull();
    });
  });
});
