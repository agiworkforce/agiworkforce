import type { CSSProperties } from 'react';
import type { MaintenanceWindow } from '@/lib/service-notices/maintenance-window';
import styles from './statement.module.css';

const share = (value: number) => Math.min(1, Math.max(0, value));

/** The announced window laid out on a line of time, with where we are on it as the page is served. */
export function Hours({
  window,
  start,
  end,
}: {
  window: MaintenanceWindow;
  start: string;
  end: string;
}) {
  const now = Date.now();
  const from = Math.min(now, window.startsAt.getTime());
  const length = window.endsAt.getTime() - from;
  const at = (moment: number) => share((moment - from) / length);
  return (
    <div
      className={styles['hours']}
      style={{ '--start': at(window.startsAt.getTime()), '--now': at(now) } as CSSProperties}
      aria-hidden="true"
    >
      <i className={styles['period']} />
      <i className={styles['now']} />
      <span>{start}</span>
      <span>{end}</span>
    </div>
  );
}
