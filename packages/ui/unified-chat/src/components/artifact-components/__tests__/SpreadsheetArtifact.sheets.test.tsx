import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SpreadsheetArtifact } from '../SpreadsheetArtifact';
import type { Artifact } from '../../../lib/types';

const artifact = {
  id: 'workbook-1',
  type: 'spreadsheet',
  title: 'Grant application',
  content: 'item,cost\nrent,900\nfuel,300',
} as unknown as Artifact;

const sheets = [
  { name: 'Budget', content: 'item,cost\nrent,900\nfuel,300' },
  { name: 'Review', content: 'reviewer,status\nAda,approved' },
  { name: 'Empty', content: '' },
];

describe('SpreadsheetArtifact worksheet tabs', () => {
  it('shows no tab strip for a table that is not a workbook', () => {
    render(<SpreadsheetArtifact artifact={artifact} />);

    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('shows the tab of a one-sheet workbook with its name, selected', () => {
    render(<SpreadsheetArtifact artifact={artifact} sheets={[sheets[0]!]} />);

    const tabs = within(screen.getByRole('tablist', { name: 'Worksheets' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Budget']);
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
  });

  it('lists every worksheet as a tab with the first selected', () => {
    render(<SpreadsheetArtifact artifact={artifact} sheets={sheets} />);

    const tabs = within(screen.getByRole('tablist', { name: 'Worksheets' })).getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Budget', 'Review', 'Empty']);
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('rent')).toBeTruthy();
  });

  it('switches the grid to the chosen worksheet and puts the selection back on A1', () => {
    render(<SpreadsheetArtifact artifact={artifact} sheets={sheets} />);
    fireEvent.click(screen.getByRole('gridcell', { name: /rent/ }));
    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('A2');

    fireEvent.click(screen.getByRole('tab', { name: 'Review' }));

    expect(screen.getByRole('tab', { name: 'Review' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByText('Ada')).toBeTruthy();
    expect(screen.queryByText('rent')).toBeNull();
    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('A1');
    expect(screen.getByTestId('spreadsheet-cell-contents').textContent).toBe('reviewer');
  });

  it('numbers rows from the worksheet row the sheet starts on and shows its formulas', () => {
    render(
      <SpreadsheetArtifact
        artifact={artifact}
        sheets={[
          {
            name: 'Budget',
            content: 'item,cost\nrent,900\ntotal,900',
            firstRow: 3,
            formulas: new Map([['B5', '=SUM(B4:B4)']]),
          },
        ]}
      />,
    );

    const rowNumbers = screen.getAllByRole('rowheader').map((cell) => cell.textContent);
    expect(rowNumbers).toEqual(['3', '4', '5']);
    fireEvent.click(screen.getAllByRole('gridcell', { name: '900' })[1]!);
    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('B5');
    expect(screen.getByTestId('spreadsheet-cell-contents').textContent).toBe('=SUM(B4:B4)');
  });

  it('keeps the tabs reachable on a worksheet that has no table', () => {
    render(<SpreadsheetArtifact artifact={artifact} sheets={sheets} />);

    fireEvent.click(screen.getByRole('tab', { name: 'Empty' }));
    expect(screen.getByTestId('spreadsheet-artifact-fallback')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Budget' }));
    expect(screen.getByText('rent')).toBeTruthy();
  });
});
