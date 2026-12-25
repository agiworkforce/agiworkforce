import type { ReactNode } from 'react';
import { ViewTransition } from '@/features/site/components/view-transition';
import { Header } from '@shared/components/layout/Header';
import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/motion.css';
import { ContactBand } from './ContactBand';
import { GreatName } from './GreatName';
import { SiteFooter } from './SiteFooter';
import { Squares } from './Squares';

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
      <Squares className="s-ground" />
      <Header minimal={minimal} />
      <ViewTransition enter="s-page" exit="s-page" default="none">
        <main id="main-content" tabIndex={-1}>
          {children}
        </main>
      </ViewTransition>
      {contact ? <ContactBand /> : null}
      {minimal ? null : <GreatName />}
      <SiteFooter condensed={minimal} />
    </div>
  );
}
