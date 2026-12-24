import { ViewTransition, type ReactNode } from 'react';
import { Header } from '@shared/components/layout/Header';
import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/motion.css';
import { SiteFooter } from './SiteFooter';

/** The frame every public page stands in. What happens between header and footer is the page's own. */
export function SitePage({
  children,
  minimal = false,
}: {
  children: ReactNode;
  minimal?: boolean;
}) {
  return (
    <div data-site="page">
      <Header minimal={minimal} />
      <ViewTransition enter="s-page" exit="s-page" default="none">
        <main id="main-content">{children}</main>
      </ViewTransition>
      <SiteFooter condensed={minimal} />
    </div>
  );
}
