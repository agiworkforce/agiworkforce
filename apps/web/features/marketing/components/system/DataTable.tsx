import type { ReactNode } from 'react';
import './data-table.css';

export interface DataTableColumn {
  key: string;
  label: string;
  numeric?: boolean;
}

export interface DataTableRow {
  id: string;
  heading: ReactNode;
  cells: Readonly<Record<string, ReactNode>>;
}

/**
 * A real table: one header row, one header cell per row. Under the phone
 * breakpoint each row becomes a block and every cell carries its column name,
 * so nothing scrolls sideways and nothing is dropped.
 */
export function DataTable({
  caption,
  rowHeading,
  columns,
  rows,
}: {
  caption: string;
  rowHeading: string;
  columns: readonly DataTableColumn[];
  rows: readonly DataTableRow[];
}) {
  return (
    <div className="agi-ds-datatable">
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{rowHeading}</th>
            {columns.map((column) => (
              <th scope="col" key={column.key} data-numeric={column.numeric || undefined}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <th scope="row">{row.heading}</th>
              {columns.map((column) => (
                <td
                  key={column.key}
                  data-label={column.label}
                  data-numeric={column.numeric || undefined}
                >
                  {row.cells[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
