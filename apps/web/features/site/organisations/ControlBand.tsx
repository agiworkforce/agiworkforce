import type { ReactNode } from 'react';
import styles from './enterprise.module.css';

const GROUNDS = { paper: '', mist: 's-mist', coal: 's-coal' } as const;

/** One part of the console on its own ground. `control` is the name a reviewer looks it up by. */
export function ControlBand({
  control,
  id,
  ground,
  children,
}: {
  control: 'Identity' | 'Policy and retention' | 'Audit';
  id: string;
  ground: keyof typeof GROUNDS;
  children: ReactNode;
}) {
  return (
    <div
      role="region"
      aria-labelledby={id}
      className={`${GROUNDS[ground]} ${styles['band']}`}
      data-control={control}
      data-ground={ground}
    >
      <div className={ground === 'mist' ? 's-wrap s-wrap--full' : 's-wrap'}>{children}</div>
    </div>
  );
}
