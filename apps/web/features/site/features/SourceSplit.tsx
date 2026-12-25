'use client';

import { useState, type CSSProperties, type ReactNode } from 'react';
import styles from './artifacts.module.css';

/** One document, two readings. The whole sheet is the slider, so it drags, taps and takes arrows. */
export function SourceSplit({
  label,
  preview,
  source,
}: {
  label: string;
  preview: ReactNode;
  source: ReactNode;
}) {
  const [at, setAt] = useState(54);
  return (
    <div className={styles['split']} style={{ '--at': at } as CSSProperties}>
      <div className={styles['preview']}>{preview}</div>
      <div className={styles['source']} aria-hidden="true">
        {source}
      </div>
      <span className={styles['grip']} aria-hidden="true">
        <i />
      </span>
      <input
        type="range"
        min={18}
        max={92}
        value={at}
        aria-label={label}
        aria-valuetext={`Preview ${at} percent, source ${100 - at} percent`}
        onChange={(event) => setAt(Number(event.target.value))}
      />
    </div>
  );
}
