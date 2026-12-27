'use client';

import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Label,
} from '@agiworkforce/ui';
import { Camera, ImagePlus, MessageSquareText, X } from '@agiworkforce/icons';
import {
  FEEDBACK_REPORT_MESSAGE_MAX,
  type FeedbackReportType,
} from '@agiworkforce/cloud-contracts';
import { createDraftIdentity } from '@agiworkforce/utils/draft-identity';
import { takeRequestedFeedbackKind } from '@/lib/feedback/open-report';
import { startFeedbackOutbox } from '@/lib/feedback/outbox';
import { encodePicture, fitPicture } from '@/lib/feedback/picture';
import { FEEDBACK_SEND_FAILED, submitReport, type SubmitResult } from '@/lib/feedback/submit';
import { useDesktopHost } from '@/features/desktop-host/lib/host';
import { toUserMessage } from '@/lib/user-error-message';
import { AGI_WORK_FEEDBACK_LABEL, TASK_LABEL } from '../../lib/agi-work';
import { SavedFeedbackNotice, UnsentFeedbackReports } from './UnsentFeedbackReports';
import { translateUi } from '@agiworkforce/ui/translate';

type FeedbackKind = FeedbackReportType;
type SubmitState = { state: 'idle' } | { state: 'submitting' } | SubmitResult;
type FeedbackVariant = 'general' | 'safety-appeal' | 'task';

const FEEDBACK_KINDS: Array<{ value: FeedbackKind; label: string }> = [
  { value: 'general', label: 'General feedback' },
  { value: 'bug', label: 'Something is broken' },
  { value: 'feature', label: 'Feature request' },
];

interface ComposerFeedbackDialogProps {
  conversationId?: string | null;
  messageId?: string | null;
  runId?: string | null;
  finishReason?: 'refusal' | 'content_filter' | null;
  variant?: FeedbackVariant;
  triggerClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}

const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
const SCREENSHOT_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const CAPTURE_SETTLE_MS = 350;
// A notice, not consent: the switch starts on, so the line says what is sent
// and that turning it off is how to leave it out.
const DIAGNOSTICS_NOTICE =
  'Attach diagnostics: your build, platform, language, time zone, window size and the last few errors this browser recorded. On unless you turn it off.';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the image'));
    reader.readAsDataURL(file);
  });
}

async function captureScreenToDataUrl(): Promise<string> {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    await new Promise((resolve) => window.setTimeout(resolve, CAPTURE_SETTLE_MS));
    return encodePicture(video, video.videoWidth, video.videoHeight);
  } finally {
    for (const track of stream.getTracks()) track.stop();
  }
}

