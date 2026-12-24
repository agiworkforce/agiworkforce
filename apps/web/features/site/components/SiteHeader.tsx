'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { PRODUCT_BRAND } from '@agiworkforce/types';
import {
  CHAT_ROOT_HREF,
  CONTACT_SALES_HREF,
  SIGN_IN_HREF,
  WEB_ENTRY_HREF,
} from '@/features/marketing/components/system/nav';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { Action } from './Action';
import { SiteFind } from './SiteFind';
import { SiteMenu } from './SiteMenu';
import { SiteNav } from './SiteNav';
import { ThemeSwitch } from './ThemeSwitch';
import styles from './site-header.module.css';

export function SiteHeader({
  minimal = false,
  signedIn = false,
}: {
  minimal?: boolean;
  signedIn?: boolean;
}) {
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    const update = () => {
      header.current?.toggleAttribute('data-scrolled', window.scrollY > 4);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);

  return (
    <header ref={header} className={styles['header']} data-site="part">
      <div className={`s-wrap ${styles['bar']}`}>
        <Link href="/" className={styles['home']} aria-label={PRODUCT_BRAND}>
          <AgiMark />
        </Link>
        {minimal ? null : <SiteNav />}
        <div className={styles['end']}>
          {minimal ? null : <SiteFind />}
          <ThemeSwitch className={styles['icon'] ?? ''} />
          {minimal ? null : (
            <>
              <Link href={CONTACT_SALES_HREF} className={`${styles['link']} ${styles['quiet']}`}>
                Contact sales
              </Link>
              {signedIn ? (
                <Action href={CHAT_ROOT_HREF} kind="dark" size="small">
                  Open chat
                </Action>
              ) : (
                <>
                  <Link href={SIGN_IN_HREF} className={`${styles['link']} ${styles['quiet']}`}>
                    Sign in
                  </Link>
                  <Action href={WEB_ENTRY_HREF} kind="dark" size="small">
                    Try chat
                  </Action>
                </>
              )}
              <SiteMenu signedIn={signedIn} />
            </>
          )}
        </div>
      </div>
    </header>
  );
}
