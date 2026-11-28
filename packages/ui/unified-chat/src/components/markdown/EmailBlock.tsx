import React, { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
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
import { useEmailSendCapability } from './EmailSendContext';

type SendState = 'idle' | 'sending' | 'sent' | 'failed' | 'needs-recipient';

const FIELD_INPUT_CLASS =
  'h-auto min-h-11 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 py-2 text-[length:var(--chat-type-writing-subject-size)] leading-[var(--chat-type-writing-subject-height)] [font-weight:var(--chat-type-writing-subject-weight)] text-[var(--chat-text-primary)] shadow-none placeholder:text-[var(--chat-text-placeholder)] focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)] focus-visible:ring-offset-0 read-only:cursor-default';
const FIELD_ROW_CLASS = 'flex items-start gap-3 border-b border-[var(--chat-border-subtle)] px-5';
const FIELD_LABEL_CLASS =
  'w-16 shrink-0 py-2 text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-writing-subject-height)] text-[var(--chat-text-secondary)]';
const MAIL_PILL_CLASS =
  'h-9 shrink-0 gap-1.5 rounded-full bg-[var(--chat-text-primary)] px-3.5 text-sm font-medium text-[var(--chat-bg)] hover:bg-[var(--chat-text-primary)] hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--chat-surface-elevated)] pointer-coarse:min-h-11 pointer-coarse:min-w-11 @max-md:w-9 @max-md:px-0 @max-md:pointer-coarse:w-11';

function useAutoHeight(value: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const resize = () => {
      element.style.height = 'auto';
      element.style.height = `${element.scrollHeight}px`;
    };
    resize();
    if (typeof ResizeObserver === 'undefined') return;
    let width = element.clientWidth;
    const observer = new ResizeObserver(() => {
      const nextWidth = element.clientWidth;
      if (nextWidth === width) return;
      width = nextWidth;
      resize();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [value]);
  return ref;
}

function bodyParagraphs(body: string): string[] {
  return body.split(/\n[^\S\n]*\n+/).filter((paragraph) => paragraph.trim() !== '');
}

interface EmailBlockProps {
  parsed: ParsedEmailBlock;
  streaming: boolean;
}

export function EmailBlock({ parsed, streaming }: EmailBlockProps) {
  const { t } = useUiTranslation('chat');
  const idPrefix = useId();
  const [edits, setEdits] = useState<Partial<EmailDraft>>({});
  const [dirty, setDirty] = useState(false);
  const [showEmptyFields, setShowEmptyFields] = useState(false);
  const [focusedField, setFocusedField] = useState<EmailField | null>(null);
  const { confirm, dialog: discardDialog } = useConfirmAction();
  const [mailNotice, setMailNotice] = useState<'copied' | 'failed' | null>(null);
  const { copyState, copy } = useRichBlockCopy();
  const { save, saving, error: saveError, canPersist } = useRichBlockEdit();
  const capability = useEmailSendCapability();
  const [sendState, setSendState] = useState<SendState>('idle');
  const toRef = useRef<HTMLInputElement>(null);
  const draft: EmailDraft = { ...parsed.draft, ...edits };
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
        setSendState((current) => (current === 'needs-recipient' ? 'idle' : current));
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
  const sent = sendState === 'sent';
  const sending = sendState === 'sending';

  const requestSend = () => {
    if (capability?.state !== 'send' || sending || sent) return;
    const recipients = draft.to.trim();
    if (recipients === '') {
      setSendState('needs-recipient');
      toRef.current?.focus();
      return;
    }
    const snapshot = draft;
    const { send, accountLabel, connectorName } = capability;
    confirm({
      title: t('richBlock.sendTitle', 'Send this email?'),
      description: t(
        'richBlock.sendDescription',
        'It goes to {{recipients}} from {{account}} through {{connector}}. A sent email cannot be recalled.',
        { recipients, account: accountLabel, connector: connectorName },
      ),
      confirmLabel: t('richBlock.sendConfirm', 'Send'),
      cancelLabel: t('richBlock.keepEditing', 'Keep editing'),
      destructive: false,
      onConfirm: async () => {
        setSendState('sending');
        try {
          await send(snapshot);
          setSendState('sent');
        } catch {
          setSendState('failed');
        }
      },
    });
  };

  const sendLabel = sent
    ? t('richBlock.sent', 'Sent')
    : sending
      ? t('richBlock.sending', 'Sending…')
      : t('richBlock.send', 'Send');
  const connectLabel =
    capability?.state === 'connect'
      ? t('richBlock.connectMail', 'Connect {{connector}}', { connector: capability.connectorName })
      : '';

  const primaryAction =
    capability?.state === 'send' ? (
      <Button
        type="button"
        size="sm"
        className={MAIL_PILL_CLASS}
        aria-label={sendLabel}
        title={sendLabel}
        disabled={sending || sent || saving}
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
        onClick={capability.connect}
      >
        <Plug className="h-4 w-4" aria-hidden="true" />
        <span className="@max-md:sr-only">{connectLabel}</span>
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

  const sendNotice =
    sendState === 'sent'
      ? t('richBlock.sentNotice', 'Sent to {{recipients}}.', { recipients: draft.to.trim() })
      : sendState === 'failed'
        ? t('richBlock.sendFailed', 'The email was not sent. Your draft is kept here; try again.')
        : sendState === 'needs-recipient'
          ? t('richBlock.sendNeedsRecipient', 'Add at least one recipient in To before sending.')
          : null;

  const status = sendNotice ? (
    <p
      role="status"
      aria-live="polite"
      className={cn(
        'px-5 py-3 text-sm leading-6',
        sendState === 'sent'
          ? 'text-[var(--chat-text-secondary)]'
          : 'text-[var(--chat-destructive-text)]',
      )}
    >
      {sendNotice}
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
          readOnly: streaming || saving || sending || sent,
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
                {...(field === 'to' ? { ref: toRef } : {})}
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
            readOnly={streaming || saving || sending || sent}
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
