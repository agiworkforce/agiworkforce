import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Plug, Send, SquarePen } from 'lucide-react';
import {
  Button,
  Input,
  Spinner,
  Textarea,
  useConfirmAction,
  useUiTranslation,
} from '@agiworkforce/ui';
import { isImeComposingKey } from '@agiworkforce/ui/ime-composition';
import { cn } from '../../lib/utils';
import { RICH_BLOCK_ICON_ACTION_CLASS, useRichBlockCopy } from './RichBlockCard';
import {
  emailMailtoLink,
  emailPlainText,
  type EmailDraft,
  type EmailField,
  type ParsedEmailBlock,
} from './richBlocks';
import { useRichBlockEdit } from './RichBlockEdit';
import { useAutoHeight } from './useAutoHeight';
import { useEmailCardRef, useEmailSendCapability, type EmailPriorSend } from './EmailSendContext';

type SendState =
  'idle' | 'sending' | 'sent' | 'failed' | 'maybe-sent' | 'needs-fill' | 'needs-reconnect';

const FIELD_INPUT_CLASS =
  'h-auto min-h-11 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-2 text-[length:var(--chat-type-writing-subject-size)] leading-[var(--chat-type-writing-subject-height)] [font-weight:var(--chat-type-writing-subject-weight)] text-[var(--chat-text-primary)] shadow-none placeholder:text-[var(--chat-text-placeholder)] focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)] focus-visible:ring-offset-0 read-only:cursor-default';
const FIELD_ROW_CLASS = 'flex items-start gap-3 border-b border-[var(--chat-border-subtle)] px-5';
const FIELD_LABEL_CLASS =
  'w-16 shrink-0 py-2 text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-writing-subject-height)] text-[var(--chat-text-secondary)]';
const MAIL_PILL_CLASS =
  'h-9 shrink-0 gap-1.5 rounded-full bg-[var(--chat-text-primary)] px-3.5 text-sm font-medium text-[var(--chat-bg)] hover:bg-[var(--chat-text-primary)] hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--chat-surface-elevated)] pointer-coarse:min-h-11 pointer-coarse:min-w-11 @max-md:w-9 @max-md:px-0 @max-md:pointer-coarse:w-11';

function bodyParagraphs(body: string): string[] {
  return body.split(/\n[^\S\n]*\n+/).filter((paragraph) => paragraph.trim() !== '');
}

interface EmailBlockProps {
  parsed: ParsedEmailBlock;
  streaming: boolean;
  /** The card's place among the answer's editable fences, when the answer is a saved one. */
  fenceIndex?: number | null;
}

/** Everyone the email reaches: the question before a send and the notice after it name them all. */
function everyRecipient(draft: EmailDraft): string {
  return [draft.to, draft.cc, draft.bcc]
    .map((field) => field.trim())
    .filter(Boolean)
    .join(', ');
}

function sentTimeText(sentAt: string | null): string | null {
  if (!sentAt) return null;
  const date = new Date(sentAt);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/**
 * The send this exact draft already had from this card, as the host recorded
 * it. A changed draft looks again and usually finds none, so it is a new send.
 */
function usePriorSend(
  findSend: ((blockIndex: number, draft: EmailDraft) => Promise<EmailPriorSend | null>) | null,
  blockIndex: number | null,
  draft: EmailDraft,
  streaming: boolean,
): EmailPriorSend | null {
  const [prior, setPrior] = useState<{ key: string; value: EmailPriorSend | null } | null>(null);
  const key = JSON.stringify([
    blockIndex,
    draft.to,
    draft.cc,
    draft.bcc,
    draft.subject,
    draft.body,
  ]);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => {
    if (!findSend || blockIndex === null || streaming) return;
    let current = true;
    findSend(blockIndex, draftRef.current)
      .then((value) => {
        if (current) setPrior({ key, value });
      })
      .catch(() => {
        if (current) setPrior({ key, value: null });
      });
    return () => {
      current = false;
    };
  }, [findSend, blockIndex, key, streaming]);
  return prior?.key === key ? prior.value : null;
}

