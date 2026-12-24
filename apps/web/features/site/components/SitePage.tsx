import { ViewTransition, type ReactNode } from 'react';
import { Header } from '@shared/components/layout/Header';
import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/motion.css';
import { ContactBand } from './ContactBand';
import { SiteFooter } from './SiteFooter';

/** The frame every public page stands in. What happens between header and footer is the page's own. */
export function SitePage({
  children,
  minimal = false,
  contact = !minimal,
}: {
  children: ReactNode;
  minimal?: boolean;
  /** Off on pages that already are a way to get in touch. */
  contact?: boolean;
}) {
  return (
    <div data-site="page">
      <Header minimal={minimal} />
      <ViewTransition enter="s-page" exit="s-page" default="none">
        <main id="main-content">{children}</main>
      </ViewTransition>
      {contact ? <ContactBand /> : null}
      <SiteFooter condensed={minimal} />
    </div>
  );
}
