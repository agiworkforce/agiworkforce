import Link from 'next/link';
import { Fragment } from 'react';
import { PRODUCT_BRAND, PRODUCT_COPYRIGHT_NAME } from '@agiworkforce/types';
import { FOOTER_COLUMNS, FOOTER_LEGAL } from '@/features/marketing/components/system/nav';
import { copyrightYear } from '@/lib/copyright-year';
import { CANONICAL_POLICY_ROUTES } from '@/lib/legal-constants';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { CookiePreferencesTrigger } from '@shared/components/CookiePreferencesTrigger';
import { PageLink, UnlessEmbedded } from '@shared/components/layout/EmbeddedPage';
import { COOKIE_PREFERENCES_LABEL } from '@shared/lib/cookie-consent';
import styles from './site-footer.module.css';

const headingId = (title: string) => `site-footer-${title.toLowerCase()}`;

export function SiteFooter({ condensed = false }: { condensed?: boolean }) {
  return (
    <footer className={`s-coal ${styles['footer']}`} data-site="part">
      <div className="s-wrap">
        {condensed ? null : (
          <UnlessEmbedded>
            <div className={styles['top']}>
              <Link href="/" className={styles['mark']} aria-label={PRODUCT_BRAND}>
                <AgiMark />
              </Link>
              <nav aria-label="Footer" className={styles['columns']}>
                {FOOTER_COLUMNS.map((column) => (
                  <div key={column.title}>
                    <h2 className={styles['heading']} id={headingId(column.title)}>
                      {column.title}
                    </h2>
                    <ul role="list" aria-labelledby={headingId(column.title)}>
                      {column.links.map((link) => (
                        <li key={link.href}>
                          <Link href={link.href} className={styles['link']}>
                            {link.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </nav>
            </div>
          </UnlessEmbedded>
        )}
        <div className={styles['legal']}>
          <span>
            © {copyrightYear()} {PRODUCT_COPYRIGHT_NAME}. Proprietary.
          </span>
          <nav aria-label="Legal" className={styles['legalLinks']}>
            {FOOTER_LEGAL.map((link) => (
              <Fragment key={link.href}>
                <PageLink href={link.href} omitWhenEmbedded>
                  {link.label}
                </PageLink>
                {link.href === CANONICAL_POLICY_ROUTES.cookies ? (
                  <CookiePreferencesTrigger className={styles['legalButton']}>
                    {COOKIE_PREFERENCES_LABEL}
                  </CookiePreferencesTrigger>
                ) : null}
              </Fragment>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}
