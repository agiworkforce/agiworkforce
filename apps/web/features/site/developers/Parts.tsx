import Link from 'next/link';
import type { ReactNode } from 'react';
import { WaitlistTrigger } from '@/features/marketing/components/WaitlistModal';
import styles from './dev.module.css';

export function More({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={styles['more']}>
      {children}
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
