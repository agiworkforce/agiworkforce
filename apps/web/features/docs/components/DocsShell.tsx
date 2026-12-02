import type { ReactNode } from 'react';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import '../docs.css';
import {
  docsNavGroups,
  docsSearchLinks,
  type DocsNavGroup,
  type DocsNavLink,
} from '../lib/docs-nav';
import { DocsNavigation, type DocsSearchSource } from './DocsNavigation';
import { DocsShellFrame } from './DocsShellFrame';
import { DocsToc, type DocsTocItem } from './DocsToc';

export interface DocsShellNavigation {
  groups: readonly DocsNavGroup[];
  searchLinks: readonly DocsNavLink[];
  label: string;
  search: DocsSearchSource;
}

export function DocsShell({
  children,
  toc,
  navigation,
}: {
  children: ReactNode;
  toc?: readonly DocsTocItem[];
  navigation?: DocsShellNavigation;
}) {
  const nav = navigation ?? {
    groups: docsNavGroups(),
    searchLinks: docsSearchLinks(),
    label: 'Help',
    search: 'help' as const,
  };
  const hasToc = toc !== undefined && toc.length > 1;
  return (
    <div data-design="agi" className="dx">
      <Header />
      <DocsShellFrame
        navigation={
          <DocsNavigation
            groups={nav.groups}
            searchLinks={nav.searchLinks}
            label={nav.label}
            search={nav.search}
          />
        }
      >
        <main id="main-content" tabIndex={-1} className="dx-main" data-wide={!hasToc}>
          {hasToc ? <DocsToc items={toc} /> : null}
          <div className="dx-body">{children}</div>
        </main>
      </DocsShellFrame>
      <MarketingFooter />
    </div>
  );
}
