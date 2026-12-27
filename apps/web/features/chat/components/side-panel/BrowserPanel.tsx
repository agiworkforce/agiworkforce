'use client';

import { useEffect, useId, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, MoreHorizontal, RefreshCw } from '@agiworkforce/icons';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  useUiTranslation,
} from '@agiworkforce/ui';
import { useBrowserPane } from '@/features/desktop-host';
import { useSettingsModal } from '@/features/settings/components/SettingsModalProvider';
import { HeaderIconButton } from './HeaderIconButton';
import { PanelToolbar } from './PanelRow';
import { useSidePanelStore } from './side-panel-store';

export function BrowserPanel() {
  const { t } = useUiTranslation('chat');
  const { openSettings } = useSettingsModal();
  const fieldId = useId();
  const { address, key } = useSidePanelStore((state) => state.pageRequest);
  const askForPage = useSidePanelStore((state) => state.askForPage);
  const pane = useBrowserPane({
    address,
    addressKey: key,
    visible: true,
    words: {
      failed: t('sidePanel.browserFailed', 'The page could not be opened.'),
      invalid: t('sidePanel.browserInvalid', 'Enter a web address such as example.com.'),
    },
  });
  const { state, step } = pane;
  // The app keeps the page while its tab is away, so coming back must not ask for it again.
  useEffect(() => {
    if (address !== null) askForPage(null);
  }, [address, askForPage]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    pane.submit();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelToolbar className="[&_button:disabled]:opacity-40">
        <HeaderIconButton
          icon={ChevronLeft}
          label={t('sidePanel.browserBack', 'Back')}
          disabled={!state.canGoBack}
          onClick={() => step('back')}
        />
        <HeaderIconButton
          icon={ChevronRight}
          label={t('sidePanel.browserForward', 'Forward')}
          disabled={!state.canGoForward}
          onClick={() => step('forward')}
        />
        <HeaderIconButton
          icon={RefreshCw}
          label={t('sidePanel.browserReload', 'Reload')}
          disabled={state.url === null}
          onClick={() => step('reload')}
        />
        <form className="min-w-0 flex-1" onSubmit={submit}>
          <label htmlFor={fieldId} className="sr-only">
            {t('sidePanel.browserAddress', 'Web address')}
          </label>
          <input
            id={fieldId}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={pane.shownAddress}
            placeholder={t('sidePanel.browserPlaceholder', 'Enter an address')}
            onChange={(event) => pane.type(event.target.value)}
            className="h-7 w-full rounded-md bg-[var(--chat-surface-hover)] px-2.5 text-[13px] text-[var(--chat-text-primary)] outline-none placeholder:text-[var(--chat-text-muted)] focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
          />
        </form>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <HeaderIconButton
              icon={MoreHorizontal}
              label={t('sidePanel.browserMore', 'More for this page')}
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              disabled={state.url === null}
              onSelect={() => {
                if (state.url) window.open(state.url, '_blank', 'noopener,noreferrer');
              }}
            >
              {t('sidePanel.browserOutside', 'Open in your own browser')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openSettings('browser-pane')}>
              {t('sidePanel.browserSettings', 'Allowed sites')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </PanelToolbar>
      {pane.error !== null ? (
        <p className="shrink-0 px-4 py-2 text-[13px] text-[var(--chat-text-primary)]" role="alert">
          {pane.error}
        </p>
      ) : null}
      <div ref={pane.viewportRef} className="relative min-h-0 flex-1">
        {pane.empty ? (
          <p className="mx-auto max-w-[320px] px-4 pt-24 text-center text-[14px] text-[var(--chat-text-muted)]">
            {t(
              'sidePanel.browserEmpty',
              'Enter an address above. AGI asks you before it opens a site you have not allowed.',
            )}
          </p>
        ) : null}
        {state.refusedHost !== null ? (
          <div
            role="status"
            className="mx-auto flex max-w-[320px] flex-col items-center gap-3 px-4 pt-24 text-center text-[14px] text-[var(--chat-text-primary)]"
          >
            <p>
              {t('sidePanel.browserRefused', '{{host}} is not allowed in the browser.', {
                host: state.refusedHost,
              })}
            </p>
            {pane.lastAsked ? (
              <Button variant="secondary" size="sm" onClick={pane.tryAgain}>
                {t('sidePanel.tryAgain', 'Try again')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
