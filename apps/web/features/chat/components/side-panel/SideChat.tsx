'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { serverProvisionalTitle } from '@agiworkforce/cloud-contracts';
import { ArrowUp, ExternalLink, Plus } from '@agiworkforce/icons';
import { MarkdownContent } from '@agiworkforce/unified-chat';
import { isImeComposingKey } from '@agiworkforce/unified-chat/ime-composition';
import { Button, Spinner, useUiTranslation } from '@agiworkforce/ui';
import { conversationHref } from '@shared/components/layout/sidebar-session-actions';
import { selectConversationMessages, useChatStore } from '@shared/stores/web-chat-store';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { desktopChatModelId } from '@/features/desktop-host/lib/desktop-chat-model';
import {
  createDesktopConversation,
  inFlight,
  turnFailure,
  waitsOnAnswer,
} from '@/features/desktop-host/lib/desktop-chat-turn';
import { toUserMessage } from '@/lib/user-error-message';
import { PanelToolbar } from './PanelRow';
import { sideChatRuntime } from './SideChatRuntimeHost';
import { selectSidePanelView, useSidePanelStore } from './side-panel-store';

/**
 * A second conversation beside the one this window is showing. What was asked
 * stays in a chat of its own, where the list has it, and an answer still coming
 * is finished there.
 */
export function SideChat({
  parentId,
  onClose,
  onWriteFirst,
}: {
  /** The chat it sits beside, or null while the person has not written one yet. */
  parentId: string | null;
  onClose: () => void;
  onWriteFirst: () => void;
}) {
  const { t } = useUiTranslation('chat');
  if (parentId === null) {
    return (
      <div className="mx-auto flex max-w-[320px] flex-col items-center gap-4 px-4 pt-24 text-center text-[14px] text-[var(--chat-text-primary)]">
        <p>
          {t(
            'sideChat.needsChat',
            'A side chat sits beside a chat you already started. Send your first message, then open it again.',
          )}
        </p>
        <Button variant="secondary" size="sm" onClick={onWriteFirst}>
          {t('sideChat.writeFirst', 'Write a message')}
        </Button>
      </div>
    );
  }
  return <SideConversation key={parentId} parentId={parentId} onClose={onClose} />;
}

