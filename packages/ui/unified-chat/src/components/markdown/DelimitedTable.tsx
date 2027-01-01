import { SquarePen } from 'lucide-react';
import { useUiTranslation } from '@agiworkforce/ui';
import {
  parseTabular,
  spreadsheetSafeExport,
  SPREADSHEET_COLUMN_CAP,
  SPREADSHEET_ROW_CAP,
} from '../../lib/tabular';
import type { TabularData } from '../../lib/tabular';
import { cn } from '../../lib/utils';
import { useCodeBlockEditor } from './codeBlockEditor';
import { codeFileFor } from './codeFileName';
import { downloadTextFile } from './downloadTextFile';
import { MarkdownTable, TableActionButton } from './MarkdownTable';
import { markdownTableCellClass } from './markdownTableCell';

const DELIMITED_LANGUAGES: ReadonlySet<string> = new Set(['csv', 'tsv']);

/** The table a CSV or TSV block holds, or null when only its text can show all of it. */
export function delimitedTableFrom(language: string, code: string): TabularData | null {
  if (!DELIMITED_LANGUAGES.has(language)) return null;
  const data = parseTabular(code, language === 'tsv' && code.includes('\t') ? '\t' : undefined);
  if (!data || data.source !== 'delimited' || data.rows.length === 0) return null;
  return data.rows.length > SPREADSHEET_ROW_CAP || data.columns.length > SPREADSHEET_COLUMN_CAP
    ? null
    : data;
}

export function DelimitedTable({
  data,
  code,
  language,
}: {
  data: TabularData;
  code: string;
  language: string;
}) {
  const { t } = useUiTranslation('chat');
  const openInPanel = useCodeBlockEditor();
  const alignment = (column: number) => (data.numericColumns[column] ? 'right' : undefined);
  return (
    <MarkdownTable
      text={code}
      onDownload={() => {
        const file = codeFileFor(language);
        const { body, mimeType } = spreadsheetSafeExport(code, file.extension);
        downloadTextFile(body, file.fileName, mimeType);
      }}
      actions={
        openInPanel ? (
          <TableActionButton
            label={t('markdownTable.open', 'Open this table beside the chat')}
            onClick={() => openInPanel(code)}
          >
            <SquarePen className="h-4 w-4" aria-hidden="true" />
          </TableActionButton>
        ) : null
      }
    >
      <thead>
        <tr>
          {data.columns.map((name, column) => (
            <th
              key={column}
              scope="col"
              className={cn(markdownTableCellClass(name, alignment(column)), 'font-semibold')}
            >
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.rows.map((cells, row) => (
          <tr key={row}>
            {data.columns.map((_, column) => (
              <td
                key={column}
                className={markdownTableCellClass(cells[column] ?? '', alignment(column))}
              >
                {cells[column] ?? ''}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </MarkdownTable>
  );
}
