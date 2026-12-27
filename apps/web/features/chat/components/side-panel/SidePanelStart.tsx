'use client';

import { useState } from 'react';
import { BookOpen, Bot, File, Globe, MessageSquareText } from '@agiworkforce/icons';
import { browserPaneAddress } from '@agiworkforce/local-runtime-contract';
import { useUiTranslation } from '@agiworkforce/ui';
import type { Message } from '@shared/stores/web-chat-store';
import { findShortcutDoc } from '../../hooks/use-keyboard-shortcuts';
import { useResearchPanelStore } from '../../stores/research-panel-store';
import { OutputsList, useTaskDockSummary } from '../work-session/OutputsList';
import { PanelHeading, PanelRow } from './PanelRow';
import { PanelSearch } from './PanelSearch';
import { BROWSER_SHORTCUT, SIDE_CHAT_SHORTCUT, shortcutText } from './side-panel-shortcuts';
import { useSidePanelStore } from './side-panel-store';
import type { SidePanelControls } from './use-side-panel';

const NEWEST_FILES = 5;

export function SidePanelStart({
  panel,
  messages,
  browser,
  agentName = null,
}: {
  panel: SidePanelControls;
  messages: Message[];
  /** The desktop app's browser is here; a web page has none to offer. */
  browser: boolean;
  agentName?: string | null;
}) {
  const { t } = useUiTranslation('chat');
  const { outputs } = useTaskDockSummary(messages);
  const askForPage = useSidePanelStore((state) => state.askForPage);
  const setResearchView = useResearchPanelStore((state) => state.setView);
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  const found = words
    ? outputs.filter((output) => output.name.toLowerCase().includes(words))
    : outputs.slice(-NEWEST_FILES).reverse();
  const address = browser && words && !/\s/.test(words) ? browserPaneAddress(query) : null;
  const openAddress = () => {
    if (!address) return;
    askForPage(address);
    panel.openPage('browser');
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 [scrollbar-width:thin]">
      <div className="mx-auto w-full max-w-[320px] pt-24 max-sm:pt-8">
        <PanelSearch
          label={
            browser
              ? t('sidePanel.searchOrAddress', 'Search files or enter an address')
              : t('sidePanel.searchFiles', 'Search files')
          }
          value={query}
          onChange={setQuery}
          onSubmit={openAddress}
        />
        <div className="pt-3">
          {words ? (
            address ? (
              <PanelRow
                icon={Globe}
                label={t('sidePanel.openAddress', 'Open {{address}}', { address: query.trim() })}
                onClick={openAddress}
              />
            ) : null
          ) : (
            <>
              {agentName ? (
                <PanelRow icon={Bot} label={agentName} onClick={() => panel.openPage('agent')} />
              ) : null}
              {browser ? (
                <PanelRow
                  icon={Globe}
                  label={t('sidePanel.browser', 'Browser')}
                  hint={shortcutText(BROWSER_SHORTCUT)}
                  onClick={() => panel.openPage('browser')}
                />
              ) : null}
              <PanelRow
                icon={File}
                label={t('sidePanel.files', 'Files')}
                hint={shortcutText(findShortcutDoc('toggle-artifacts'))}
                onClick={() => panel.openPage('files')}
              />
              <PanelRow
                icon={MessageSquareText}
                label={t('sidePanel.sideChat', 'Side chat')}
                hint={shortcutText(SIDE_CHAT_SHORTCUT)}
                onClick={() => panel.openPage('side-chat')}
              />
              <PanelRow
                icon={BookOpen}
                label={t('sidePanel.researchReports', 'Research reports')}
                onClick={() => {
                  setResearchView('library');
                  panel.openPage('research');
                }}
              />
            </>
          )}
        </div>
        {found.length > 0 ? (
          <>
            <PanelHeading>{t('overview.files', 'Files made')}</PanelHeading>
            <OutputsList outputs={found} />
          </>
        ) : words && !address ? (
          <p className="px-2 pt-2 text-[13px] text-[var(--chat-text-muted)]">
            {t('sidePanel.noFileFound', 'No file of this chat has that name.')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
