'use client';

import { useId, useRef, type ReactNode } from 'react';
import { CopyText } from './CopyText';
import styles from './press.module.css';

/** The company described at the length an editor has room for. Both lengths are in the page. */
export function Boilerplate({
  lengths,
}: {
  lengths: readonly { name: string; text: ReactNode }[];
}) {
  const id = useId();
  const words = useRef<HTMLDivElement>(null);
  return (
    <div className={styles['sheet']}>
      <div className={styles['sheetBar']}>
        <div className="s-seg" role="radiogroup" aria-label="Length">
          {lengths.map((length, index) => (
            <label key={length.name} className="s-seg-item">
              <input
                type="radio"
                name={`${id}-length`}
                value={length.name}
                defaultChecked={index === 0}
              />
              {length.name}
            </label>
          ))}
        </div>
        <CopyText label="the description that is showing" from={words} />
      </div>
      <div ref={words} className={styles['lengths']}>
        {lengths.map((length) => (
          <p key={length.name} data-length={length.name}>
            {length.text}
          </p>
        ))}
      </div>
    </div>
  );
}
