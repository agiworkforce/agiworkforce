'use client';

import { useId, type FormEvent, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Globe, RefreshCw, X } from '@agiworkforce/icons';
import { useBrowserPane, type BrowserPaneRequest } from '@/features/desktop-host';
import { LOCAL_CODE_COPY } from '../local-code';
import styles from '../CloudCodePage.module.css';

const GLYPH_SIZE = 15;

export interface LocalBrowserPanelProps extends BrowserPaneRequest {
  visible?: boolean;
  onClose: () => void;
  toolSwitcher?: ReactNode;
}

export function LocalBrowserPanel({
  address,
  addressKey,
  visible = true,
  onClose,
  toolSwitcher,
}: LocalBrowserPanelProps) {
  const inputId = useId();
  const pane = useBrowserPane({
    address,
    addressKey,
    visible,
    words: { failed: LOCAL_CODE_COPY.browserFailed, invalid: LOCAL_CODE_COPY.browserInvalid },
  });
  const { error, lastAsked, shownAddress, state, step, viewportRef } = pane;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    pane.submit();
  };

  return (
    <aside
      className={styles['changes']}
      aria-label={LOCAL_CODE_COPY.browser}
      style={visible ? undefined : { display: 'none' }}
    >
      {toolSwitcher}
      <div className={styles['changesHeader']}>
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <button
            type="button"
            className={styles['headerButton']}
            aria-label={LOCAL_CODE_COPY.browserBack}
            title={LOCAL_CODE_COPY.browserBack}
            disabled={!state.canGoBack}
            onClick={() => step('back')}
          >
            <ChevronLeft size={GLYPH_SIZE} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles['headerButton']}
            aria-label={LOCAL_CODE_COPY.browserForward}
            title={LOCAL_CODE_COPY.browserForward}
            disabled={!state.canGoForward}
            onClick={() => step('forward')}
          >
            <ChevronRight size={GLYPH_SIZE} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles['headerButton']}
            aria-label={LOCAL_CODE_COPY.browserReload}
            title={LOCAL_CODE_COPY.browserReload}
            disabled={state.url === null}
            onClick={() => step('reload')}
          >
            <RefreshCw size={GLYPH_SIZE} aria-hidden="true" />
          </button>
          <form className="min-w-0 flex-1" onSubmit={submit}>
            <label htmlFor={inputId} className="sr-only">
              {LOCAL_CODE_COPY.browserAddress}
            </label>
            <input
              id={inputId}
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              className={styles['textInput']}
              placeholder={LOCAL_CODE_COPY.browserAddressPlaceholder}
              value={shownAddress}
              onChange={(event) => pane.type(event.target.value)}
            />
          </form>
        </div>
        <div className={styles['changesActions']}>
          <button
            type="button"
            className={styles['headerButton']}
            aria-label={LOCAL_CODE_COPY.closeBrowser}
            title={LOCAL_CODE_COPY.closeBrowser}
            onClick={onClose}
          >
            <X size={GLYPH_SIZE} aria-hidden="true" />
          </button>
        </div>
      </div>
      {error !== null && (
        <p className={styles['formHelp']} role="alert">
          {error}
        </p>
      )}
      <div ref={viewportRef} className="relative min-h-0 flex-1">
        {pane.empty && (
          <div className={styles['changesEmpty']}>
            <Globe size={24} aria-hidden="true" />
            <p className="font-medium">{LOCAL_CODE_COPY.browserEmptyTitle}</p>
            <p>{LOCAL_CODE_COPY.browserEmptyHint}</p>
          </div>
        )}
        {state.refusedHost !== null && (
          <div className={styles['changesEmpty']} role="status">
            <p>{LOCAL_CODE_COPY.browserRefused(state.refusedHost)}</p>
            {lastAsked && (
              <button type="button" className={styles['secondaryButton']} onClick={pane.tryAgain}>
                {LOCAL_CODE_COPY.browserTryAgain}
              </button>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
