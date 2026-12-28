'use client';

import { useEffect } from 'react';
import {
  HOST_PAGE_LEAVING_EVENT,
  type HostBridge,
  type HostCommand,
  type HostPageLeaving,
} from '@agiworkforce/local-runtime-contract';
import { endRename } from '@agiworkforce/ui';
import { chatNamesAnswered } from '@/lib/hooks/useConversations';
import { useUIStore } from '@shared/stores/layout-store';
import { accountIsCovered } from '@shared/lib/account-cover';
import { useChatStore } from '@shared/stores/web-chat-store';
import { emitAppCommand } from '@shared/lib/app-commands';
import { openGrantedFolder } from '../lib/open-granted-folder';
import { toggleChatTabsVisible } from '../lib/chat-tab-strip';
import { toggleDesktopPerformanceTrace } from '../lib/performance-trace';

/** A message waiting for a reply to end is sent when that reply is stopped, which would start the work again. */
function holdQueuedFollowUps(): void {
  const { queuedFollowUpsByConversation, setQueuedFollowUps } = useChatStore.getState();
  for (const [conversationId, queued] of Object.entries(queuedFollowUpsByConversation)) {
    if (queued.every((message) => message.held)) continue;
    setQueuedFollowUps(conversationId, (current) =>
      current.map((message) => ({ ...message, held: true })),
    );
  }
}

/** Taking the keyboard from the title of the open chat ends a name written there. */
function saveNameBeforeLeaving(event: Event): void {
  endRename();
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  (event as CustomEvent<HostPageLeaving>).detail.waitUntil(chatNamesAnswered());
}

/**
 * Carries out the menu items the shell cannot do itself.
 *
 * The sidebar and the overlays belong to the page, so the native menu sends a
 * command and this is what honours it, through what the page already owns: the
 * layout store and the app commands its surfaces listen for, rather than a
 * second way to do the same thing. A shell newer than this page can send a
 * command it does not know; that one is ignored, not mistaken for another. The
 * menu knows nothing of the inactivity cover either, so while that is up every
 * command is ignored.
 */
export function useHostCommands(host: HostBridge | null): void {
  useEffect(() => {
    if (!host) return undefined;
    window.addEventListener(HOST_PAGE_LEAVING_EVENT, saveNameBeforeLeaving);
    return () => window.removeEventListener(HOST_PAGE_LEAVING_EVENT, saveNameBeforeLeaving);
  }, [host]);

  useEffect(() => {
    if (!host) return undefined;

    return host.onHostCommand((command: HostCommand) => {
      if (accountIsCovered()) return;
      endRename();
      if (command === 'toggle-sidebar') {
        if (emitAppCommand('toggle-sidebar')) return;
        const { sidebarCollapsed, setSidebarCollapsed } = useUIStore.getState();
        setSidebarCollapsed(!sidebarCollapsed);
        return;
      }
      if (
        command === 'find' ||
        command === 'find-next' ||
        command === 'find-previous' ||
        command === 'find-in-files'
      ) {
        emitAppCommand(command);
        return;
      }
      if (command === 'open-search') {
        emitAppCommand('open-search');
        return;
      }
      if (command === 'open-folder') {
        void openGrantedFolder();
        return;
      }
      if (command === 'new-project') {
        emitAppCommand('new-project');
        return;
      }
      if (command === 'previous-chat' || command === 'next-chat') {
        emitAppCommand(command);
        return;
      }
      if (command === 'previous-tab' || command === 'next-tab' || command === 'new-tab') {
        emitAppCommand(command);
        return;
      }
      if (command === 'new-temporary-chat') {
        emitAppCommand(command);
        return;
      }
      if (command === 'send-feedback') {
        emitAppCommand('open-feedback');
        return;
      }
      if (command === 'toggle-terminal') {
        emitAppCommand('toggle-terminal');
        return;
      }
      if (command === 'toggle-side-chat') {
        emitAppCommand('toggle-side-chat');
        return;
      }
      if (command === 'start-performance-trace') {
        toggleDesktopPerformanceTrace();
        return;
      }
      if (command === 'toggle-chat-tabs') {
        toggleChatTabsVisible();
        return;
      }
      if (command === 'reopen-closed-tab') {
        emitAppCommand('reopen-closed-tab');
        return;
      }
      if (command === 'focus-first-tab') {
        emitAppCommand('focus-first-tab');
        return;
      }
      if (command === 'close-active-tab') {
        emitAppCommand('close-active-tab');
        return;
      }
      if (command === 'close-other-tabs') {
        emitAppCommand('close-other-tabs');
        return;
      }
      if (command === 'close-tabs-to-the-right') {
        emitAppCommand('close-tabs-to-the-right');
        return;
      }
      if (command === 'focus-second-tab') {
        emitAppCommand('focus-second-tab');
        return;
      }
      if (command === 'focus-third-tab') {
        emitAppCommand('focus-third-tab');
        return;
      }
      if (command === 'focus-fourth-tab') {
        emitAppCommand('focus-fourth-tab');
        return;
      }
      if (command === 'focus-fifth-tab') {
        emitAppCommand('focus-fifth-tab');
        return;
      }
      if (command === 'focus-sixth-tab') {
        emitAppCommand('focus-sixth-tab');
        return;
      }
      if (command === 'focus-seventh-tab') {
        emitAppCommand('focus-seventh-tab');
        return;
      }
      if (command === 'focus-eighth-tab') {
        emitAppCommand('focus-eighth-tab');
        return;
      }
      if (command === 'toggle-changes') {
        emitAppCommand('toggle-changes');
        return;
      }
      if (command === 'toggle-files') {
        emitAppCommand('toggle-files');
        return;
      }
      if (command === 'focus-follow-up') {
        emitAppCommand('focus-follow-up');
        return;
      }
      if (command === 'stop-running-turns') {
        holdQueuedFollowUps();
        emitAppCommand('stop-running-turns');
        return;
      }
      if (command === 'show-keyboard-shortcuts') emitAppCommand('open-shortcuts');
    });
  }, [host]);
}
