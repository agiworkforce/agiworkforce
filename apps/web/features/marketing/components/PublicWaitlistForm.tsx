'use client';

import { useId, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import { joinPublicWaitlist } from '@/lib/services/waitlistServiceClient';
import {
  consentPurposesForWaitlistSource,
  isEnterpriseWaitlistSource,
  type WaitlistSource,
} from '@/lib/consent-purposes';
import { NOTIFY_CTA } from '@/lib/surface-status';
import {
  ConsentCheckboxes,
  missingRequiredConsents,
  toConsentDecisions,
} from './ConsentCheckboxes';
import styles from './public-waitlist-form.module.css';

const CONSENT_CLASSES = {
  fieldset: styles['agreement'],
  legend: styles['legend'],
  item: styles['item'],
  box: styles['box'],
  optionality: styles['optional'],
  description: styles['description'],
  notice: styles['notice'],
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ENTERPRISE_ENQUIRY_SUBMIT_LABEL = 'Request a follow-up';

export const WAITLIST_SUBMITTING_LABEL = 'Sending…';

const ENTERPRISE_SUCCESS_MESSAGE =
  "You're on the list. A person will contact you to discuss contract-scoped Enterprise access for your requirements.";

const PLATFORM_AVAILABILITY_SUCCESS_MESSAGE =
  "You're on the list. We'll email you when a platform has a verified installer to download.";

type FormState = 'idle' | 'submitting' | 'success' | 'error';

export function PublicWaitlistForm({
  source = 'website',
  ctaLabel = isEnterpriseWaitlistSource(source)
    ? ENTERPRISE_ENQUIRY_SUBMIT_LABEL
    : NOTIFY_CTA.label,
  successMessage = isEnterpriseWaitlistSource(source)
    ? ENTERPRISE_SUCCESS_MESSAGE
    : PLATFORM_AVAILABILITY_SUCCESS_MESSAGE,
}: {
  source?: WaitlistSource;
  ctaLabel?: string;
  successMessage?: string;
}) {
  const purposes = consentPurposesForWaitlistSource(source);
  const emailId = useId();
  const errorId = useId();
  const [email, setEmail] = useState('');
  const [state, setState] = useState<FormState>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [consented, setConsented] = useState<string[]>([]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state === 'submitting') return;

    const normalized = email.trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      setErrorMsg('Enter a valid email address.');
      setState('error');
      return;
    }

    const missing = missingRequiredConsents(purposes, consented);
    if (missing.length > 0) {
      setErrorMsg('Tick the box agreeing to your email being stored before joining.');
      setState('error');
      return;
    }

    setState('submitting');
    setErrorMsg('');

    const result = await joinPublicWaitlist({
      email: normalized,
      referralSource: source,
      consent: toConsentDecisions(purposes, consented),
      consentSurface: 'web-waitlist-inline',
    });
    if (result.success) {
      setState('success');
      setEmail('');
      setConsented([]);
    } else {
      setErrorMsg(result.error ?? 'Something went wrong. Please try again.');
      setState('error');
    }
  }

  if (state === 'success') {
    return (
      <p className={styles['done']} role="status">
        <Check aria-hidden="true" />
        {successMessage}
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className={styles['form']}>
      <label htmlFor={emailId} className="sr-only">
        Email address
      </label>
      <input
        id={emailId}
        name="email"
        type="email"
        autoComplete="email"
        spellCheck={false}
        required
        placeholder="you@company.com…"
        value={email}
        disabled={state === 'submitting'}
        aria-invalid={state === 'error'}
        aria-describedby={state === 'error' && errorMsg ? errorId : undefined}
        className="s-input"
        onChange={(e) => {
          setEmail(e.target.value);
          if (state === 'error') {
            setState('idle');
            setErrorMsg('');
          }
        }}
      />
      <ConsentCheckboxes
        purposes={purposes}
        classes={CONSENT_CLASSES}
        value={consented}
        disabled={state === 'submitting'}
        onChange={(next) => {
          setConsented(next);
          if (state === 'error') {
            setState('idle');
            setErrorMsg('');
          }
        }}
      />
      <button type="submit" className="s-btn" disabled={state === 'submitting'}>
        {state === 'submitting' ? WAITLIST_SUBMITTING_LABEL : ctaLabel}
      </button>
      {state === 'error' && errorMsg ? (
        <p id={errorId} role="alert" aria-live="polite" className="s-error">
          {errorMsg}
        </p>
      ) : null}
    </form>
  );
}
