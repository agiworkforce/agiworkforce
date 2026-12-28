'use client';

import { useId, useState, type KeyboardEvent } from 'react';
import { toUserMessage } from '@/lib/user-error-message';
import { useQueryClient } from '@tanstack/react-query';
import { Spinner, useTablistKeyboard } from '@agiworkforce/ui';
import {
  SUPPORT_STAFF_MESSAGE_MAX_CHARS,
  type SupportDeskCaseDetail,
  type SupportDeskReply,
} from '@agiworkforce/cloud-contracts/support';

import { addNote, isUnseenMessage, sendReply } from '../lib/desk-api';
import { lastWriter } from '../lib/desk-format';
import { applyMutation, deskKeys, reloadCase } from '../lib/use-desk-queries';
import { useDeskDraft, type DraftMode } from '../lib/use-desk-draft';

const MODES: readonly DraftMode[] = ['reply', 'note'];
const MODE_LABEL: Record<DraftMode, string> = { reply: 'Reply to customer', note: 'Internal note' };

const THEN_LABEL: Record<SupportDeskReply['then'], string> = {
  awaiting_customer: 'Send, waiting for customer',
  in_progress: 'Send, keep in progress',
  resolved: 'Send and resolve',
};

const unseenNotice = (writer: string) =>
  `${writer} wrote again before this was sent, so nothing was sent and the case is still open. Read their message, then send again. Your text is kept.`;

/**
 * Two composers, never one with a switch on the same text: a public reply goes into
 * the customer's conversation, a note stays on the case. Each keeps its own draft.
 */
