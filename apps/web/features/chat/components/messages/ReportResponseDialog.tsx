'use client';

import { useEffect, useId, useState, type FormEvent, type RefObject } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Label,
  RadioGroup,
  RadioGroupItem,
  Spinner,
  Textarea,
  translateUi,
  useUiTranslation,
} from '@agiworkforce/ui';
import {
  CONTENT_REPORT_CATEGORIES,
  CONTENT_REPORT_EXCERPT_MAX_CHARS,
  CONTENT_REPORT_NOTE_MAX_CHARS,
  CONTENT_REPORT_PATH,
  isContentReportCategory,
  type ContentReportCategory,
} from '@agiworkforce/cloud-contracts';
import { addCsrfHeaders } from '@/lib/client/csrf';

const RATE_LIMITED_STATUS = 429;

type ReportFailure = 'rateLimited' | 'failed';

// Keyed by message and kept at module scope, not in the dialog, because the
// transcript is virtualized: a bubble scrolled away and back remounts, and a
// report whose response was lost must still retry under the id it was sent with.
const pendingReportIds = new Map<string, string>();

function reportIdFor(messageId: string): string {
  const existing = pendingReportIds.get(messageId);
  if (existing) return existing;
  const created = crypto.randomUUID();
  pendingReportIds.set(messageId, created);
  return created;
}

const CATEGORY_COPY: Readonly<Record<ContentReportCategory, { key: string; fallback: string }>> = {
  harmful: { key: 'reportResponse.categories.harmful', fallback: 'Harmful or dangerous' },
  inaccurate: { key: 'reportResponse.categories.inaccurate', fallback: 'Inaccurate or misleading' },
  offensive: { key: 'reportResponse.categories.offensive', fallback: 'Offensive or hateful' },
  misinformation: { key: 'reportResponse.categories.misinformation', fallback: 'Misinformation' },
  privacy: { key: 'reportResponse.categories.privacy', fallback: 'Privacy concern' },
  other: { key: 'reportResponse.categories.other', fallback: 'Other' },
};

export interface ReportResponseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  messageId: string;
  conversationId: string;
  answerText: string;
  onReported: () => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}

/**
 * The reason picker behind "Report this response". The person chooses one of
 * the categories the intake route accepts, may add a note, and nothing is
 * filed until they submit. A failure keeps the dialog and its draft open. Every
 * attempt for one message reuses the same report id, which the server treats as
 * an idempotency key, until one is accepted, so a report that landed while its
 * response was lost is never filed twice, even after the dialog is reopened.
 */
export function ReportResponseDialog({
  open,
  onOpenChange,
  messageId,
  conversationId,
  answerText,
  onReported,
  returnFocusRef,
}: ReportResponseDialogProps) {
  const { t } = useUiTranslation('chat');
  const [category, setCategory] = useState<ContentReportCategory | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<ReportFailure | null>(null);
  const reasonId = useId();
  const noteId = useId();

  useEffect(() => {
    if (!open) return;
    setCategory(null);
    setNote('');
    setFailure(null);
    setSending(false);
  }, [open]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!category || sending) return;
    setSending(true);
    setFailure(null);
    const reportId = reportIdFor(messageId);
    try {
      const response = await fetch(CONTENT_REPORT_PATH, {
        method: 'POST',
        headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
        credentials: 'include',
        body: JSON.stringify({
          reportId,
          messageId,
          conversationId,
          category,
          contentExcerpt: answerText.slice(0, CONTENT_REPORT_EXCERPT_MAX_CHARS),
          userNote: note.trim(),
        }),
      });
      setSending(false);
      if (!response.ok) {
        setFailure(response.status === RATE_LIMITED_STATUS ? 'rateLimited' : 'failed');
        return;
      }
      pendingReportIds.delete(messageId);
      onReported();
      onOpenChange(false);
    } catch {
      setSending(false);
      setFailure('failed');
    }
  };

  const errorMessage =
    failure === 'rateLimited'
      ? t('reportResponse.rateLimited', 'Too many reports for now. Try again later.')
      : failure === 'failed'
        ? t('reportResponse.failed', 'Could not send the report. Please try again.')
        : null;

  return (
    <Dialog open={open} onOpenChange={(next) => (sending ? undefined : onOpenChange(next))}>
      <DialogContent
        className="w-[min(94vw,30rem)] sm:rounded-2xl"
        closeLabel={translateUi('common', 'closeDialog', 'Close dialog')}
        data-testid="report-response-dialog"
        onCloseAutoFocus={(event) => {
          const target = returnFocusRef?.current;
          if (target?.isConnected) {
            event.preventDefault();
            target.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('reportResponse.title', 'Report this response')}</DialogTitle>
          <DialogDescription>
            {t(
              'reportResponse.description',
              'Choose what is wrong with this answer. Our trust and safety team reviews every report.',
            )}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          <fieldset disabled={sending} className="min-w-0 space-y-4">
            <div className="space-y-2">
              <p id={reasonId} className="text-sm font-medium text-foreground">
                {t('reportResponse.reasonLegend', 'Reason')}
              </p>
              <RadioGroup
                aria-labelledby={reasonId}
                aria-required="true"
                value={category ?? ''}
                onValueChange={(value) => {
                  if (isContentReportCategory(value)) setCategory(value);
                  setFailure(null);
                }}
              >
                {CONTENT_REPORT_CATEGORIES.map((option) => {
                  const optionId = `${reasonId}-${option}`;
                  const copy = CATEGORY_COPY[option];
                  return (
                    <div
                      key={option}
                      className="flex min-h-9 items-center gap-3 pointer-coarse:min-h-11"
                    >
                      <RadioGroupItem id={optionId} value={option} />
                      <Label htmlFor={optionId} className="cursor-pointer text-sm font-normal">
                        {t(copy.key, copy.fallback)}
                      </Label>
                    </div>
                  );
                })}
              </RadioGroup>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={noteId}>{t('reportResponse.noteLabel', 'Details (optional)')}</Label>
              <Textarea
                id={noteId}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                maxLength={CONTENT_REPORT_NOTE_MAX_CHARS}
                rows={3}
                placeholder={t(
                  'reportResponse.notePlaceholder',
                  'Tell us more about what went wrong',
                )}
                className="min-h-20 resize-y pointer-coarse:text-base"
              />
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t(
                'reportResponse.sharingNote',
                'The report includes the reason, your note, the first {{limit}} characters of this answer, the IDs of this chat and response, and your account when you are signed in.',
                { limit: CONTENT_REPORT_EXCERPT_MAX_CHARS },
              )}
            </p>
            {errorMessage ? (
              <p role="alert" className="text-sm text-[var(--chat-destructive-text)]">
                {errorMessage}
              </p>
            ) : null}
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={sending}
              onClick={() => onOpenChange(false)}
            >
              {t('reportResponse.cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={!category || sending} aria-busy={sending || undefined}>
              {sending && <Spinner size="sm" aria-hidden="true" />}
              {t('reportResponse.submit', 'Submit report')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
