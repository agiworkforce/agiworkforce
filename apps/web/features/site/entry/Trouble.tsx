import type { ReactNode } from 'react';
import { AgiMark } from '@agiworkforce/ui/agi-mark';
import { Squares } from '@/features/site/components/Squares';
import '@/features/site/styles/tokens.css';
import '@/features/site/styles/base.css';
import styles from './trouble.module.css';

/**
 * What an error boundary shows: what happened, what to do, and a reference if there is one. It
 * brings no menu, search or footer, because every route carries it.
 */
export function Trouble({
  title,
  children,
  actions,
  reference,
  foot,
}: {
  title: string;
  children: ReactNode;
  actions: ReactNode;
  reference?: string;
  foot?: ReactNode;
}) {
  return (
    <div data-site="page" className={styles['page']}>
      <Squares className="s-ground" />
      <main id="main-content" className={styles['body']}>
        <AgiMark size={40} />
        <h1 className="s-hero">{title}</h1>
        <div className={styles['words']}>{children}</div>
        <div className="s-actions">{actions}</div>
        {reference ? <p className={styles['reference']}>{reference}</p> : null}
      </main>
      {foot ? <footer className={styles['foot']}>{foot}</footer> : null}
    </div>
  );
}