export function DeskComposer({ detail }: { detail: SupportDeskCaseDetail }) {
  const [mode, setMode] = useState<DraftMode>('reply');
  const ids = useId();
  const tabId = (index: number) => `${ids}-tab-${MODES[index]}`;
  const { onKeyDown } = useTablistKeyboard({
    count: MODES.length,
    active: MODES.indexOf(mode),
    onSelect: (index) => setMode(MODES[index] as DraftMode),
    tabId,
  });

  return (
    <div className="border-t border-border bg-background">
      <div
        role="tablist"
        aria-label="Composer"
        className="flex gap-1 px-3 pt-2"
        onKeyDown={onKeyDown}
      >
        {MODES.map((name, index) => (
          <button
            key={name}
            id={tabId(index)}
            role="tab"
            type="button"
            aria-selected={mode === name}
            aria-controls={`${ids}-panel-${name}`}
            tabIndex={mode === name ? 0 : -1}
            onClick={() => setMode(name)}
            className={`min-h-9 rounded-t-lg px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              mode === name
                ? name === 'note'
                  ? 'bg-muted font-medium text-warning-text'
                  : 'bg-muted font-medium'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {MODE_LABEL[name]}
          </button>
        ))}
      </div>
      {MODES.map((name, index) => (
        <div
          key={name}
          id={`${ids}-panel-${name}`}
          role="tabpanel"
          aria-labelledby={tabId(index)}
          hidden={mode !== name}
        >
          {name === 'reply' ? <ReplyBox detail={detail} /> : <NoteBox detail={detail} />}
        </div>
      ))}
    </div>
  );
}

function sendOnShortcut(event: KeyboardEvent<HTMLTextAreaElement>, send: () => void) {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
    event.preventDefault();
    send();
  }
}

function ReplyBox({ detail }: { detail: SupportDeskCaseDetail }) {
  const ticketId = detail.case.ticketId;
  const client = useQueryClient();
  const draft = useDeskDraft(ticketId, 'reply');
  const [then, setThen] = useState<SupportDeskReply['then']>('awaiting_customer');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = useId();
  const tooLong = draft.text.length > SUPPORT_STAFF_MESSAGE_MAX_CHARS;
  const handler = detail.conversation.handler;

  const send = async () => {
    const body = draft.text.trim();
    if (!body || tooLong || sending) return;
    setSending(true);
    setError(null);
    draft.markAttempted();
    try {
      const response = await sendReply(ticketId, {
        clientMessageId: draft.clientId,
        body,
        then,
        lastSeenSeq: detail.nextAfter,
      });
      await applyMutation(client, ticketId, response);
      draft.clear();
      // A choice for this answer only: kept, it would resolve the case again with the next one.
      setThen('awaiting_customer');
    } catch (sendError) {
      if (isUnseenMessage(sendError)) {
        const reloaded = await reloadCase(client, ticketId).catch(() => detail);
        setError(unseenNotice(lastWriter(reloaded, 'The')));
        return;
      }
      setError(
        `${toUserMessage(sendError, 'The reply was not sent.')} Your text is kept; sending again will not post it twice.`,
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 p-3 pt-2">
      <label htmlFor={`${ids}-reply`} className="sr-only">
        Reply to the customer
      </label>
      <textarea
        id={`${ids}-reply`}
        value={draft.text}
        onChange={(event) => draft.setText(event.target.value)}
        onKeyDown={(event) => sendOnShortcut(event, () => void send())}
        rows={4}
        placeholder="Write a reply the customer will see in their conversation"
        aria-describedby={`${ids}-reply-hint`}
        className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <p id={`${ids}-reply-hint`} className="text-xs text-muted-foreground">
        The customer sees this in their messenger
        {handler === 'human' ? '' : ', and sending takes the conversation from the assistant'}. Your
        first name is shown with it.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive-text">
          {error}
        </p>
      ) : null}
      {tooLong ? (
        <p role="alert" className="text-sm text-destructive-text">
          A reply can be at most {SUPPORT_STAFF_MESSAGE_MAX_CHARS} characters.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <label htmlFor={`${ids}-then`} className="sr-only">
          After sending
        </label>
        <select
          id={`${ids}-then`}
          value={then}
          onChange={(event) => setThen(event.target.value as SupportDeskReply['then'])}
          className="min-h-9 rounded-lg border border-border bg-background px-2 text-sm"
        >
          {(Object.keys(THEN_LABEL) as SupportDeskReply['then'][]).map((option) => (
            <option key={option} value={option}>
              {THEN_LABEL[option]}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void send()}
          disabled={sending || draft.text.trim().length === 0 || tooLong}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {sending ? <Spinner size="sm" /> : null}
          Send reply
        </button>
      </div>
    </div>
  );
}

function NoteBox({ detail }: { detail: SupportDeskCaseDetail }) {
  const ticketId = detail.case.ticketId;
  const client = useQueryClient();
  const draft = useDeskDraft(ticketId, 'note');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = useId();
  const tooLong = draft.text.length > SUPPORT_STAFF_MESSAGE_MAX_CHARS;

  const save = async () => {
    const body = draft.text.trim();
    if (!body || tooLong || saving) return;
    setSaving(true);
    setError(null);
    draft.markAttempted();
    try {
      const { note } = await addNote(ticketId, { clientNoteId: draft.clientId, body });
      client.setQueryData<SupportDeskCaseDetail>(deskKeys.case(ticketId), (current) =>
        current && !current.notes.some((existing) => existing.id === note.id)
          ? { ...current, notes: [...current.notes, note] }
          : current,
      );
      draft.clear();
    } catch (saveError) {
      setError(`${toUserMessage(saveError, 'The note was not saved.')} Your text is kept.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 bg-muted p-3 pt-2">
      <label htmlFor={`${ids}-note`} className="sr-only">
        Internal note
      </label>
      <textarea
        id={`${ids}-note`}
        value={draft.text}
        onChange={(event) => draft.setText(event.target.value)}
        onKeyDown={(event) => sendOnShortcut(event, () => void save())}
        rows={4}
        placeholder="Only the support team sees notes"
        aria-describedby={`${ids}-note-hint`}
        className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <p id={`${ids}-note-hint`} className="text-xs text-warning-text">
        Internal. Never shown to the customer and never emailed.
      </p>
      {error ? (
        <p role="alert" className="text-sm text-destructive-text">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || draft.text.trim().length === 0 || tooLong}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {saving ? <Spinner size="sm" /> : null}
          Add note
        </button>
      </div>
    </div>
  );
}