export function EmailBlock({ parsed, streaming, fenceIndex = null }: EmailBlockProps) {
  const { t } = useUiTranslation('chat');
  const idPrefix = useId();
  const [edits, setEdits] = useState<Partial<EmailDraft>>({});
  const [dirty, setDirty] = useState(false);
  const [showEmptyFields, setShowEmptyFields] = useState(false);
  const [focusedField, setFocusedField] = useState<EmailField | null>(null);
  const { confirm, dialog: discardDialog } = useConfirmAction();
  const [mailNotice, setMailNotice] = useState<'copied' | 'failed' | 'connect-soon' | null>(null);
  const { copyState, copy } = useRichBlockCopy();
  const { save, saving, error: saveError, canPersist } = useRichBlockEdit();
  const capability = useEmailSendCapability();
  const cardRef = useEmailCardRef(fenceIndex);
  const [sendState, setSendState] = useState<SendState>('idle');
  const [sentAt, setSentAt] = useState<string | null>(null);
  const [unfilled, setUnfilled] = useState<string | null>(null);
  const [reconnect, setReconnect] = useState<(() => void) | null>(null);
  const draft: EmailDraft = { ...parsed.draft, ...edits };
  const prior = usePriorSend(
    capability?.message?.findSend ?? null,
    cardRef?.blockIndex ?? null,
    draft,
    streaming,
  );
  const editingBody = showEmptyFields || dirty;
  const bodyRef = useAutoHeight(editingBody ? draft.body : '');
  const subjectRef = useAutoHeight(draft.subject);

  const edit = useCallback(
    (field: keyof EmailDraft) =>
      (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value =
          field === 'subject' ? event.target.value.replace(/[\r\n]/g, '') : event.target.value;
        setEdits((current) => ({ ...current, [field]: value }));
        setDirty(true);
        // A changed draft is a new email: what happened to the old one no longer applies.
        setSendState((current) => (current === 'sending' ? current : 'idle'));
        setSentAt(null);
      },
    [],
  );

  const fieldLabels: Record<EmailField, string> = {
    to: t('richBlock.to', 'To'),
    cc: t('richBlock.cc', 'Cc'),
    bcc: t('richBlock.bcc', 'Bcc'),
    subject: t('richBlock.subject', 'Subject'),
  };
  const shownFields: EmailField[] = (['to', 'cc', 'bcc', 'subject'] as const).filter(
    (field) =>
      (field === 'to' || field === 'subject' || parsed.headerFields.includes(field)) &&
      (field === 'to' ||
        field === 'subject' ||
        draft[field].trim() !== '' ||
        showEmptyFields ||
        focusedField === field),
  );

  const mailto = emailMailtoLink(draft);
  const handleOpenInMail = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (mailto.bodyIncluded) {
      setMailNotice(null);
      return;
    }
    event.preventDefault();
    const copied = await copy(draft.body);
    setMailNotice(copied ? 'copied' : 'failed');
    if (copied) window.location.href = mailto.href;
  };

  const copyLabel =
    copyState === 'copied'
      ? t('richBlock.emailCopied', 'Email copied')
      : copyState === 'failed'
        ? t('richBlock.copyFailed', 'Copy failed, clipboard unavailable')
        : t('richBlock.copyEmail', 'Copy email');
  const openLabel = t('richBlock.openInMail', 'Open in mail app');
  const label = t('richBlock.email', 'Email');

  const editLabel = t('richBlock.editEmail', 'Edit email');
  const sent = sendState === 'sent' || (sendState === 'idle' && prior?.status === 'sent');
  const shownSentAt = sendState === 'sent' ? sentAt : (prior?.sentAt ?? null);
  const maybeSent =
    sendState === 'maybe-sent' || (sendState === 'idle' && prior?.status === 'pending');
  const sending = sendState === 'sending';
  const hasRecipient = draft.to.trim() !== '';

  const focusPlaceholder = (field: string, index: number, length: number) => {
    requestAnimationFrame(() => {
      const element = document.getElementById(`${idPrefix}-${field}`);
      if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) return;
      element.focus();
      element.setSelectionRange(index, index + length);
    });
  };

  const requestSend = () => {
    if (capability?.state !== 'send' || !cardRef || sending || sent || !hasRecipient) return;
    const placeholder = capability.findPlaceholder?.(draft) ?? null;
    if (placeholder) {
      setUnfilled(placeholder.text);
      setSendState('needs-fill');
      if (
        placeholder.field === 'body' ||
        placeholder.field === 'cc' ||
        placeholder.field === 'bcc'
      ) {
        setShowEmptyFields(true);
      }
      focusPlaceholder(placeholder.field, placeholder.index, placeholder.text.length);
      return;
    }
    const recipients = everyRecipient(draft);
    const snapshot = draft;
    const card = cardRef;
    const { send, accountLabel, connectorName } = capability;
    confirm({
      title: t('richBlock.sendTitle', 'Send this email?'),
      description: accountLabel
        ? t(
            'richBlock.sendDescription',
            'It goes to {{recipients}} from {{account}} through {{connector}}. A sent email cannot be recalled.',
            { recipients, account: accountLabel, connector: connectorName },
          )
        : t(
            'richBlock.sendDescriptionNoAccount',
            'It goes to {{recipients}} through {{connector}}. A sent email cannot be recalled.',
            { recipients, connector: connectorName },
          ),
      confirmLabel: t('richBlock.sendConfirm', 'Send'),
      cancelLabel: t('richBlock.keepEditing', 'Keep editing'),
      destructive: false,
      onConfirm: async () => {
        setSendState('sending');
        try {
          const result = await send(snapshot, card);
          if (result.outcome === 'sent' || result.outcome === 'already-sent') {
            setSentAt(result.sentAt);
            setSendState('sent');
          } else if (result.outcome === 'reconnect-required') {
            setReconnect(() => result.reconnect ?? null);
            setSendState('needs-reconnect');
          } else {
            setSendState(result.outcome === 'maybe-sent' ? 'maybe-sent' : 'failed');
          }
        } catch {
          // No answer came back, so the email may have gone.
          setSendState('maybe-sent');
        }
      },
    });
  };

  const sendLabel = sent
    ? t('richBlock.sent', 'Sent')
    : sending
      ? t('richBlock.sending', 'Sending…')
      : t('richBlock.send', 'Send');
  const sendHint = hasRecipient
    ? sendLabel
    : t('richBlock.sendNeedsRecipient', 'Add at least one recipient in To before sending.');
  const reconnectLabel =
    capability?.state === 'send'
      ? t('richBlock.reconnectMail', 'Reconnect {{connector}}', {
          connector: capability.connectorName,
        })
      : t('richBlock.reconnectMailAccount', 'Reconnect your mail account');
  const connectLabel =
    capability?.state === 'connect'
      ? t('richBlock.connectMail', 'Connect {{connector}}', { connector: capability.connectorName })
      : '';
  const connectText = t('richBlock.connect', 'Connect');

  const requestConnect = () => {
    if (capability?.state !== 'connect') return;
    if (capability.connect) {
      setMailNotice(null);
      capability.connect();
      return;
    }
    setMailNotice('connect-soon');
  };

  const primaryAction =
    capability?.state === 'send' && cardRef ? (
      <Button
        type="button"
        size="sm"
        className={MAIL_PILL_CLASS}
        aria-label={sendLabel}
        title={sendHint}
        disabled={sending || sent || saving || !hasRecipient}
        onClick={requestSend}
      >
        {sending ? (
          <Spinner size="sm" aria-hidden="true" />
        ) : sent ? (
          <Check className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Send className="h-4 w-4" aria-hidden="true" />
        )}
        <span className="@max-md:sr-only">{sendLabel}</span>
      </Button>
    ) : capability?.state === 'connect' ? (
      <Button
        type="button"
        size="sm"
        className={MAIL_PILL_CLASS}
        aria-label={connectLabel}
        title={connectLabel}
        onClick={requestConnect}
      >
        <Plug className="h-4 w-4" aria-hidden="true" />
        <span className="@max-md:sr-only">{connectText}</span>
      </Button>
    ) : null;

  const openInMail = (
    <Button
      asChild
      size="sm"
      {...(primaryAction ? { variant: 'ghost' as const } : {})}
      className={primaryAction ? RICH_BLOCK_ICON_ACTION_CLASS : MAIL_PILL_CLASS}
      aria-label={openLabel}
      title={openLabel}
    >
      <a href={mailto.href} onClick={(event) => void handleOpenInMail(event)}>
        <ExternalLink className="h-4 w-4" aria-hidden="true" />
        {primaryAction ? null : <span className="@max-md:sr-only">{openLabel}</span>}
      </a>
    </Button>
  );

  const actions = streaming ? null : (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => void copy(emailPlainText(draft))}
        className={RICH_BLOCK_ICON_ACTION_CLASS}
        aria-label={copyLabel}
        title={copyLabel}
      >
        {copyState === 'copied' ? (
          <Check className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={RICH_BLOCK_ICON_ACTION_CLASS}
        aria-label={editLabel}
        title={editLabel}
        aria-pressed={showEmptyFields}
        onClick={() => {
          setShowEmptyFields((current) => !current);
          subjectRef.current?.focus();
        }}
      >
        <SquarePen className="h-4 w-4" aria-hidden="true" />
      </Button>
      {openInMail}
      {primaryAction}
    </div>
  );

  const sentTime = sentTimeText(shownSentAt);
  const sendNotice = sent
    ? sentTime
      ? t('richBlock.sentNoticeAt', 'Sent to {{recipients}} on {{time}}.', {
          recipients: everyRecipient(draft),
          time: sentTime,
        })
      : t('richBlock.sentNotice', 'Sent to {{recipients}}.', { recipients: everyRecipient(draft) })
    : maybeSent
      ? t(
          'richBlock.sendMaybeSent',
          'This email may already have been sent. Check your Sent folder before sending it again.',
        )
      : sendState === 'failed'
        ? t('richBlock.sendFailed', 'The email was not sent. Your draft is kept here; try again.')
        : sendState === 'needs-reconnect'
          ? t(
              'richBlock.sendNeedsReconnect',
              'The email was not sent: {{connector}} needs to be connected again before it can send. Your draft is kept here.',
              {
                connector:
                  capability?.state === 'send'
                    ? capability.connectorName
                    : t('richBlock.mailAccount', 'your mail account'),
              },
            )
          : sendState === 'needs-fill' && unfilled
            ? t('richBlock.sendNeedsPlaceholder', 'Fill in {{placeholder}} before sending.', {
                placeholder: unfilled,
              })
            : null;

  const status = sendNotice ? (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        'px-5 py-3 text-sm leading-6',
        sent || maybeSent
          ? 'text-[var(--chat-text-secondary)]'
          : 'text-[var(--chat-destructive-text)]',
      )}
    >
      {sendNotice}
      {sendState === 'needs-reconnect' && reconnect ? (
        <>
          {' '}
          <button
            type="button"
            onClick={reconnect}
            className="inline-flex min-h-6 items-center font-medium text-[var(--chat-text-primary)] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
          >
            {reconnectLabel}
          </button>
        </>
      ) : null}
    </p>
  ) : copyState === 'failed' || mailNotice || saveError ? (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        'px-5 py-3 text-sm leading-6',
        copyState === 'failed' || mailNotice === 'failed' || saveError
          ? 'text-[var(--chat-destructive-text)]'
          : 'text-[var(--chat-text-secondary)]',
      )}
    >
      {saveError
        ? t(
            'richBlock.saveFailed',
            'Changes could not be saved. Your draft is kept here; try again.',
          )
        : mailNotice === 'connect-soon'
          ? t('richBlock.connectMailComingSoon', 'Connecting {{connector}} is coming soon.', {
              connector: capability?.state === 'connect' ? capability.connectorName : '',
            })
          : mailNotice === 'failed'
            ? t(
                'richBlock.mailCopyFailed',
                'This message is too long for a mail link and could not be copied, so the mail app was not opened. Try again.',
              )
            : copyState === 'failed'
              ? copyLabel
              : t(
                  'richBlock.bodyCopiedForMail',
                  'This message is too long for a mail link, so it was copied. Paste it into the new email.',
                )}
    </p>
  ) : null;

  return (
    <section
      aria-label={draft.subject.trim() || label}
      data-rich-block="email"
      className="@container my-4 min-w-0 overflow-clip rounded-[var(--chat-radius-2xl)] border border-[var(--chat-border-subtle)] bg-[var(--chat-surface-elevated)]"
    >
      <div
        data-rich-block-header=""
        className="flex min-h-13 min-w-0 items-center justify-between gap-3 border-b border-[var(--chat-border-subtle)] py-2 ps-5 pe-2"
      >
        <h3 className="min-w-0 truncate text-[length:var(--chat-type-body-size)] font-medium leading-[var(--chat-type-writing-subject-height)] text-[var(--chat-text-secondary)]">
          {draft.subject.trim() || label}
        </h3>
        {actions}
      </div>
      {status}
      {shownFields.map((field) => {
        const properties = {
          id: `${idPrefix}-${field}`,
          value: draft[field],
          onChange: edit(field),
          onFocus: () => setFocusedField(field),
          onBlur: () => setFocusedField(null),
          readOnly: streaming || saving || sending,
          spellCheck: field === 'subject',
          autoComplete: 'off',
        };
        return (
          <div key={field} className={FIELD_ROW_CLASS}>
            <label htmlFor={`${idPrefix}-${field}`} className={FIELD_LABEL_CLASS}>
              {fieldLabels[field]}
            </label>
            {field === 'subject' ? (
              <Textarea
                {...properties}
                ref={subjectRef}
                rows={1}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !isImeComposingKey(event.nativeEvent)) {
                    event.preventDefault();
                  }
                }}
                className={cn(FIELD_INPUT_CLASS, 'resize-none overflow-hidden')}
              />
            ) : (
              <Input
                {...properties}
                {...(field === 'to'
                  ? { placeholder: t('richBlock.toPlaceholder', 'Add a recipient') }
                  : {})}
                type="text"
                inputMode="email"
                className={FIELD_INPUT_CLASS}
              />
            )}
          </div>
        );
      })}
      {editingBody ? (
        <>
          <label htmlFor={`${idPrefix}-body`} className="sr-only">
            {t('richBlock.body', 'Message')}
          </label>
          <Textarea
            id={`${idPrefix}-body`}
            ref={bodyRef}
            value={draft.body}
            onChange={edit('body')}
            readOnly={streaming || saving || sending}
            rows={1}
            className="block min-h-0 w-full resize-none overflow-hidden rounded-none border-0 bg-transparent px-5 pb-5 pt-4 text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)] [font-weight:var(--chat-type-body-weight)] text-[var(--chat-text-primary)] shadow-none focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)] focus-visible:ring-offset-0 read-only:cursor-default"
          />
        </>
      ) : (
        <div
          role="group"
          aria-label={t('richBlock.body', 'Message')}
          data-email-body=""
          className="flex flex-col gap-3 px-5 pb-5 pt-4 text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)] [font-weight:var(--chat-type-body-weight)] text-[var(--chat-text-primary)]"
        >
          {bodyParagraphs(draft.body).map((paragraph, index) => (
            <p key={index} className="m-0 whitespace-pre-wrap break-words">
              {paragraph}
            </p>
          ))}
        </div>
      )}
      {dirty && !streaming ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--chat-border-subtle)] px-5 py-3">
          {canPersist ? (
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={() =>
                void save(emailPlainText(draft)).then((saved) => {
                  if (saved) {
                    setDirty(false);
                    setShowEmptyFields(false);
                  }
                })
              }
            >
              {saving
                ? t('richBlock.saving', 'Saving…')
                : t('richBlock.saveChanges', 'Save changes')}
            </Button>
          ) : (
            <p className="text-xs text-[var(--chat-text-secondary)]">
              {t('richBlock.temporaryEdits', 'Edits are temporary in this view.')}
            </p>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={saving}
            onClick={() =>
              confirm({
                title: t('richBlock.discardTitle', 'Discard unsaved changes?'),
                description: t(
                  'richBlock.discardDescription',
                  'Your unsaved changes to this draft will be lost.',
                ),
                confirmLabel: t('richBlock.discardChanges', 'Discard changes'),
                cancelLabel: t('richBlock.keepEditing', 'Keep editing'),
                onConfirm: () => {
                  setEdits({});
                  setDirty(false);
                  setShowEmptyFields(false);
                  requestAnimationFrame(() => subjectRef.current?.focus());
                },
              })
            }
          >
            {t('richBlock.cancelEdit', 'Cancel')}
          </Button>
        </div>
      ) : null}
      {discardDialog}
    </section>
  );
}
