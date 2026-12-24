'use client';

import { useEffect, useState, type ReactNode } from 'react';
import styles from './boundary-lanes.module.css';

export interface Lane {
  meta: string;
  title: string;
  body: string;
}

const LANES = /^Local: (?<local>.*?) BYOK: (?<byok>.*?) Cloud: (?<cloud>.*)$/su;

/** Reads "Local: … BYOK: … Cloud: …" into its three answers. */
export function readLanes(value: string): readonly string[] {
  const found = LANES.exec(value)?.groups;
  return found ? [found['local'] ?? '', found['byok'] ?? '', found['cloud'] ?? ''] : [value];
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Three lanes that run from what each mode is down through every kind of data. The lane a reader
 * chooses stays marked, and on a phone it is the one shown.
 */
export function BoundaryLanes({
  lanes,
  rows,
  modes,
  data,
}: {
  lanes: readonly Lane[];
  rows: readonly { label: string; value: string }[];
  modes: ReactNode;
  data: ReactNode;
}) {
  const [chosen, setChosen] = useState(0);
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  const on = (index: number) => (index === chosen ? true : undefined);

  return (
    <div className={styles.lanes} data-live={live || undefined}>
      <div className={styles.head}>
        <div className={styles.bar} role="group" aria-label="Mark the answers for">
          {lanes.map((lane, index) => (
            <button
              key={lane.meta}
              type="button"
              aria-pressed={index === chosen}
              onClick={() => setChosen(index)}
            >
              {lane.meta}
            </button>
          ))}
        </div>
      </div>

      <section
        id="boundaries"
        className={styles.modes}
        aria-labelledby="agi-security-boundaries-title"
      >
        <div className={styles.side}>{modes}</div>
        {lanes.map((lane, index) => (
          <div key={lane.meta} className={styles.cell} data-on={on(index)}>
            <h3 className="s-h3">
              <span className="s-tone">{lane.meta}. </span>
              {lane.title}
            </h3>
            <p>{lane.body}</p>
          </div>
        ))}
      </section>

      <section id="data" aria-labelledby="agi-security-data-title">
        <div className={styles.dataHead}>{data}</div>
        <table className={styles.matrix}>
          <caption className="sr-only">Where data lives</caption>
          <thead className="sr-only">
            <tr>
              <th scope="col">Data</th>
              {lanes.map((lane) => (
                <th scope="col" key={lane.meta}>
                  {lane.meta}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className={styles.side}>
                  {row.label}
                </th>
                {readLanes(row.value).map((answer, index) => (
                  <td
                    key={lanes[index]?.meta}
                    className={styles.cell}
                    data-on={on(index)}
                    data-lane={lanes[index]?.meta}
                  >
                    {sentence(answer)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
