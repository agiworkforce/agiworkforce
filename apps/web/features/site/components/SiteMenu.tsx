'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type CSSProperties } from 'react';
import { Plus } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@agiworkforce/ui/sheet';
import {
  CHAT_ROOT_HREF,
  CONTACT_SALES_HREF,
  currentNavGroup,
  NAV_GROUPS,
  SIGN_IN_HREF,
  WEB_ENTRY_HREF,
} from '@/features/marketing/components/system/nav';
import { Action } from './Action';
import { ThemeSwitch } from './ThemeSwitch';
import header from './site-header.module.css';
import styles from './site-menu.module.css';

/** The phone menu: large names first, each opening in place, with the way in fixed at the foot. */
export function SiteMenu({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname() ?? '';
  const here = currentNavGroup(pathname);
  const [openGroup, setOpenGroup] = useState<string | null>(here);

  const page = (href: string) => (pathname === href ? 'page' : undefined);

  return (
    <Sheet>
      <SheetTrigger asChild>
        <button type="button" className={`${header['icon']} ${header['menu']}`} aria-label="Menu">
          <span className={styles['lines']} aria-hidden="true" />
        </button>
      </SheetTrigger>
      <SheetContent
        side="right"
        data-site="part"
        className={styles['sheet']}
        aria-describedby={undefined}
      >
        <SheetTitle className={styles['title']}>Menu</SheetTitle>
        <nav className={styles['scroll']} aria-label="Site">
          <ul className={styles['list']} role="list">
            {NAV_GROUPS.map((group, order) => {
              const open = openGroup === group.label;
              const links = group.footer ? [...group.items, group.footer] : group.items;
              return (
                <li key={group.label} style={{ '--s-i': order } as CSSProperties}>
                  <button
                    type="button"
                    className={styles['name']}
                    aria-expanded={open}
                    aria-controls={`site-menu-${order}`}
                    onClick={() => setOpenGroup(open ? null : group.label)}
                  >
                    {group.label}
                    <Plus className={styles['plus']} aria-hidden="true" strokeWidth={1.5} />
                  </button>
                  <div className={styles['fold']} data-open={open || undefined}>
                    <ul id={`site-menu-${order}`} role="list" hidden={!open}>
                      {links.map((item) => (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            className={styles['sub']}
                            aria-current={page(item.href)}
                          >
                            {item.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              );
            })}
            <li style={{ '--s-i': NAV_GROUPS.length } as CSSProperties}>
              <Link href="/pricing" className={styles['name']} aria-current={page('/pricing')}>
                Pricing
              </Link>
            </li>
            <li style={{ '--s-i': NAV_GROUPS.length + 1 } as CSSProperties}>
              <Link href={CONTACT_SALES_HREF} className={styles['name']}>
                Contact sales
              </Link>
            </li>
          </ul>
        </nav>
        <div className={styles['foot']}>
          {signedIn ? (
            <Action href={CHAT_ROOT_HREF}>Open chat</Action>
          ) : (
            <>
              <Action href={WEB_ENTRY_HREF}>Try chat</Action>
              <Action href={SIGN_IN_HREF} kind="line">
                Sign in
              </Action>
            </>
          )}
          <ThemeSwitch className={styles['theme'] ?? ''} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