export function ComposerFeedbackDialog({
  conversationId,
  messageId,
  runId,
  finishReason,
  variant = 'general',
  triggerClassName,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
}: ComposerFeedbackDialogProps) {
  const detailsId = useId();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (next: boolean) => {
    setUncontrolledOpen(next);
    onOpenChange?.(next);
  };
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [captureState, setCaptureState] = useState<'idle' | 'capturing'>('idle');
  const canCaptureScreen =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  const [kind, setKind] = useState<FeedbackKind>('general');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [message, setMessage] = useState('');
  const [submission, setSubmission] = useState<SubmitState>({ state: 'idle' });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [identity] = useState(() => createDraftIdentity(() => crypto.randomUUID()));
  const sendingRef = useRef(false);
  const onDesktop = useDesktopHost() !== null;
  const isSubmitting = submission.state === 'submitting';
  const isSafetyAppeal = variant === 'safety-appeal';
  const isTaskFeedback = variant === 'task';
  const isBugReport = variant === 'general' && kind === 'bug';

  useEffect(() => startFeedbackOutbox(), []);

  useEffect(() => {
    const asked = open && variant === 'general' ? takeRequestedFeedbackKind() : null;
    if (asked) setKind(asked);
  }, [open, variant]);

  // What became of a report that was still being sent when the form was closed is shown the next
  // time it opens, and until then the form cannot send it a second time.
  const [wasOpen, setWasOpen] = useState(open);
  const [closedWhileSending, setClosedWhileSending] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) {
      setClosedWhileSending(isSubmitting);
    } else if (!isSubmitting && !closedWhileSending) {
      setSubmission({ state: 'idle' });
      setErrorMessage(null);
    }
  }

  const attachFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!SCREENSHOT_TYPES.includes(file.type)) {
      setErrorMessage('Attach a PNG, JPEG or WebP image.');
      return;
    }
    if (file.size > MAX_SCREENSHOT_BYTES) {
      setErrorMessage('Screenshots are limited to 4 MiB.');
      return;
    }
    try {
      setScreenshot(await fitPicture(await readFileAsDataUrl(file)));
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(toUserMessage(error, 'Could not read the image.'));
    }
  };

  const captureScreen = async () => {
    if (captureState === 'capturing') return;
    setCaptureState('capturing');
    try {
      setScreenshot(await captureScreenToDataUrl());
      setErrorMessage(null);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) {
        setErrorMessage(toUserMessage(error, 'Could not capture the screen.'));
      }
    } finally {
      setCaptureState('idle');
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedMessage = message.trim();
    const submittedScreenshot = isSafetyAppeal ? null : screenshot;
    if (!trimmedMessage || sendingRef.current || captureState === 'capturing') return;

    sendingRef.current = true;
    setSubmission({ state: 'submitting' });
    setErrorMessage(null);

    let result: SubmitResult;
    try {
      result = await submitReport({
        identity: identity.identify(trimmedMessage, submittedScreenshot, kind),
        label: isSafetyAppeal
          ? 'Incorrect safety refusal'
          : isTaskFeedback
            ? TASK_LABEL
            : (FEEDBACK_KINDS.find((option) => option.value === kind)?.label ?? 'Feedback'),
        ...(isSafetyAppeal ? {} : { type: kind }),
        message: trimmedMessage,
        screenshot: submittedScreenshot,
        conversationId,
        withDiagnostics: isBugReport && includeDiagnostics,
        facts: {
          ...(isSafetyAppeal ? { feedback_context: 'safety_refusal' } : {}),
          ...(isTaskFeedback ? { feedback_context: 'task_feedback' } : {}),
          ...(isTaskFeedback && runId ? { run_id: runId } : {}),
          ...((isSafetyAppeal || isTaskFeedback) && messageId ? { message_id: messageId } : {}),
          ...(isSafetyAppeal && finishReason ? { finish_reason: finishReason } : {}),
        },
      });
    } catch (error) {
      result = { state: 'failed', message: toUserMessage(error, FEEDBACK_SEND_FAILED) };
    } finally {
      sendingRef.current = false;
    }

    setSubmission(result);
    if (result.state === 'failed') {
      setErrorMessage(result.message);
      return;
    }
    identity.settle();
    setMessage((current) => (current.trim() === trimmedMessage ? '' : current));
    setScreenshot((current) => (current === submittedScreenshot ? null : current));
  };

  return (
    <>
      {hideTrigger ? null : isTaskFeedback ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={AGI_WORK_FEEDBACK_LABEL}
          title={AGI_WORK_FEEDBACK_LABEL}
          className={triggerClassName}
        >
          <MessageSquareText className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          data-inline-link="true"
          className="underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isSafetyAppeal ? 'Report issue' : 'Feedback'}
        </button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="w-[min(94vw,30rem)] border-border bg-background sm:rounded-2xl"
          closeLabel="Close feedback dialog"
        >
          <DialogHeader>
            <DialogTitle>
              {isSafetyAppeal
                ? 'Report an incorrect refusal'
                : isTaskFeedback
                  ? AGI_WORK_FEEDBACK_LABEL
                  : 'Share feedback'}
            </DialogTitle>
            <DialogDescription>
              {isSafetyAppeal
                ? 'Tell us why this request should have been allowed. Your report helps us improve safety decisions.'
                : isTaskFeedback
                  ? 'Tell us how this task went, what it got right, and where it went wrong.'
                  : 'Tell us what worked, what did not, or what you would like AGI to do next.'}
            </DialogDescription>
          </DialogHeader>

          {submission.state === 'sent' || submission.state === 'saved' ? (
            <div className="space-y-4 py-2">
              {submission.state === 'saved' ? (
                <SavedFeedbackNotice {...submission} />
              ) : (
                <>
                  <p role="status" className="text-sm text-foreground">
                    {isSafetyAppeal
                      ? 'Thanks, your report was recorded.'
                      : 'Thanks, your feedback was sent.'}
                  </p>
                  {submission.screenshotLost ? (
                    <p role="status" className="text-sm text-muted-foreground">
                      Your note was sent, but your screenshot could not be stored and was not
                      attached.
                    </p>
                  ) : null}
                </>
              )}
              <div className="flex justify-end">
                <Button type="button" onClick={() => setOpen(false)}>
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <form className="space-y-4" onSubmit={(event) => void handleSubmit(event)}>
              {variant === 'general' ? <UnsentFeedbackReports /> : null}
              <fieldset disabled={isSubmitting} className="min-w-0 space-y-4">
                {!isSafetyAppeal ? (
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium text-foreground">
                      Feedback type
                    </legend>
                    <div className="flex flex-wrap gap-2">
                      {FEEDBACK_KINDS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={kind === option.value}
                          onClick={() => setKind(option.value)}
                          className={
                            kind === option.value
                              ? 'whitespace-nowrap rounded-lg border border-border bg-muted px-3 py-2 text-start text-xs font-medium text-foreground'
                              : 'whitespace-nowrap rounded-lg border border-border bg-card px-3 py-2 text-start text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'
                          }
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                ) : null}

                {isSafetyAppeal ? (
                  <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                    We attach only technical identifiers for this refusal. Your prompt and response
                    are not included.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium text-foreground">Screenshot</span>
                    {screenshot ? (
                      <div className="relative overflow-hidden rounded-xl border border-border">
                        <img
                          src={screenshot}
                          alt="Screenshot attached to this feedback"
                          className="block max-h-48 w-full object-cover object-top"
                        />
                        <button
                          type="button"
                          onClick={() => setScreenshot(null)}
                          aria-label={translateUi(
                            'chat',
                            'composer.box.removeScreenshot',
                            'Remove screenshot',
                          )}
                          className="absolute end-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border border-border bg-background text-foreground"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {canCaptureScreen ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => void captureScreen()}
                            isLoading={captureState === 'capturing'}
                          >
                            <Camera className="h-4 w-4" aria-hidden="true" />
                            Capture screen
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <ImagePlus className="h-4 w-4" aria-hidden="true" />
                          Upload image
                        </Button>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept={SCREENSHOT_TYPES.join(',')}
                          className="sr-only"
                          onChange={(event) => void attachFile(event)}
                        />
                      </div>
                    )}
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Optional. A screenshot goes to the AGI team with your note; blur anything
                      private first.
                    </p>
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <Label htmlFor={detailsId}>Details</Label>
                  <textarea
                    id={detailsId}
                    value={message}
                    onChange={(event) => {
                      setMessage(event.target.value);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    required
                    maxLength={FEEDBACK_REPORT_MESSAGE_MAX}
                    rows={6}
                    autoFocus
                    placeholder={
                      isSafetyAppeal
                        ? 'Explain why this request was appropriate and what response you expected.'
                        : 'What happened, what did you expect, or what should we build?'
                    }
                    className="w-full resize-y rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"
                  />
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {isSafetyAppeal
                      ? 'We include your app version, browser type, current AGI page, refusal identifiers and, when a conversation is open, its ID. Conversation content is not attached.'
                      : isTaskFeedback
                        ? "We include your app version, browser type, current AGI page, this task run's identifiers and, when a conversation is open, its ID. Your prompt and conversation content are not attached."
                        : 'We include your app version, browser type, current AGI page and, when a conversation is open, its ID. Your prompt and conversation content are not attached.'}
                    {onDesktop
                      ? ' In the desktop app we also include your operating system, its version and your processor type.'
                      : null}
                  </p>
                </div>

                {isBugReport ? (
                  <label className="flex items-start gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={includeDiagnostics}
                      onChange={(event) => setIncludeDiagnostics(event.target.checked)}
                    />
                    <span>{DIAGNOSTICS_NOTICE}</span>
                  </label>
                ) : null}

                {errorMessage ? (
                  <p role="alert" className="text-sm text-danger">
                    {errorMessage}
                  </p>
                ) : null}
              </fieldset>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={!message.trim() || isSubmitting || captureState === 'capturing'}
                  isLoading={isSubmitting}
                >
                  {isSafetyAppeal ? 'Submit report' : 'Send feedback'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
