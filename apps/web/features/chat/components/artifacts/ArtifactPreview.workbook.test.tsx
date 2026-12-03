import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ArtifactPreview, type ArtifactData } from './ArtifactPreview';
import {
  WorkbookPreviewLimitError,
  WORKBOOK_PREVIEW_TOO_LARGE,
} from '../../lib/office-file-preview';
import { downloadGeneratedFile } from '../../utils/downloadArtifacts';

const loadWorkbookSheets = vi.fn();

vi.mock('../../utils/downloadArtifacts', async (importOriginal) => ({
  ...(await importOriginal<MockedModule0>()),
  downloadGeneratedFile: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../lib/office-file-preview', async (importOriginal) => ({
  ...(await importOriginal<MockedModule1>()),
  loadWorkbookSheets: (uri: string) => loadWorkbookSheets(uri),
}));

const SHEETS = [
  { name: 'Instructions', csv: 'step,note\n1,Fill in the budget' },
  { name: 'Budget', csv: 'item,cost\nrent,900' },
];

function workbookArtifact(overrides: Partial<ArtifactData> = {}): ArtifactData {
  return {
    id: 'genfile-workbook',
    type: 'spreadsheet',
    language: 'csv',
    title: 'Grant application.xlsx',
    content: SHEETS[0]!.csv,
    generatedFile: {
      id: 'workbook',
      computeSessionId: 'generated-message-1',
      ownerUserId: '',
      sourceSurface: 'web',
      privacyMode: 'managed',
      providerMode: 'ManagedGateway',
      kind: 'xlsx',
      fileName: 'Grant application.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      uri: '/api/files/workbook',
      byteCount: 4096,
      checksumSha256: '',
      previewDerivatives: [],
      createdAt: '2026-10-13T00:00:00.000Z',
    },
    ...overrides,
  };
}

beforeEach(() => {
  vi.mocked(downloadGeneratedFile).mockClear();
  loadWorkbookSheets.mockReset();
  loadWorkbookSheets.mockResolvedValue(SHEETS);
});