function SideConversation({ parentId, onClose }: { parentId: string; onClose: () => void }) {
  const { t } = useUiTranslation('chat');
  const router = useRouter();
  const fieldId = useId();
  const sideId = useSidePanelStore((state) => state.shownSideChat[parentId] ?? null);
  const showSideChat = useSidePanelStore((state) => state.showSideChat);
  const rememberSideChat = useSidePanelStore((state) => state.rememberSideChat);
  const draft = useSidePanelStore((state) => state.sideDrafts[parentId] ?? '');
  const setSideDraft = useSidePanelStore((state) => state.setSideDraft);
  const cameForward = useSidePanelStore((state) => selectSidePanelView(state).cameForward === true);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const round = useRef(0);
  const setDraft = (text: string) => setSideDraft(parentId, text);

  const messagesById = useChatStore((state) => state.messagesByConversation);
  const leafById = useChatStore((state) => state.activeLeafByConversation);
  const besideTemporary = useChatStore((state) =>
    state.conversations.some((entry) => entry.id === parentId && entry.isTemporary === true),
  );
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
  const temporary = newChatsTemporary || besideTemporary;
  const notice =
    failure ??
    (answerFailed
      ? turnFailure(
          answer,
          t(
            'sideChat.planLimit',
            'Your plan stopped this answer. Open it as a full chat to see why.',
          ),
        )
      : waiting
        ? t('sideChat.waitsForYou', 'It waits for your answer. Open it as a full chat to reply.')
        : null);

  const startFresh = () => {
    round.current += 1;
    setDraft('');
    showSideChat(parentId, null);
    setSending(false);
    setFailure(null);
  };

  const send = async () => {
    const text = draft.trim();
    const runtime = sideChatRuntime();
    if (text === '' || busy || waiting || !runtime) return;
    const sentIn = round.current;
    const isShown = () => round.current === sentIn;
    const giveBack = (message: string) => {
      if (!isShown()) return;
      setFailure(message);
      if (!useSidePanelStore.getState().sideDrafts[parentId]) setDraft(text);
    };
    const notSent = t('sideChat.notSent', 'That message was not sent. Your words are still here.');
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
          giveBack(
            toUserMessage(
              cause,
              t(
                'sideChat.notStarted',
                'The side chat could not be started. Your words are still here.',
              ),
            ),
          );
          return;
        }
        useChatStore.getState().updateConversation(target, { title: serverProvisionalTitle(text) });
        rememberSideChat(parentId, target);
        if (isShown()) showSideChat(parentId, target);
      }
      if (!(await runtime.sendMessage(text, { conversationId: target, model }))) giveBack(notSent);
    } catch (cause) {
      giveBack(toUserMessage(cause, notSent));
    } finally {
      if (isShown()) setSending(false);
    }
  };

  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [rows]);

  const about = t(
    'sideChat.about',
    'A chat of its own beside this one. Neither chat sees the other.',
  );
  const lastAnswer = rows.at(-1)?.role === 'user' ? undefined : answer;
  return (
    <section
      aria-label={t('sidePanel.sideChat', 'Side chat')}
      className="flex min-h-0 flex-1 flex-col"
    >
      {rows.length > 0 ? (
        <PanelToolbar className="justify-end">
          {sideId !== null ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 text-[13px]"
              onClick={() => {
                router.push(conversationHref(sideId));
                onClose();
              }}
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {t('sideChat.openFull', 'Open as full chat')}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 gap-1.5 text-[13px]"
            onClick={startFresh}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('sideChat.new', 'New side chat')}
          </Button>
        </PanelToolbar>
      ) : null}
      {rows.length === 0 ? (
        <p className="mx-auto max-w-[320px] flex-1 px-4 pt-24 text-center text-[14px] text-[var(--chat-text-muted)]">
          {temporary
            ? `${about} ${t('sideChat.temporary', 'It is temporary, so it is not kept.')}`
            : about}
        </p>
      ) : (
        <div
          ref={logRef}
          role="log"
          aria-label={t('sideChat.messages', 'Side chat messages')}
          aria-busy={busy}
          tabIndex={0}
          className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-[max(1rem,calc(50%-23rem))] py-4 text-[14px] leading-[22px] [scrollbar-width:thin] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)]"
        >
          {rows.map((row) =>
            row.role === 'user' ? (
              <p
                key={row.id}
                className="max-w-[80%] self-end whitespace-pre-wrap break-words rounded-[var(--corner-bubble)] bg-[var(--chat-surface-hover)] px-3.5 py-2"
              >
                {row.content}
              </p>
            ) : row.content.trim() === '' ? null : (
              <div key={row.id} className="min-w-0 break-words">
                <MarkdownContent content={row.content} isStreaming={row.isStreaming === true} />
              </div>
            ),
          )}
          {busy && !lastAnswer?.content.trim() ? (
            <Spinner size="sm" aria-label={t('sideChat.waiting', 'Waiting for the answer')} />
          ) : null}
        </div>
      )}
      {notice !== null ? (
        <p
          role={waiting ? 'status' : 'alert'}
          className="px-[max(1rem,calc(50%-23rem))] pb-2 text-[13px]"
        >
          {notice}
        </p>
      ) : null}
      <form
        className="mx-auto mb-3 flex w-[calc(100%-1.5rem)] max-w-[48rem] items-end gap-2 rounded-[var(--corner-bubble)] border border-[var(--chat-border)] bg-[var(--chat-surface-elevated)] p-2 focus-within:border-[var(--chat-border-strong)]"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <label htmlFor={fieldId} className="sr-only">
          {t('sideChat.message', 'Message')}
        </label>
        <textarea
          id={fieldId}
          value={draft}
          rows={1}
          autoFocus={!cameForward}
          placeholder={t('sideChat.placeholder', 'Ask on the side')}
          className="field-sizing-content max-h-40 min-h-7 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1 text-[14px] leading-5 outline-none! placeholder:text-[var(--chat-text-muted)]"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || isImeComposingKey(event.nativeEvent)) {
              return;
            }
            event.preventDefault();
            void send();
          }}
        />
        {busy && sideId !== null ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-7"
            onClick={() => sideChatRuntime()?.stopGeneration(sideId)}
          >
            {t('sideChat.stop', 'Stop')}
          </Button>
        ) : (
          <button
            type="submit"
            disabled={busy || waiting || draft.trim() === ''}
            aria-label={t('sideChat.send', 'Send')}
            title={t('sideChat.send', 'Send')}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--chat-accent-primary)] text-[var(--chat-accent-on-primary)] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--chat-surface-elevated)] disabled:cursor-not-allowed disabled:bg-[var(--chat-surface-hover)] disabled:text-[var(--chat-text-muted)] pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <ArrowUp className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </form>
    </section>
  );
}
