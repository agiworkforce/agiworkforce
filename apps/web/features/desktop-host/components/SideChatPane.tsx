'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { serverProvisionalTitle } from '@agiworkforce/cloud-contracts';
import { getHostBridge } from '@agiworkforce/local-runtime-contract';
import { MarkdownContent } from '@agiworkforce/unified-chat';
import { isImeComposingKey } from '@agiworkforce/unified-chat/ime-composition';
import { Spinner } from '@agiworkforce/ui';
import { MessageSquareText } from '@agiworkforce/icons';
import { conversationHref } from '@shared/components/layout/sidebar-session-actions';
import { onAppCommand } from '@shared/lib/app-commands';
import { selectConversationMessages, useChatStore } from '@shared/stores/web-chat-store';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { toUserMessage } from '@/lib/user-error-message';
import { isUuid } from '@/lib/uuid';
import type { DesktopChatRuntime } from '../hooks/use-dispatch-task-runner';
import { chatIdFromPath } from '../lib/adjacent-chat';
import { desktopChatModelId } from '../lib/desktop-chat-model';
import { useSideChatSlot } from '../lib/side-chat-slot';
import {
  createDesktopConversation,
  inFlight,
  turnFailure,
  waitsOnAnswer,
} from '../lib/desktop-chat-turn';

const PANE_BUTTON =
  'rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-accent disabled:cursor-not-allowed disabled:opacity-60';

const NEW_SIDE_CHAT = 'New side chat';
const ROW_BUTTON =
  'flex h-8 min-h-0 shrink-0 flex-row items-center gap-1 rounded-md px-[var(--chat-composer-control-pad-x)] text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:text-sm pointer-coarse:min-h-11';

const ABOUT = 'A chat of its own beside this one. Neither chat sees the other.';
const ABOUT_TEMPORARY = `${ABOUT} It is temporary, so it is not kept.`;
const NOT_STARTED = 'The side chat could not be started. Your words are still here.';
const NOT_SENT = 'That message was not sent. Your words are still here.';
const PLAN_LIMIT = 'Your plan stopped this answer. Open it as a full chat to see why.';
const WAITING_ON_YOU = 'It waits for your answer. Open it as a full chat to reply.';

/**
 * A second conversation beside the one this window is showing.
 *
 * The menu item stays disabled on a new chat, where there is no conversation
 * to sit beside. New side chat and Close side chat leave what was asked in its
 * own chat, where the sidebar lists it, and an answer still coming is finished
 * there.
 */