describe('ArtifactPreview · generated workbook', () => {
  it('shows a tab for every worksheet and switches between them without touching the artifact', async () => {
    render(<ArtifactPreview variant="panel" artifact={workbookArtifact()} />);

    const tabs = await screen.findByRole('tablist', { name: 'Worksheets' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Instructions', 'Budget']);
    expect(loadWorkbookSheets).toHaveBeenCalledWith('/api/files/workbook');

    fireEvent.click(within(tabs).getByRole('tab', { name: 'Budget' }));
    expect(screen.getByText('rent')).toBeTruthy();
    expect(screen.queryByText('Fill in the budget')).toBeNull();
  });

  it('says when the file was last modified even without a version history', async () => {
    render(<ArtifactPreview variant="panel" artifact={workbookArtifact()} />);

    const modified = await screen.findByTestId('artifact-last-modified');
    expect(modified.textContent).toMatch(/ago|now/);
    expect(modified.getAttribute('datetime')).toBe('2026-10-13T00:00:00.000Z');
  });

  it('keeps the single table when the workbook cannot be read', async () => {
    loadWorkbookSheets.mockRejectedValue(new Error('HTTP 500'));
    render(<ArtifactPreview variant="panel" artifact={workbookArtifact()} />);

    await waitFor(() => expect(loadWorkbookSheets).toHaveBeenCalled());
    expect(screen.queryByRole('tablist', { name: 'Worksheets' })).toBeNull();
    expect(screen.getByText('Fill in the budget')).toBeTruthy();
  });

  it('explains an oversized workbook without replacing the saved table', async () => {
    const user = userEvent.setup();
    loadWorkbookSheets.mockRejectedValue(new WorkbookPreviewLimitError());
    render(<ArtifactPreview variant="panel" artifact={workbookArtifact()} />);

    expect(await screen.findByText(WORKBOOK_PREVIEW_TOO_LARGE)).toBeTruthy();
    expect(screen.queryByRole('tablist', { name: 'Worksheets' })).toBeNull();
    expect(screen.getByText('Fill in the budget')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Download artifact' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Download generated file' }));
    await waitFor(() =>
      expect(downloadGeneratedFile).toHaveBeenCalledWith(
        '/api/files/workbook',
        'Grant application.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ),
    );
  });

  it('shows no tabs when the shown content is no longer the workbook', async () => {
    render(
      <ArtifactPreview
        variant="panel"
        artifact={workbookArtifact({ content: 'item,cost\nrent,950' })}
      />,
    );

    await waitFor(() => expect(loadWorkbookSheets).toHaveBeenCalled());
    expect(screen.queryByRole('tablist', { name: 'Worksheets' })).toBeNull();
  });

  it('does not read a workbook for a plain table', () => {
    render(
      <ArtifactPreview variant="panel" artifact={workbookArtifact({ generatedFile: undefined })} />,
    );

    expect(loadWorkbookSheets).not.toHaveBeenCalled();
  });
});

describe('ArtifactPreview · styled workbook', () => {
  const PLAIN_STYLE = {
    fill: null,
    color: null,
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    size: null,
    family: null,
    align: null,
    vertical: null,
    wrap: false,
    indent: 0,
    top: null,
    right: null,
    bottom: null,
    left: null,
  };
  const STYLED = {
    name: 'Budget',
    csv: 'Item,Cost\nRent,900',
    firstRow: 1,
    formulas: new Map<string, string>(),
    look: {
      rows: 2,
      columns: 2,
      font: { family: null, size: 11 },
      styles: [{ ...PLAIN_STYLE, fill: '245A3C', color: 'FFFFFF', bold: true }],
      cells: new Map([[0, 0]]),
      columnWidths: [120, 80],
      rowHeights: new Map<number, number>(),
      defaultRowHeight: 20,
      merges: [],
      frozenRows: 0,
      frozenColumns: 0,
      gridlines: true,
      lists: [],
    },
  };

  it('draws the fill and bold the workbook sets on the cells of the panel', async () => {
    loadWorkbookSheets.mockResolvedValue([STYLED]);
    render(
      <ArtifactPreview variant="panel" artifact={workbookArtifact({ content: STYLED.csv })} />,
    );

    await waitFor(() =>
      expect(screen.getByRole('gridcell', { name: 'Item' }).style.backgroundColor).toBe(
        'rgb(36, 90, 60)',
      ),
    );
    const item = screen.getByRole('gridcell', { name: 'Item' });
    expect(item.style.fontWeight).toBe('700');
    expect(item.style.color).toBe('rgb(255, 255, 255)');
    expect(screen.getByRole('gridcell', { name: 'Rent' }).style.backgroundColor).toBe('');
  });

  it('shows the one sheet tab, the formatted empty rows and the list arrow of a template in the panel', async () => {
    loadWorkbookSheets.mockResolvedValue([
      {
        ...STYLED,
        look: {
          ...STYLED.look,
          rows: 5,
          cells: new Map([
            [0, 0],
            [4 * 16_384 + 1, 0],
          ]),
          lists: [{ row: 1, column: 1, rows: 4, columns: 1 }],
        },
      },
    ]);
    render(
      <ArtifactPreview variant="panel" artifact={workbookArtifact({ content: STYLED.csv })} />,
    );

    const tab = await screen.findByRole('tab', { name: 'Budget' });
    expect(tab.getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByRole('rowheader').map((header) => header.textContent)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
    const lastRow = screen.getAllByRole('row').at(-1)!;
    expect(within(lastRow).getAllByRole('gridcell')[1]!.style.backgroundColor).toBe(
      'rgb(36, 90, 60)',
    );
    expect(screen.getAllByTestId('spreadsheet-list-marker')).toHaveLength(4);
  });
});

describe('ArtifactPreview · one header above the sheet', () => {
  const BUDGET = [
    {
      name: 'Budget',
      csv: 'Category,Amount\nRent,1200.00\nFood,400.50\nTotal,1600.50',
      firstRow: 1,
      formulas: new Map([['B4', '=SUM(B2:B3)']]),
    },
  ];

  it('shows the file once, in the header, with the sheet right under it', async () => {
    loadWorkbookSheets.mockResolvedValue(BUDGET);
    render(
      <ArtifactPreview
        variant="panel"
        onClose={vi.fn()}
        artifact={workbookArtifact({ content: BUDGET[0]!.csv, title: 'monthly_budget.xlsx' })}
      />,
    );

    await screen.findByRole('gridcell', { name: '400.50' });
    expect(screen.queryByTestId('generated-file-card')).toBeNull();
    expect(screen.getAllByText('monthly_budget.xlsx')).toHaveLength(1);
    expect(screen.queryByText(/rows · /)).toBeNull();
  });

  it('shows the formula of the total cell and the stored format of the food cell', async () => {
    loadWorkbookSheets.mockResolvedValue(BUDGET);
    render(
      <ArtifactPreview variant="panel" artifact={workbookArtifact({ content: BUDGET[0]!.csv })} />,
    );

    fireEvent.click(await screen.findByRole('gridcell', { name: '1600.50' }));
    expect(screen.getByTestId('spreadsheet-cell-contents').textContent).toBe('=SUM(B2:B3)');
    fireEvent.click(screen.getByRole('gridcell', { name: '400.50' }));
    expect(screen.getByTestId('spreadsheet-cell-address').textContent).toBe('B3');
    expect(screen.getByTestId('spreadsheet-cell-contents').textContent).toBe('400.50');
  });

  it('keeps only download, expand, more and close in the bar and moves share into More', async () => {
    render(<ArtifactPreview variant="panel" onClose={vi.fn()} artifact={workbookArtifact()} />);
    await screen.findByRole('tablist', { name: 'Worksheets' });

    expect(screen.getByRole('button', { name: 'Download artifact' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enter fullscreen' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close artifact viewer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share artifact' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy contents' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'More artifact actions' }));
    const menu = screen.getByRole('menu', { name: 'More artifact actions' });
    expect(within(menu).getByRole('menuitem', { name: 'Share artifact' })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: 'Copy contents' })).toBeInTheDocument();
  });
});

type MockedModule0 = typeof import('../../utils/downloadArtifacts');
type MockedModule1 = typeof import('../../lib/office-file-preview');
