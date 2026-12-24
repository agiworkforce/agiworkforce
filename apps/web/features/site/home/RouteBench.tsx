'use client';

import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import { Arrow } from '@/features/site/components/Action';
import { Window } from '@/features/site/components/Window';
import styles from './route-bench.module.css';

export interface RouteChoice {
  id: string;
  name: string;
  line: string;
  scene: ReactNode;
  receipt: readonly { label: string; value: string }[];
  action: { href: string; label: string };
}

/** Three places a request can run. The terminal and the receipt beneath it change with the choice. */
export function RouteBench({ routes, legend }: { routes: readonly RouteChoice[]; legend: string }) {
  const name = useId();
  const [chosen, setChosen] = useState(routes[0]?.id ?? '');
  const route = routes.find((entry) => entry.id === chosen) ?? routes[0];
  if (!route) return null;

  return (
    <div className={styles['bench']}>
      <div className={styles['choices']}>
        <fieldset className="s-seg">
          <legend className="sr-only">{legend}</legend>
          {routes.map((entry) => (
            <label key={entry.id} className="s-seg-item">
              <input
                type="radio"
                name={name}
                value={entry.id}
                checked={entry.id === route.id}
                onChange={() => setChosen(entry.id)}
              />
              {entry.name}
            </label>
          ))}
        </fieldset>
        <p key={route.id} className={styles['line']} aria-live="polite">
          {route.line}
        </p>
      </div>
      <div className={styles['terminal']}>
        {routes.map((entry) => (
          <div key={entry.id} data-on={entry.id === route.id || undefined}>
            <Window>{entry.scene}</Window>
          </div>
        ))}
      </div>
      <dl className={styles['receipt']} aria-live="polite">
        {route.receipt.map((row, index) => (
          <div key={row.label}>
            <dt>{row.label}</dt>
            <dd key={route.id} style={{ animationDelay: `${index * 45}ms` }}>
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      <Link href={route.action.href} className={styles['more']}>
        {route.action.label}
        <Arrow />
      </Link>
    </div>
  );
}
