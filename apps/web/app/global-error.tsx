'use client';

import { type CSSProperties, useEffect, useSyncExternalStore } from 'react';
import { getFriendlyError } from '@agiworkforce/utils';
import { AgiMark } from '@agiworkforce/ui/agi-mark';
import { useUiTranslation } from '@agiworkforce/ui/i18n';
import { languageFor } from '@agiworkforce/i18n/languages';
import i18n from '@/app/i18n/index';
import { logger } from '@shared/lib/logger';
import { useFriendlyErrorCopy } from '@/shared/hooks/use-friendly-error-copy';
import { useRecoveryAction } from '@/shared/hooks/use-recovery-action';
import { isEmbeddedPageView } from '@/lib/embedded-page';

const noAddressChanges = () => () => {};

function ordinaryVisit(): boolean {
  try {
    return !isEmbeddedPageView(
      window.location.pathname,
      new URLSearchParams(window.location.search),
    );
  } catch {
    return false;
  }
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    logger.error('Root layout error boundary caught', {
      digest: error.digest,
      message: error.message,
    });
  }, [error]);

  const { t } = useUiTranslation('errors');
  const friendly = useFriendlyErrorCopy(getFriendlyError(error));
  const { label, recover } = useRecoveryAction(error, reset);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const linksAllowed = useSyncExternalStore(noAddressChanges, ordinaryVisit, () => false);
  const saidBelow = linksAllowed && friendly.suggestsSupport;

  const errorTheme = {
    '--global-error-bg': 'black',
    '--global-error-fg': 'white',
    '--global-error-muted': 'lightgray',
    '--global-error-quiet': 'darkgray',
    '--global-error-line': 'color-mix(in srgb, black 93%, white)',
    '--global-error-border': 'color-mix(in srgb, black 77%, white)',
    '--global-error-panel': 'color-mix(in srgb, black 94%, white)',
    '--global-error-primary': 'royalblue',
    '--global-error-link': 'lightskyblue',
  } as CSSProperties;

  const button = {
    display: 'inline-flex',
    minHeight: '2.75rem',
    alignItems: 'center',
    justifyContent: 'center',
    boxSizing: 'border-box',
    padding: '0.625rem 1.125rem',
    border: '1px solid transparent',
    borderRadius: '10px',
    font: 'inherit',
    fontSize: '0.9375rem',
    fontWeight: 560,
    lineHeight: 1.2,
    color: 'var(--global-error-fg)',
    textDecoration: 'none',
    cursor: 'pointer',
  } satisfies CSSProperties;

  // The root layout and its stylesheets are what failed, so this page carries all it needs.
  return (
    <html lang={language} dir={languageFor(language)?.rtl ? 'rtl' : 'ltr'}>
      <body
        style={{
          ...errorTheme,
          margin: 0,
          boxSizing: 'border-box',
          backgroundColor: 'var(--global-error-bg)',
          backgroundImage:
            'linear-gradient(var(--global-error-line) 1px, transparent 1px), linear-gradient(90deg, var(--global-error-line) 1px, transparent 1px)',
          backgroundSize: '2.5rem 2.5rem',
          backgroundPosition: '50% -1px',
          color: 'var(--global-error-fg)',
          fontFamily: 'ui-sans-serif, system-ui, sans-serif',
          display: 'grid',
          minHeight: '100vh',
          alignItems: 'center',
          justifyItems: 'center',
          padding: '3rem 1.25rem',
        }}
      >
        <main id="main-content" style={{ width: '100%', maxWidth: '40rem' }}>
          <AgiMark size={40} />

          <h1
            style={{
              margin: '1.5rem 0 1rem',
              fontSize: 'clamp(2.25rem, 1.5rem + 3vw, 3.75rem)',
              fontWeight: 600,
              letterSpacing: '-0.045em',
              lineHeight: 1.05,
              textWrap: 'balance',
            }}
          >
            {friendly.title}
          </h1>

          {[friendly.message, saidBelow ? undefined : friendly.suggestion]
            .filter(Boolean)
            .map((line) => (
              <p
                key={line}
                style={{
                  margin: '0 0 0.5rem',
                  color: 'var(--global-error-muted)',
                  fontSize: '1.125rem',
                  lineHeight: 1.5,
                }}
              >
                {line}
              </p>
            ))}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1.75rem' }}>
            <button
              type="button"
              onClick={recover}
              style={{ ...button, backgroundColor: 'var(--global-error-primary)' }}
            >
              {label}
            </button>
            {linksAllowed && (
              <a
                href="/"
                style={{
                  ...button,
                  border: '1px solid var(--global-error-border)',
                  backgroundColor: 'var(--global-error-panel)',
                }}
              >
                {t('boundary.goHome', 'Go home')}
              </a>
            )}
          </div>

          {error.digest && (
            <p
              style={{
                margin: '1.75rem 0 0',
                color: 'var(--global-error-quiet)',
                fontFamily: 'ui-monospace, monospace',
                fontSize: '0.8125rem',
                overflowWrap: 'anywhere',
              }}
            >
              {t('boundary.errorId', 'Error ID: {{reference}}', { reference: error.digest })}
            </p>
          )}

          {linksAllowed && (
            <p
              style={{
                margin: '3rem 0 0',
                paddingTop: '1.25rem',
                borderTop: '1px solid var(--global-error-border)',
                color: 'var(--global-error-quiet)',
                fontSize: '0.875rem',
              }}
            >
              {t('boundary.keepsHappening', 'If this keeps happening,')}{' '}
              <a href="/contact" style={{ color: 'var(--global-error-link)' }}>
                {t('boundary.contactSupport', 'contact support')}
              </a>
              .
            </p>
          )}
        </main>
      </body>
    </html>
  );
}
