'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { Arrow } from '@/features/site/components/Action';
import { CompanyMark } from '@/features/site/components/CompanyMark';
import styles from './compare.module.css';

export interface ComparedApp {
  id: string;
  name: string;
  /** The company whose logo stands beside the name. */
  company: string;
  href: string | null;
  facts: Readonly<Record<string, string>>;
}

const EVERY_APP = 'every';

/**
 * One question to a row, one app to a column, no cell marked as better. Choosing an app leaves it
 * and ours, wide enough to read.
 */
export function CompareMatrix({
  labelledBy,
  ours,
  others,
  questions,
}: {
  labelledBy: string;
  ours: ComparedApp;
  others: readonly ComparedApp[];
  questions: readonly { id: string; label: string }[];
}) {
  const name = useId();
  const [chosen, setChosen] = useState(EVERY_APP);
  const against = others.filter((app) => chosen === EVERY_APP || app.id === chosen);
  const apps = [ours, ...against];

  return (
    <div className={styles['matrix']}>
      <div className={styles['choice']}>
        <fieldset className="s-seg">
          <legend className="sr-only">{ours.name} beside</legend>
          {[{ id: EVERY_APP, name: 'Every app', company: null }, ...others].map((app) => (
            <label key={app.id} className="s-seg-item">
              <input
                type="radio"
                name={name}
                value={app.id}
                checked={app.id === chosen}
                onChange={() => setChosen(app.id)}
              />
              {app.company ? <CompanyMark company={app.company} size={16} /> : null}
              {app.name}
            </label>
          ))}
        </fieldset>
      </div>
      <table className={styles['table']} aria-labelledby={labelledBy} data-apps={apps.length}>
        <thead>
          <tr>
            <td />
            {apps.map((app) => (
              <th key={app.id} scope="col">
                <CompanyMark company={app.company} size={22} />
                <span>{app.name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {questions.map((question) => (
            <tr key={question.id}>
              <th scope="row">{question.label}</th>
              {apps.map((app) => (
                <td key={app.id}>
                  <span className={styles['who']} aria-hidden="true">
                    <CompanyMark company={app.company} size={16} />
                    {app.name}
                  </span>
                  <span className={styles['fact']}>{app.facts[question.id]}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">The full comparison</th>
            {apps.map((app) => (
              <td key={app.id}>
                {app.href ? (
                  <Link href={app.href} className={styles['more']}>
                    <span>
                      <span className="sr-only">{ours.name} and </span>
                      {app.name}
                    </span>
                    <Arrow />
                  </Link>
                ) : null}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
