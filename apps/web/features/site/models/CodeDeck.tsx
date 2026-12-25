'use client';

import { useTablistKeyboard } from '@agiworkforce/ui';
import { useId, useState } from 'react';
import styles from './providers.module.css';

export interface CodeSheet {
  label: string;
  code: string;
  note: string;
}

/** The same file as each reader loads it, one sheet at a time. */
export function CodeDeck({ label, sheets }: { label: string; sheets: readonly CodeSheet[] }) {
  const id = useId();
  const [active, setActive] = useState(0);
  const tabId = (index: number) => `${id}-tab-${index}`;
  const { onKeyDown, tabIndexFor } = useTablistKeyboard({
    count: sheets.length,
    active,
    onSelect: setActive,
    tabId,
  });

  return (
    <div className={styles['deck']}>
      <div className="s-seg" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {sheets.map((sheet, index) => (
          <button
            key={sheet.label}
            type="button"
            role="tab"
            className="s-seg-item"
            id={tabId(index)}
            aria-selected={index === active}
            aria-controls={`${id}-sheet-${index}`}
            tabIndex={tabIndexFor(index)}
            onClick={() => setActive(index)}
          >
            {sheet.label}
          </button>
        ))}
      </div>
      <div className={styles['sheets']}>
        {sheets.map((sheet, index) => (
          <div
            key={sheet.label}
            id={`${id}-sheet-${index}`}
            role="tabpanel"
            aria-labelledby={tabId(index)}
            data-on={index === active || undefined}
          >
            <pre tabIndex={index === active ? 0 : -1}>
              <code>{sheet.code}</code>
            </pre>
            <p>{sheet.note}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
