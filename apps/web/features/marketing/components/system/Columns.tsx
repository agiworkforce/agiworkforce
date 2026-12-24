import type { ReactNode } from 'react';

export interface Column {
  /** The short name above the title, such as the mode a column describes. */
  label?: string;
  title: string;
  body: ReactNode;
  points: readonly string[];
  action?: ReactNode;
}

/** Up to three choices side by side, each under a rule and closing with its own action. */
export function Columns({ columns }: { columns: readonly Column[] }) {
  return (
    <div className="agi-ds-columns" data-wide="">
      {columns.map((column) => (
        <div className="agi-ds-column" key={column.title}>
          {column.label ? <p className="agi-ds-column-label">{column.label}</p> : null}
          <h3 className="agi-ds-column-title">{column.title}</h3>
          <p className="agi-ds-column-body">{column.body}</p>
          <ul className="agi-ds-points">
            {column.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          {column.action}
        </div>
      ))}
    </div>
  );
}
