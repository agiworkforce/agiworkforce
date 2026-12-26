'use client';

import Link from 'next/link';
import { useId, type ReactNode } from 'react';
import { Button, Spinner, cn } from '@agiworkforce/ui';

import { issueHref } from '@/lib/improvement/console/paths';
import { toUserMessage } from '@/lib/user-error-message';

export const FIELD_CLASS =
  'min-h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1.5 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring';

export const LINK_CLASS =
  'rounded-sm underline underline-offset-4 hover:no-underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring';

/** A link that stands on its own line, tall enough to hit; one inside a sentence uses LINK_CLASS. */
export const LONE_LINK_CLASS = `inline-flex min-h-6 items-center self-start text-sm pointer-coarse:min-h-11 ${LINK_CLASS}`;

/** Opens a problem. A link, so it can be shared, opened beside this page and gone back from. */
export function IssueLink({
  issue,
}: {
  issue: { id: string; ref: string; title?: string | null };
}) {
  return (
    <Link
      href={issueHref(issue.id)}
      prefetch={false}
      className={`min-w-0 break-words ${LINK_CLASS}`}
    >
      {issue.title ? `${issue.ref} ${issue.title}` : issue.ref}
    </Link>
  );
}

export function Loading({ what }: { what: string }) {
  return (
    <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
      <Spinner size="sm" /> Loading {what}
    </div>
  );
}

export function LoadError({
  error,
  what,
  onRetry,
}: {
  error: unknown;
  what: string;
  onRetry: () => unknown;
}) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 py-6 text-sm">
      <span>{toUserMessage(error, `${what} could not be loaded.`)}</span>
      <Button type="button" variant="outline" size="sm" onClick={() => void onRetry()}>
        Try again
      </Button>
    </div>
  );
}

/** A refresh that failed while older rows are on screen: they stay, and the person is told. */
export function StaleNotice({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      This could not be refreshed. What you see may be old.
    </p>
  );
}

type Tone = 'plain' | 'danger' | 'warning' | 'good';

const TONE_CLASS: Readonly<Record<Tone, string>> = {
  plain: 'border-border text-muted-foreground',
  danger: 'border-destructive/40 text-destructive-text',
  warning: 'border-warning-fill/50 text-warning-text',
  good: 'border-success-fill/50 text-success-text',
};

export function Mark({ tone = 'plain', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs',
        TONE_CLASS[tone],
      )}
    >
      {children}
    </span>
  );
}

export function severityTone(severity: string): Tone {
  return severity === 'critical' ? 'danger' : severity === 'high' ? 'warning' : 'plain';
}

export function riskTone(risk: string): Tone {
  return risk === 'high' ? 'danger' : risk === 'medium' ? 'warning' : 'plain';
}

/** One choice out of a few, each with how many entries it holds. */
export function Choices<Value extends string>({
  label,
  values,
  labels,
  counts,
  active,
  onSelect,
}: {
  label: string;
  values: readonly Value[];
  labels: Readonly<Record<Value, string>>;
  counts?: Readonly<Record<Value, number>> | undefined;
  active: Value;
  onSelect: (value: Value) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {values.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={active === value}
          onClick={() => onSelect(value)}
          className={cn(
            'min-h-8 rounded-full border px-3 text-xs tabular-nums transition-colors pointer-coarse:min-h-11 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
            active === value
              ? 'border-foreground bg-accent text-accent-foreground'
              : 'border-border text-muted-foreground hover:text-foreground',
          )}
        >
          {counts ? `${labels[value]} ${counts[value].toLocaleString()}` : labels[value]}
        </button>
      ))}
    </div>
  );
}

/** A filter that is off until a value is chosen. */
export function FilterSelect<Value extends string>({
  label,
  any,
  values,
  labels,
  value,
  onChange,
}: {
  label: string;
  any: string;
  values: readonly Value[];
  labels: Readonly<Record<Value, string>>;
  value: Value | undefined;
  onChange: (value: Value | null) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0 flex-1 basis-32">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => onChange((event.target.value || null) as Value | null)}
        className={FIELD_CLASS}
      >
        <option value="">{any}</option>
        {values.map((entry) => (
          <option key={entry} value={entry}>
            {labels[entry]}
          </option>
        ))}
      </select>
    </div>
  );
}

export function LabelledField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {label}
      </label>
      {children(id)}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function ShowMore({
  has,
  loading,
  onMore,
}: {
  has: boolean;
  loading: boolean;
  onMore: () => unknown;
}) {
  if (!has) return null;
  return (
    <div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        isLoading={loading}
        onClick={() => void onMore()}
      >
        Show more
      </Button>
    </div>
  );
}

export interface Fact {
  label: string;
  value: ReactNode;
}

export function Facts({ facts }: { facts: readonly Fact[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
      {facts.map((fact) => (
        <div key={fact.label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{fact.label}</dt>
          <dd className="break-words text-sm tabular-nums">{fact.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Long text a person or a model wrote, kept in its lines and never wider than the page. */
export function Prose({ children }: { children: string }) {
  return <p className="whitespace-pre-wrap break-words text-sm">{children}</p>;
}
