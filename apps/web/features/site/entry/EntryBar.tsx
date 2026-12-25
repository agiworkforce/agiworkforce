'use client';

import type { ReactNode } from 'react';
import { ThemeSwitch } from '@/features/site/components/ThemeSwitch';
import bar from '@/features/site/components/site-header.module.css';

/**
 * The site's floating bar with only the way home and the theme in it. Sign-in and the error screens
 * also open inside the product, so it leaves the site menus and search out of their bundles.
 */
export function EntryBar({ home }: { home: ReactNode }) {
  return (
    <header className={bar['header']} data-site="part">
      <div className={`s-wrap ${bar['bar']}`}>
        {home}
        <div className={bar['end']}>
          <ThemeSwitch className={bar['icon'] ?? ''} />
        </div>
      </div>
    </header>
  );
}

export const ENTRY_HOME_CLASS = bar['home'];
