'use client';

import type { InputHTMLAttributes, ReactNode, Ref } from 'react';
import { useEffect, useId, useImperativeHandle, useRef } from 'react';

import {
  AUTH_ERROR_CLASS,
  AUTH_FLOATING_INPUT_CLASS,
  AUTH_FLOATING_LABEL_CLASS,
  AUTH_HINT_CLASS,
} from './authStyles';

const RESTING_PLACEHOLDER = ' ';

export function AuthField({
  label,
  error,
  hint,
  description,
  trailing,
  ref,
  'aria-describedby': describedByCaller,
  ...input
}: {
  label: string;
  ref?: Ref<HTMLInputElement>;
  error?: ReactNode;
  /** A condition of the input itself, announced beside it rather than as a failure. */
  hint?: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const hintId = `${fieldId}-hint`;
  const descriptionId = `${fieldId}-description`;
  const described = [
    error ? errorId : null,
    hint ? hintId : null,
    description ? descriptionId : null,
    describedByCaller,
  ]
    .filter(Boolean)
    .join(' ');
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement, []);
  const wasErrored = useRef(false);

  // Submitting leaves focus on the button, so the message the field just grew
  // is behind whoever is reading the page rather than in front of them.
  useEffect(() => {
    const errored = Boolean(error);
    if (errored && !wasErrored.current) {
      const active = document.activeElement;
      const alreadyOnAnErroredField =
        active instanceof HTMLInputElement && active.getAttribute('aria-invalid') === 'true';
      if (!alreadyOnAnErroredField && active !== inputRef.current) inputRef.current?.focus();
    }
    wasErrored.current = errored;
  }, [error]);

  return (
    <div>
      <div className="relative">
        <input
          placeholder={RESTING_PLACEHOLDER}
          {...input}
          ref={inputRef}
          id={fieldId}
          className={`${AUTH_FLOATING_INPUT_CLASS}${trailing ? ' pe-12' : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
        />
        <label htmlFor={fieldId} className={AUTH_FLOATING_LABEL_CLASS}>
          {label}
        </label>
        {trailing}
      </div>
      {description ? (
        <p id={descriptionId} className={AUTH_HINT_CLASS}>
          {description}
        </p>
      ) : null}
      {/* The region outlives its text: one mounted together with its content is often not announced. */}
      {hint !== undefined ? (
        <p id={hintId} role="status" className={hint ? AUTH_HINT_CLASS : 'sr-only'}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className={AUTH_ERROR_CLASS}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