export function SideChatPane({
  runtime,
}: {
  runtime: Pick<DesktopChatRuntime, 'sendMessage' | 'stopGeneration'>;
}) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const conversationId = chatIdFromPath(pathname);
  // An address that is not a conversation id has no conversation to sit beside:
  // it is the not-found route on its way back to a new chat.
  const available = conversationId !== null && isUuid(conversationId);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sideId, setSideId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const round = useRef(0);

  const messagesById = useChatStore((state) => state.messagesByConversation);
  const leafById = useChatStore((state) => state.activeLeafByConversation);
  const conversations = useChatStore((state) => state.conversations);
  const newChatsTemporary = useSettingsStore((state) => state.newChatsTemporary);
  const rows = useMemo(
    () =>
      sideId === null
        ? []
        : selectConversationMessages(sideId)({
            ...useChatStore.getState(),
            messagesByConversation: messagesById,
            activeLeafByConversation: leafById,
          }).filter((row) => row.role !== 'system'),
    [sideId, messagesById, leafById],
  );
  const answer = rows.findLast((row) => row.role === 'assistant');
  const waiting = waitsOnAnswer(answer);
  const busy = !waiting && (sending || (sideId !== null && inFlight(sideId, answer)));
  const answerFailed =
    !busy && answer !== undefined && Boolean(answer.error || answer.metadata?.paywall);
  const besideTemporary = conversations.some(
    (conversation) => conversation.id === conversationId && conversation.isTemporary === true,
  );
  const temporary = newChatsTemporary || besideTemporary;
  const notice =
    failure ?? (answerFailed ? turnFailure(answer, PLAN_LIMIT) : waiting ? WAITING_ON_YOU : null);

  const reset = () => {
    round.current += 1;
    setDraft('');
    setSideId(null);
    setSending(false);
    setFailure(null);
  };
  const startFreshSideChat = () => {
    reset();
    setOpen(true);
  };
  const closeSideChat = () => {
    reset();
    setOpen(false);
  };

  const send = async () => {
    const text = draft.trim();
    if (text === '' || busy || waiting) return;
    const sentIn = round.current;
    const isShown = () => round.current === sentIn;
    const giveBack = (message: string) => {
      if (!isShown()) return;
      setFailure(message);
      setDraft((current) => (current === '' ? text : current));
    };
    setFailure(null);
    setDraft('');
    setSending(true);
    const model = desktopChatModelId();
    try {
      let target = sideId;
      if (target === null) {
        try {
          target = await createDesktopConversation({ model, temporary });
        } catch (cause) {
          giveBack(toUserMessage(cause, NOT_STARTED));
          return;
        }
        useChatStore.getState().updateConversation(target, { title: serverProvisionalTitle(text) });
        if (isShown()) setSideId(target);
      }
      if (!(await runtime.sendMessage(text, { conversationId: target, model }))) {
        giveBack(NOT_SENT);
      }
    } catch (cause) {
      giveBack(toUserMessage(cause, NOT_SENT));
    } finally {
      if (isShown()) setSending(false);
    }
  };

  const openInFull = () => {
    if (sideId === null) return;
    router.push(conversationHref(sideId));
    closeSideChat();
  };

  useEffect(() => {
    const host = getHostBridge();
    if (!available) {
      host?.setSideChatState?.({ available: false, open: false });
      return undefined;
    }
    host?.setSideChatState?.({ available: true, open });
    return () => {
      host?.setSideChatState?.({ available: false, open: false });
    };
  }, [available, open]);

  useEffect(() => {
    if (!available) return undefined;
    return onAppCommand('toggle-side-chat', () => setOpen((current) => !current));
  }, [available]);

  const showingSideChat = sideId !== null && sideId === conversationId;
  useEffect(() => {
    if (!showingSideChat) return;
    round.current += 1;
    setSideId(null);
    setSending(false);
    setFailure(null);
    setOpen(false);
  }, [showingSideChat]);

  const slot = useSideChatSlot();
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [rows, open]);

  if (!available || showingSideChat) return null;

  if (!open) {
    if (slot) {
      return createPortal(
        <button
          type="button"
          onClick={startFreshSideChat}
          aria-label={NEW_SIDE_CHAT}
          title={NEW_SIDE_CHAT}
          className={ROW_BUTTON}
        >
          <MessageSquareText className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="whitespace-nowrap @max-2xl/composer:hidden">{NEW_SIDE_CHAT}</span>
        </button>,
        slot,
      );
    }
    return (
      <button
        type="button"
        onClick={startFreshSideChat}
        className={`fixed bottom-4 end-4 z-[var(--z-popover)] ${PANE_BUTTON}`}
      >
        {NEW_SIDE_CHAT}
      </button>
    );
  }

  return (
    <aside
      aria-label="Side chat"
      className="fixed bottom-4 end-4 z-[var(--z-panel-raised)] flex max-h-[min(70vh,36rem)] w-[min(92vw,24rem)] flex-col gap-2 rounded-xl border border-border bg-background p-3 shadow-lg [body:has([data-docked-approval])_&]:bottom-auto [body:has([data-docked-approval])_&]:top-14 [body:has([data-docked-approval])_&]:max-h-[calc(42dvh-8.5rem)] [body:has([data-docked-approval])_&]:overflow-y-auto"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-foreground">Side chat</h2>
        <div className="flex flex-wrap items-center gap-2">
          {sideId !== null && (
            <button type="button" onClick={openInFull} className={PANE_BUTTON}>
              Open as full chat
            </button>
          )}
          <button type="button" onClick={startFreshSideChat} className={PANE_BUTTON}>
            {NEW_SIDE_CHAT}
          </button>
          <button type="button" onClick={closeSideChat} className={PANE_BUTTON}>
            Close side chat
          </button>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">{temporary ? ABOUT_TEMPORARY : ABOUT}</p>
      ) : (
        <div
          ref={logRef}
          role="log"
          aria-label="Side chat messages"
          aria-busy={busy}
          tabIndex={0}
          className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto text-sm text-foreground"
        >
          {rows.map((row) =>
            row.role === 'user' ? (
              <p
                key={row.id}
                className="max-w-[85%] self-end whitespace-pre-wrap break-words rounded-xl bg-muted px-3 py-2"
              >
                {row.content}
              </p>
            ) : row.content.trim() === '' ? null : (
              <div key={row.id} className="min-w-0 break-words">
                <MarkdownContent content={row.content} isStreaming={row.isStreaming === true} />
              </div>
            ),
          )}
        </div>
      )}
      {busy && (answer === undefined || rows.at(-1)?.role === 'user' || !answer.content.trim()) ? (
        <Spinner size="sm" aria-label="Waiting for the answer" />
      ) : null}
      {notice !== null && (
        <p role={waiting ? 'status' : 'alert'} className="text-xs text-foreground">
          {notice}
        </p>
      )}
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Message
          <textarea
            value={draft}
            rows={3}
            className="resize-none rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || isImeComposingKey(event.nativeEvent)) {
                return;
              }
              event.preventDefault();
              void send();
            }}
          />
        </label>
        {busy && sideId !== null ? (
          <button
            type="button"
            onClick={() => runtime.stopGeneration(sideId)}
            className={`self-end ${PANE_BUTTON}`}
          >
            Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={busy || waiting || draft.trim() === ''}
            className={`self-end ${PANE_BUTTON}`}
          >
            Send
          </button>
        )}
      </form>
    </aside>
  );
}
