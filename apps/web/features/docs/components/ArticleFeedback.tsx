'use client';

import { useId, useState, type FormEvent } from 'react';
import { Button, Textarea } from '@agiworkforce/ui';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { createDraftIdentity, type ReportIdentity } from '@agiworkforce/utils/draft-identity';
import { describeReportingClient } from '@/lib/feedback/reporting-client';
import { postFeedback } from '@/lib/feedback/post';

type Rating = 'up' | 'down';
type SendState = 'idle' | 'sending' | 'sent' | 'failed';

const COMMENT_MAX_CHARS = 2_000;
const SUBJECT_TITLE_MAX_CHARS = 120;
const SEND_FAILED = 'Could not send your feedback. Try again.';

const newDraftIdentity = () => createDraftIdentity(() => crypto.randomUUID());

const RATING_LABELS: Readonly<Record<Rating, string>> = {
  up: 'Helpful',
  down: 'Not helpful',
};

interface ArticleFeedbackProps {
  articleId: string;
  articleTitle: string;
  path: string;
}

async function sendArticleFeedback(
  identity: ReportIdentity,
  body: { subject: string; message: string; path: string; rating?: Rating },
): Promise<void> {
  const origin = await describeReportingClient();
  const response = await postFeedback({
    report_id: identity.reportId,
    occurred_at: identity.occurredAt,
    subject: body.subject,
    message: body.message,
    metadata: {
      source: origin.source,
      platform: origin.platform,
      version: origin.version,
      user_agent: origin.userAgent,
      client: origin.client,
      page_path: body.path,
      feedback_context: 'article_feedback',
      ...(body.rating ? { rating: body.rating } : {}),
    },
  });
  const answer = (await response.json().catch(() => null)) as { success?: unknown } | null;
  if (!response.ok || answer?.success !== true) {
    throw new Error(`Feedback request failed with ${response.status}`);
  }
}

export function ArticleFeedback({ articleId, articleTitle, path }: ArticleFeedbackProps) {
  const headingId = useId();
  const [rating, setRating] = useState<Rating | null>(null);
  const [ratingState, setRatingState] = useState<SendState>('idle');
  const [comment, setComment] = useState('');
  const [commentState, setCommentState] = useState<SendState>('idle');
  const [voteIdentity] = useState(newDraftIdentity);
  const [commentIdentity] = useState(newDraftIdentity);
  const subjectTitle = articleTitle.slice(0, SUBJECT_TITLE_MAX_CHARS);
  const trimmedComment = comment.trim();
  const voted = ratingState === 'sent' && rating !== null;

  async function vote(next: Rating) {
    if (ratingState === 'sending' || voted) return;
    setRatingState('sending');
    try {
      await sendArticleFeedback(voteIdentity.identify(next), {
        subject: `Help article rated ${RATING_LABELS[next].toLowerCase()}: ${subjectTitle}`,
        message: `${RATING_LABELS[next]}: ${articleId}`,
        path,
        rating: next,
      });
      setRating(next);
      setRatingState('sent');
    } catch {
      setRatingState('failed');
    }
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rating || !trimmedComment || commentState === 'sending') return;
    setCommentState('sending');
    try {
      await sendArticleFeedback(commentIdentity.identify(trimmedComment), {
        subject: `Help article comment (${RATING_LABELS[rating].toLowerCase()}): ${subjectTitle}`,
        message: trimmedComment,
        path,
      });
      setCommentState('sent');
      setComment('');
    } catch {
      setCommentState('failed');
    }
  }

  const errorMessage = ratingState === 'failed' || commentState === 'failed' ? SEND_FAILED : null;
  const statusMessage =
    errorMessage ??
    (commentState === 'sent'
      ? 'Thanks, your feedback was sent.'
      : voted
        ? 'Thanks for the feedback.'
        : '');

  return (
    <section className="dx-feedback" aria-labelledby={headingId}>
      <h2 className="dx-feedback-title" id={headingId}>
        Was this article helpful?
      </h2>
      <div className="dx-feedback-votes">
        <Button
          type="button"
          variant="ghost"
          className="dx-action"
          aria-pressed={rating === 'up'}
          disabled={ratingState === 'sending' || voted}
          onClick={() => void vote('up')}
        >
          <ThumbsUp aria-hidden="true" />
          <span>Yes</span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="dx-action"
          aria-pressed={rating === 'down'}
          disabled={ratingState === 'sending' || voted}
          onClick={() => void vote('down')}
        >
          <ThumbsDown aria-hidden="true" />
          <span>No</span>
        </Button>
      </div>
      {voted && commentState !== 'sent' ? (
        <form className="dx-feedback-form" onSubmit={(event) => void submitComment(event)}>
          <Textarea
            className="dx-feedback-input"
            aria-label="Additional feedback"
            placeholder="Additional feedback (optional)"
            maxLength={COMMENT_MAX_CHARS}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
          <Button
            type="submit"
            variant="ghost"
            className="dx-action dx-feedback-submit"
            disabled={!trimmedComment || commentState === 'sending'}
          >
            Submit
          </Button>
        </form>
      ) : null}
      {statusMessage ? (
        <p className="dx-feedback-status" role={errorMessage ? 'alert' : 'status'}>
          {statusMessage}
        </p>
      ) : null}
    </section>
  );
}
