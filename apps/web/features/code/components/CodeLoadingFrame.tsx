'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { useAgiCodePresence, useDesktopHost } from '@/features/desktop-host';
import { FoldedListRow } from '@agiworkforce/ui';
import { useShellLayout } from '@shared/components/layout/app-shell-layout';
import { SERVED_OPEN_LIST_CLASS, ServedListRow } from '@shared/components/layout/ServedListRow';
import { cn } from '@shared/lib/utils';
import { useUIStore } from '@shared/stores/layout-store';
import { CODE_ROUTES, DEFAULT_CODE_FILTERS } from '../code-surface';
import styles from '../CloudCodePage.module.css';
import { CodePageFrame } from './CodePanes';
import { CodeRail } from './CodeRail';

/** The frame of the Code page before its chats have arrived: same first row, same list, same width. */
export function CodeLoadingFrame({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { served, sidebarMode } = useShellLayout();
  const listOverPage = sidebarMode === 'drawer';
  const collapsed = useUIStore((state) => state.sidebarCollapsed);
  const setCollapsed = useUIStore((state) => state.setSidebarCollapsed);
  const width = useUIStore((state) => state.sidebarWidth);
  const presence = useAgiCodePresence();
  const inApp = useDesktopHost() !== null;
  const startChat = () => router.push(CODE_ROUTES.root);

  if (presence === 'on' || (inApp && presence === 'reading')) return children;

  return (
    <CodePageFrame pane={undefined} onNewChat={startChat}>
      <div className={styles['surface']}>
        {served && <ServedListRow />}
        {listOverPage || collapsed ? (
          <div inert={listOverPage}>
            <FoldedListRow onOpen={() => setCollapsed(false)} onNewChat={startChat} />
          </div>
        ) : (
          <div
            className={cn(styles['rail'], styles['railDocked'], served && SERVED_OPEN_LIST_CLASS)}
            style={{ width }}
            data-sidebar-region="header"
          >
            <CodeRail
              sessions={[]}
              hiddenSessionsExist={false}
              selectedId={null}
              loading
              filters={DEFAULT_CODE_FILTERS}
              onFiltersChange={() => undefined}
              onNewSession={startChat}
              onSelectSession={(id) => router.push(`${CODE_ROUTES.root}/${id}`)}
              onCollapse={() => setCollapsed(true)}
            />
          </div>
        )}
        <div className={`${styles['main']} justify-center`}>{children}</div>
      </div>
    </CodePageFrame>
  );
}
