'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { AVAILABLE_NOW_LABEL, type SurfaceId } from '@/lib/surface-status';
import { More } from '@/features/site/features/kit';
import { Window } from '@/features/site/components/Window';
import styles from './app-board.module.css';

export interface BoardRow {
  surface: SurfaceId;
  /** Where a link to this app's part of the page lands. */
  anchor?: string;
  icon: LucideIcon;
  name: string;
  platforms: string;
  status: string;
  description?: string;
  about: { href: string; label: string };
  action?: ReactNode;
  /** Something that went wrong for this app, said whether or not its row is open. */
  notice?: string;
  extra?: ReactNode;
}

/**
 * Every app on one board, each with where it stands and what to do about it. The app that is open
 * in the list is the one whose window stands beside it.
 */
export function AppBoard({
  id,
  title,
  lead,
  rows,
  windows,
  leading,
}: {
  id: string;
  title: string;
  lead: string;
  rows: readonly BoardRow[];
  windows: Record<SurfaceId, ReactNode>;
  /** The app the page is about on this device, shown until a visitor opens another. */
  leading: SurfaceId;
}) {
  const [chosen, setChosen] = useState<SurfaceId | null>(null);
  const open = chosen ?? leading;

  useEffect(() => {
    const follow = () => {
      const row = document.getElementById(window.location.hash.slice(1));
      const surface = row?.dataset['surface'];
      if (surface) setChosen(surface as SurfaceId);
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  return (
    <section className={`s-wrap ${styles['board']}`} id="apps" aria-labelledby={id}>
      <div className={styles['head']}>
        <h2 className="s-h3" id={id}>
          {title}. <span className="s-tone">{lead}</span>
        </h2>
      </div>
      <div className={styles['sides']}>
        <ul className={styles['rows']} aria-label={title}>
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <li
                key={row.surface}
                id={row.anchor}
                data-surface={row.surface}
                className={styles['row']}
              >
                <details
                  name="download-apps"
                  open={open === row.surface}
                  onToggle={(event) => {
                    if (event.currentTarget.open && open !== row.surface) setChosen(row.surface);
                  }}
                >
                  <summary>
                    <Icon aria-hidden="true" strokeWidth={1.6} />
                    <span className={styles['name']}>
                      {row.name}
                      <ChevronDown aria-hidden="true" />
                    </span>
                    <span
                      className={styles['status']}
                      data-status=""
                      data-available={row.status === AVAILABLE_NOW_LABEL || undefined}
                    >
                      {row.status}
                    </span>
                  </summary>
                  <div className={styles['more']}>
                    <p>
                      {row.description ? `${row.description}. ` : ''}
                      <span className="s-soft">{row.platforms}.</span>
                    </p>
                    {row.extra}
                    <More href={row.about.href}>{row.about.label}</More>
                  </div>
                </details>
                {row.notice ? (
                  <p role="alert" className={styles['notice']}>
                    {row.notice}
                  </p>
                ) : null}
                {row.action ? <div className={styles['action']}>{row.action}</div> : null}
              </li>
            );
          })}
        </ul>
        <div className={styles['stage']}>
          <div key={open} className={styles['window']}>
            <Window kind={open === 'mobile' ? 'phone' : 'window'} shared>
              {windows[open]}
            </Window>
          </div>
        </div>
      </div>
    </section>
  );
}
