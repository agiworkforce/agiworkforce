'use client';

import { useState } from 'react';
import styles from '@/features/site/entry/entry.module.css';
import { apiErrorMessage } from '@shared/utils/api-error';

interface TrialSummary {
  plan: string;
  endsOn: string;
}

const NOT_CANCELLED = 'Your trial was not cancelled. Please try again.';

/** What the plan is, until when, and what follows it: whole while it converts, turned once cancelled. */
function TrialCourse({ plan, endsOn, cancelled }: TrialSummary & { cancelled: boolean }) {
  return (
    <div className={styles['course']} data-cancelled={cancelled || undefined} aria-hidden="true">
      <span>{plan}</span>
      <i />
      <span>{endsOn}</span>
      <i />
      <span>{cancelled ? 'Free' : plan}</span>
    </div>
  );
}

export function TrialCancelled({ plan, endsOn }: TrialSummary) {
  return (
    <>
      <TrialCourse plan={plan} endsOn={endsOn} cancelled />
      <h1 className="s-h2">Your trial is cancelled.</h1>
      <p className="s-copy">
        You will not be charged. {plan} stays on until {endsOn}, then your account moves to the Free
        plan.
      </p>
    </>
  );
}

export function TrialCancelControls({ token, plan, endsOn }: TrialSummary & { token: string }) {
  const [status, setStatus] = useState<'idle' | 'working' | 'cancelled'>('idle');
  const [error, setError] = useState('');

  async function cancelTrial() {
    setStatus('working');
    setError('');
    try {
      const response = await fetch('/api/trial/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ token }),
      });
      if (response.ok) {
        setStatus('cancelled');
        return;
      }
      setError(apiErrorMessage(await response.json().catch(() => null), NOT_CANCELLED));
    } catch {
      setError('Your trial was not cancelled. Check your connection and try again.');
    }
    setStatus('idle');
  }

  if (status === 'cancelled') return <TrialCancelled plan={plan} endsOn={endsOn} />;

  return (
    <>
      <TrialCourse plan={plan} endsOn={endsOn} cancelled={false} />
      <h1 className="s-h2">Cancel your {plan} trial?</h1>
      <p className="s-copy">
        Your free {plan} trial ends on {endsOn}. Cancel now and you will not be charged. {plan}{' '}
        stays on until then, and your account then moves to the Free plan.
      </p>
      {error ? (
        <p role="alert" className="s-error">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        className="s-btn"
        onClick={cancelTrial}
        disabled={status === 'working'}
        aria-busy={status === 'working'}
      >
        {status === 'working' ? 'Cancelling…' : 'Cancel trial'}
      </button>
    </>
  );
}
