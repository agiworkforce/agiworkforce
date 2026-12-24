'use client';

import Link from 'next/link';
import { useId } from 'react';

import { CANONICAL_POLICY_ROUTES, POLICY_LAST_UPDATED } from '@/lib/legal-constants';
import type { ConsentDecision, ConsentPurpose } from '@/lib/consent-purposes';

/** How each part looks. A page brings its own; the enterprise dialog uses these. */
const DIALOG_CLASSES = {
  fieldset: 'agi-ds-fieldset',
  legend: 'agi-ds-fieldset-legend',
  item: 'agi-ds-consent-item',
  label: 'agi-ds-consent-item-label',
  box: 'agi-ds-checkbox',
  optionality: 'agi-ds-consent-optionality',
  description: 'agi-ds-consent-item-description',
  notice: 'agi-ds-consent-notice',
  link: 'agi-ds-link',
} as const;

export type ConsentClasses = Partial<Record<keyof typeof DIALOG_CLASSES, string | undefined>>;

export function ConsentCheckboxes({
  purposes,
  value,
  onChange,
  disabled = false,
  classes = DIALOG_CLASSES,
}: {
  purposes: readonly ConsentPurpose[];
  value: readonly string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  classes?: ConsentClasses;
}) {
  const groupId = useId();

  const toggle = (id: string, checked: boolean) => {
    const next = checked ? [...value, id] : value.filter((existing) => existing !== id);
    onChange(next);
  };

  return (
    <fieldset className={classes.fieldset} aria-describedby={`${groupId}-notice`}>
      <legend className={classes.legend}>What you are agreeing to</legend>

      {purposes.map((purpose) => {
        const inputId = `${groupId}-${purpose.id}`;
        return (
          <div key={purpose.id} className={classes.item}>
            <label htmlFor={inputId} className={classes.label}>
              {/* `.agi-ds-checkbox` is a 16x16 box with no hit-area
                  expansion, under the 24x24 target minimum. The wrapping
                  `<label>` already extends the click target sideways across
                  the text, but a single-line purpose renders under 24px
                  tall. Extending via a wrapper span's pseudo-element (rather
                  than one on the input itself, which has inconsistent
                  cross-browser support for generated content on form
                  controls) keeps the drawn checkbox the same size. */}
              <span className="relative inline-flex shrink-0 before:absolute before:-inset-2 before:content-['']">
                <input
                  id={inputId}
                  type="checkbox"
                  name={`consent-${purpose.id}`}
                  checked={value.includes(purpose.id)}
                  disabled={disabled}
                  onChange={(event) => toggle(purpose.id, event.target.checked)}
                  className={classes.box}
                />
              </span>
              <span>
                {purpose.label}{' '}
                <span className={classes.optionality}>
                  {purpose.necessaryForRequest ? '(required for this request)' : '(optional)'}
                </span>
              </span>
            </label>
            <p className={classes.description}>{purpose.description}</p>
          </div>
        );
      })}

      <p id={`${groupId}-notice`} className={classes.notice}>
        Read what we collect and why in the{' '}
        <Link
          href={CANONICAL_POLICY_ROUTES.privacy}
          target="_blank"
          rel="noopener noreferrer"
          className={classes.link}
        >
          privacy notice
        </Link>{' '}
        (revision {POLICY_LAST_UPDATED.privacy}), including the India-specific notice at{' '}
        <Link
          href="/privacy/india"
          target="_blank"
          rel="noopener noreferrer"
          className={classes.link}
        >
          /privacy/india
        </Link>
        . You can withdraw any of these at{' '}
        <Link
          href="/privacy/requests"
          target="_blank"
          rel="noopener noreferrer"
          className={classes.link}
        >
          /privacy/requests
        </Link>{' '}
        without losing access to anything you did not withdraw.
      </p>
    </fieldset>
  );
}

export function toConsentDecisions(
  purposes: readonly ConsentPurpose[],
  ticked: readonly string[],
): ConsentDecision[] {
  return purposes.map((purpose) => ({
    purpose: purpose.id,
    granted: ticked.includes(purpose.id),
  }));
}

export function missingRequiredConsents(
  purposes: readonly ConsentPurpose[],
  ticked: readonly string[],
): ConsentPurpose[] {
  return purposes.filter((purpose) => purpose.necessaryForRequest && !ticked.includes(purpose.id));
}
