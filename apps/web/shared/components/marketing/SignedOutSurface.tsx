'use client';

import type { ReactNode } from 'react';
import { PageLink } from '@shared/components/layout/EmbeddedPage';
import { SitePage } from '@/features/site/components/SitePage';
import styles from '@/features/site/library/signed-out.module.css';
import {
  CREATE_ACCOUNT_LABEL,
  webEntryHref,
  webSignInHref,
} from '@/features/marketing/components/system/nav';

export interface SignedOutSurfaceProps {
  eyebrow?: string;
  heading: string;
  /** One paragraph saying what the surface is and why it needs an account. */
  children: ReactNode;
  redirectTo: string;
  signInLabel: string;
  secondary?: { href: string; label: string };
  after?: ReactNode;
}

/**
 * A public, indexed route that happens to need an account. It says what the
 * surface is, why it needs sign-in, and offers the sign-in rather than
 * performing it, so visitors and crawlers never get a blank redirect.
 */
export function SignedOutSurface({
  eyebrow,
  heading,
  children,
  redirectTo,
  signInLabel,
  secondary,
  after,
}: SignedOutSurfaceProps) {
  return (
    <SitePage>
      <section className={`s-wrap ${styles['head']}`} aria-labelledby="agi-signed-out-title">
        {eyebrow ? <p className={styles['shelf']}>{eyebrow}</p> : null}
        <h1 className="s-hero" id="agi-signed-out-title">
          {heading}
        </h1>
        <p className="s-lead">{children}</p>
        <div className="s-actions">
          <PageLink href={webSignInHref(redirectTo)} className="s-btn">
            {signInLabel}
          </PageLink>
          <PageLink href={webEntryHref(redirectTo)} className="s-btn" data-kind="line">
            {CREATE_ACCOUNT_LABEL}
          </PageLink>
          {secondary ? (
            <PageLink href={secondary.href} className="s-btn" data-kind="text">
              {secondary.label}
            </PageLink>
          ) : null}
        </div>
      </section>
      {after}
    </SitePage>
  );
}
