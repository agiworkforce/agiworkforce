'use client';

import type { ReactNode } from 'react';

import { Squares } from '@/features/site/components/Squares';
import { EntryBar } from '@/features/site/entry/EntryBar';
import '@/features/site/styles/tokens.css';
import '@/features/site/styles/base.css';
import { useEmbeddedPage } from '@shared/components/layout/EmbeddedPage';

import './auth.css';
import { AuthBrand } from './AuthBrand';
import { AUTH_COLUMN_CLASS, AUTH_PAGE_CLASS } from './authStyles';

export function AuthShell({ children, embedded }: { children: ReactNode; embedded: boolean }) {
  const inApp = useEmbeddedPage() || embedded;

  return (
    <div data-site="page" className="auth-paper">
      {inApp ? null : (
        <>
          <Squares className="s-ground" />
          <EntryBar home={<AuthBrand inBar />} />
        </>
      )}
      <div
        className={AUTH_PAGE_CLASS}
        data-auth-column=""
        data-auth-bar={inApp ? undefined : ''}
        data-testid="auth-layout"
        data-embedded={String(embedded)}
      >
        <main id="main-content" className={AUTH_COLUMN_CLASS}>
          {inApp ? <AuthBrand /> : null}
          {children}
        </main>
      </div>
    </div>
  );
}
