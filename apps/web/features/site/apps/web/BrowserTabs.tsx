'use client';

import { useTablistKeyboard } from '@agiworkforce/ui';
import Link from 'next/link';
import { useId, useState, type ReactNode } from 'react';
import {
  Bot,
  Brain,
  Folder,
  MessageSquare,
  PanelRightOpen,
  Plus,
  Telescope,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Lock,
} from 'lucide-react';
import styles from './browser-tabs.module.css';

const ICONS = {
  chat: MessageSquare,
  artifacts: PanelRightOpen,
  projects: Folder,
  research: Telescope,
  agents: Bot,
  memory: Brain,
} as const;

export interface BrowserTab {
  id: keyof typeof ICONS;
  label: string;
  address: string;
  window: ReactNode;
}

/**
 * The web app in the browser it runs in. The tabs work, each opening a part of the app, and the
 * plus opens a chat the way a new tab would.
 */
export function BrowserTabs({
  label,
  tabs,
  newTab,
}: {
  label: string;
  tabs: readonly BrowserTab[];
  newTab: { href: string; label: string };
}) {
  const id = useId();
  const [active, setActive] = useState(0);
  const tabId = (index: number) => `${id}-tab-${index}`;
  const { onKeyDown, tabIndexFor } = useTablistKeyboard({
    count: tabs.length,
    active,
    onSelect: setActive,
    tabId,
  });

  return (
    <div className={styles['browser']}>
      <div className={styles['strip']}>
        <span className={styles['lights']} aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <div className={styles['tabs']} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
          {tabs.map((tab, index) => {
            const Icon = ICONS[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={tabId(index)}
                className={styles['tab']}
                aria-selected={index === active}
                aria-controls={`${id}-pane-${index}`}
                tabIndex={tabIndexFor(index)}
                onClick={() => setActive(index)}
              >
                <Icon aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <Link href={newTab.href} className={styles['new']} aria-label={newTab.label}>
          <Plus aria-hidden="true" />
        </Link>
      </div>
      <div className={styles['bar']} aria-hidden="true">
        <ArrowLeft data-on={active > 0 || undefined} />
        <ArrowRight />
        <RotateCw data-on="" />
        <span className={styles['address']}>
          <Lock />
          {tabs[active]?.address}
        </span>
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          id={`${id}-pane-${index}`}
          role="tabpanel"
          aria-labelledby={tabId(index)}
          className={styles['pane']}
          hidden={index !== active}
        >
          {tab.window}
        </div>
      ))}
    </div>
  );
}
