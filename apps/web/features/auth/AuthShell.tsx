'use client';

import { useEffect, useState, type ReactNode } from 'react';

import {
  AuthCharacterScene,
  AuthSceneBridgeProvider,
  createSceneStore,
} from '@agiworkforce/ui/auth-scene';
import '@agiworkforce/ui/auth-scene.css';
import { Squares } from '@/features/site/components/Squares';
import { EntryBar } from '@/features/site/entry/EntryBar';
import '@/features/site/styles/tokens.css';
import '@/features/site/styles/base.css';
import { useEmbeddedPage } from '@shared/components/layout/EmbeddedPage';

import './auth.css';
import { AuthBrand } from './AuthBrand';
import { AUTH_COLUMN_CLASS, AUTH_PAGE_CLASS } from './authStyles';

export function AuthShell({
  children,
  embedded,
  scene,
}: {
  children: ReactNode;
  embedded: boolean;
  scene: boolean;
}) {
  const [store] = useState(createSceneStore);
  useEffect(() => () => store.dispose(), [store]);
  const inApp = useEmbeddedPage() || embedded;
  const split = scene && !embedded;

  return (
    <AuthSceneBridgeProvider value={store}>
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
          data-auth-shell={split ? 'split' : 'plain'}
          data-auth-bar={inApp ? undefined : ''}
          data-testid="auth-layout"
          data-embedded={String(embedded)}
        >
          {split ? <AuthCharacterScene store={store} /> : null}
          <main id="main-content" className={AUTH_COLUMN_CLASS}>
            {inApp ? <AuthBrand /> : null}
            {children}
          </main>
        </div>
      </div>
    </AuthSceneBridgeProvider>
  );
}
