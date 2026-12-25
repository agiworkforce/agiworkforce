import type { ReactNode } from 'react';
import { Header } from '@shared/components/layout/Header';
import { ContactBand } from '@/features/site/components/ContactBand';
import { GreatName } from '@/features/site/components/GreatName';
import { SiteFooter } from '@/features/site/components/SiteFooter';
import { Squares } from '@/features/site/components/Squares';
import '@/features/site/styles/tokens.css';
import '@/features/site/styles/base.css';
import '@/features/site/styles/motion.css';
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

/**
 * The manual's frame: the public site's own parts, with the list of pages outside the main region
 * so that skipping to the content skips the list too.
 */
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
    <div data-site="page" className="dx">
      <Squares className="s-ground" />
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
      <ContactBand />
      <GreatName />
      <SiteFooter />
    </div>
  );
}
