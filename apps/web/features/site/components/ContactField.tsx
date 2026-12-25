'use client';

import Link from 'next/link';
import { useId, useRef, useState, type FormEvent } from 'react';
import {
  missingRequiredConsents,
  toConsentDecisions,
} from '@/features/marketing/components/ConsentCheckboxes';
import { consentPurposesForWaitlistSource } from '@/lib/consent-purposes';
import { CANONICAL_POLICY_ROUTES } from '@/lib/legal-constants';
import { joinPublicWaitlist } from '@/lib/services/waitlistServiceClient';
import styles from './contact-band.module.css';

const SOURCE = 'website';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PURPOSES = consentPurposesForWaitlistSource(SOURCE);

type Step = 'idle' | 'sending' | 'sent';

/**
 * One field that asks a person to write back. What the visitor agrees to appears once they start
 * typing, and nothing is stored until they have agreed to it.
 */
export function ContactField({ action }: { action: string }) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const consent = useRef<HTMLFieldSetElement>(null);
  const [email, setEmail] = useState('');
  const [agreed, setAgreed] = useState<readonly string[]>([]);
  const [step, setStep] = useState<Step>('idle');
  const [problem, setProblem] = useState('');
  const started = email.trim().length > 0;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (step === 'sending') return;
    const address = email.trim().toLowerCase();
    if (!EMAIL.test(address)) {
      setProblem('Enter a valid email address.');
      field.current?.focus();
      return;
    }
    if (missingRequiredConsents(PURPOSES, agreed).length > 0) {
      setProblem('Tick the first box so we can write back.');
      consent.current?.querySelector('input')?.focus();
      return;
    }
    setStep('sending');
    setProblem('');
    const result = await joinPublicWaitlist({
      email: address,
      referralSource: SOURCE,
      consent: toConsentDecisions(PURPOSES, agreed),
      consentSurface: 'web-waitlist-inline',
    });
    if (result.success) {
      setStep('sent');
      return;
    }
    setStep('idle');
    setProblem(result.error ?? 'Something went wrong. Please try again.');
  };

  if (step === 'sent') {
    return (
      <p className={styles['sent']} role="status">
        Thank you. A person will write to <strong>{email.trim()}</strong>.
      </p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className={styles['form']} aria-busy={step === 'sending'}>
      <div className={styles['pill']} data-problem={problem ? '' : undefined}>
        <label htmlFor={`${id}-email`} className="sr-only">
          Email address
        </label>
        <input
          ref={field}
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          spellCheck={false}
          required
          placeholder="Enter your email"
          value={email}
          readOnly={step === 'sending'}
          aria-invalid={Boolean(problem)}
          aria-describedby={problem ? `${id}-problem` : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            setProblem('');
          }}
        />
        <button type="submit" disabled={step === 'sending'}>
          {step === 'sending' ? 'Sending' : action}
        </button>
      </div>
      <p id={`${id}-problem`} role="alert" className={styles['problem']}>
        {problem}
      </p>
      <div className={styles['terms']} data-open={started || undefined} inert={!started}>
        <fieldset ref={consent} disabled={step === 'sending'}>
          <legend className="sr-only">What you are agreeing to</legend>
          {PURPOSES.map((purpose) => (
            <label key={purpose.id} className={styles['agree']}>
              <input
                type="checkbox"
                name={`consent-${purpose.id}`}
                checked={agreed.includes(purpose.id)}
                onChange={(event) => {
                  const ticked = event.target.checked;
                  setAgreed((now) =>
                    ticked ? [...now, purpose.id] : now.filter((one) => one !== purpose.id),
                  );
                  setProblem('');
                }}
              />
              <span>
                {purpose.label}{' '}
                {purpose.necessaryForRequest ? '(required for this request)' : '(optional)'}
              </span>
            </label>
          ))}
          <details className={styles['covers']}>
            <summary>What this covers</summary>
            {PURPOSES.map((purpose) => (
              <p key={purpose.id}>{purpose.description}</p>
            ))}
            <p>
              Read the <Link href={CANONICAL_POLICY_ROUTES.privacy}>privacy notice</Link> and the{' '}
              <Link href="/privacy/india">notice for India</Link>. You can withdraw either choice on
              the <Link href="/privacy/requests">privacy requests page</Link>.
            </p>
          </details>
        </fieldset>
      </div>
    </form>
  );
}
