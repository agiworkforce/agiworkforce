import type { InputHTMLAttributes, ReactNode } from 'react';
import { useId } from 'react';

import { AUTH_ERROR_CLASS, AUTH_INPUT_CLASS, AUTH_LABEL_CLASS } from './authStyles';

const RESTING_PLACEHOLDER = ' ';

export function AuthField({
  label,
  error,
  trailing,
  ...input
}: {
  label: string;
  error?: ReactNode;
  trailing?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  const fieldId = useId();
  const errorId = `${fieldId}-error`;

  return (
    <div>
      <div className="relative">
        <input
          placeholder={RESTING_PLACEHOLDER}
          {...input}
          id={fieldId}
          className={`${AUTH_INPUT_CLASS}${trailing ? ' pe-12' : ''}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        <label htmlFor={fieldId} className={AUTH_LABEL_CLASS}>
          {label}
        </label>
        {trailing}
      </div>
      {error ? (
        <p id={errorId} role="alert" className={AUTH_ERROR_CLASS}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
