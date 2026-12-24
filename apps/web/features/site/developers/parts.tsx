import Link from 'next/link';
import type { ReactNode } from 'react';
import { WaitlistTrigger } from '@/features/marketing/components/WaitlistModal';
import { Arrow } from '@/features/site/components/Action';
import styles from './dev.module.css';

export function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={styles['more']}>
      {children}
      <Arrow />
    </Link>
  );
}

export function EnterpriseAccess() {
  return (
    <WaitlistTrigger
      label="Discuss Enterprise access"
      source="website"
      className={`s-btn ${styles['lineButton']}`}
    />
  );
}
