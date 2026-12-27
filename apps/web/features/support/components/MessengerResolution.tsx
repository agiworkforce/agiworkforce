'use client';

import { useId, useState } from 'react';
import type { SupportFeedbackRequest } from '@agiworkforce/cloud-contracts/support';
import { describeSupportFailure, type SupportResult } from '../lib/conversation-client';
import styles from './Messenger.module.css';

const RATINGS = [
  { value: 1, label: 'Very poor' },
  { value: 2, label: 'Poor' },
  { value: 3, label: 'Okay' },
  { value: 4, label: 'Good' },
  { value: 5, label: 'Excellent' },
] as const;

type Phase = 'ask' | 'rating' | 'thanks' | 'still_wrong';

const ANSWERED_KEY = 'agi.support.resolution-answered.v1';

function answered(promptKey: string): boolean {
  try {
    const raw = window.sessionStorage.getItem(ANSWERED_KEY);
    return raw ? (JSON.parse(raw) as string[]).includes(promptKey) : false;
  } catch {
    return false;
  }
}

function markAnswered(promptKey: string): void {
  try {
    const raw = window.sessionStorage.getItem(ANSWERED_KEY);
    const keys = raw ? (JSON.parse(raw) as string[]) : [];
    window.sessionStorage.setItem(ANSWERED_KEY, JSON.stringify([...keys, promptKey].slice(-50)));
  } catch {
    // Without storage the question may be asked again after a reload.
  }
}

/**
 * "Did this resolve it?" and, once it did, a five-point rating. Each answer is
 * shown as recorded only after the server stored it.
 */
export function MessengerResolution({
  promptKey,
  question,
  closeOnYes,
  askRating,
  onFeedback,
  onClose,
  onNeedPerson,
  onStillWrong,
}: {
  promptKey: string;
  question: string;
  closeOnYes: boolean;
  /** The server takes a rating only for a resolved case, not an assistant-only conversation. */
  askRating: boolean;
  onFeedback: (request: SupportFeedbackRequest) => Promise<SupportResult<unknown>>;
  onClose: (outcome: 'resolved') => Promise<SupportResult<unknown>>;
  onNeedPerson: (() => void) | null;
  /** After "No" on a case support finished: what they write next opens it again. */
  onStillWrong: () => void;
}) {
  const headingId = useId();
  const [phase, setPhase] = useState<Phase | 'hidden'>(() =>
    answered(promptKey) ? 'hidden' : 'ask',
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (
    work: () => Promise<SupportResult<unknown>>,
    next: Phase,
  ): Promise<boolean> => {
    setPending(true);
    setError(null);
    const result = await work();
    setPending(false);
    if (!result.ok) {
      setError(describeSupportFailure(result.failure));
      return false;
    }
    if (next === 'thanks') markAnswered(promptKey);
    setPhase(next);
    return true;
  };

  if (phase === 'hidden') return null;

  if (phase === 'still_wrong') {
    return (
      <p className={styles['systemNote']} role="status">
        Tell us what is still wrong and your case opens again.
      </p>
    );
  }

  if (phase === 'thanks') {
    return (
      <p className={styles['systemNote']} role="status">
        {askRating ? 'Thanks. Your rating helps the support team.' : 'Thanks. Glad that sorted it.'}
      </p>
    );
  }

  return (
    <section className={styles['actionCard']} aria-labelledby={headingId}>
      {phase === 'ask' ? (
        <>
          <h3 id={headingId}>{question}</h3>
          <div className={styles['actionsRow']}>
            <button
              type="button"
              className={styles['secondaryButton']}
              disabled={pending}
              onClick={() => {
                void run(
                  async () => {
                    const recorded = await onFeedback({ kind: 'resolution', helpful: true });
                    if (!recorded.ok || !closeOnYes) return recorded;
                    return onClose('resolved');
                  },
                  askRating ? 'rating' : 'thanks',
                );
              }}
            >
              Yes, it is resolved
            </button>
            <button
              type="button"
              className={styles['secondaryButton']}
              disabled={pending}
              onClick={() => {
                void run(() => onFeedback({ kind: 'resolution', helpful: false }), 'ask').then(
                  (recorded) => {
                    if (!recorded) return;
                    markAnswered(promptKey);
                    if (onNeedPerson) {
                      setPhase('hidden');
                      onNeedPerson();
                    } else {
                      setPhase('still_wrong');
                      onStillWrong();
                    }
                  },
                );
              }}
            >
              {onNeedPerson ? 'No, talk to a person' : 'No'}
            </button>
          </div>
        </>
      ) : (
        <>
          <h3 id={headingId}>How was your support?</h3>
          <div className={styles['actionsRow']} role="group" aria-labelledby={headingId}>
            {RATINGS.map((rating) => (
              <button
                key={rating.value}
                type="button"
                className={styles['secondaryButton']}
                disabled={pending}
                aria-label={`${String(rating.value)} of 5, ${rating.label}`}
                onClick={() => {
                  void run(() => onFeedback({ kind: 'csat', rating: rating.value }), 'thanks');
                }}
              >
                {rating.value}
              </button>
            ))}
          </div>
          <p>1 is very poor, 5 is excellent.</p>
        </>
      )}
      {error ? (
        <p className={styles['errorText']} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
