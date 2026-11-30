'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import type { FreeProgramSettings, FreeProgramView } from '@/lib/early-access/free-program-admin';
import {
  FREE_USAGE_FEATURES,
  type FreeUsageFeature,
} from '@/lib/early-access/free-usage-constants';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { adminMutate } from './admin-mutate';

const ENDPOINT = '/api/admin/free-program';
const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const FIELD_CLASS =
  'rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';

function describeSettings(settings: Partial<FreeProgramSettings>): string {
  const parts: string[] = [];
  if (settings.cohortEnabled !== undefined)
    parts.push(settings.cohortEnabled ? 'cohort open' : 'cohort closed');
  if (settings.cohortMaxAccounts !== undefined)
    parts.push(`at most ${settings.cohortMaxAccounts} accounts`);
  if (settings.cohortEndsAt !== undefined)
    parts.push(`ends ${formatDateTime(settings.cohortEndsAt)}`);
  if (settings.disabledProviders !== undefined)
    parts.push(`providers off: ${settings.disabledProviders.join(', ') || 'none'}`);
  if (settings.disabledFeatures !== undefined)
    parts.push(`features off: ${settings.disabledFeatures.join(', ') || 'none'}`);
  return parts.join(' · ');
}

/** The early-access Free cohort: who gets in, until when, and what Free usage may reach. */
export default function FreeProgramPanel() {
  const [program, setProgram] = useState<FreeProgramView | null>(null);
  const [draft, setDraft] = useState<FreeProgramSettings | null>(null);
  const [providers, setProviders] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirmAction();

  const show = useCallback((view: FreeProgramView) => {
    setProgram(view);
    setDraft(view.settings);
    setProviders(view.settings.disabledProviders.join(', '));
  }, []);

  const load = useCallback(async () => {
    try {
      show((await requestJson<{ program: FreeProgramView }>(ENDPOINT)).program);
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the Free program.'));
    }
  }, [show]);

  useEffect(() => {
    void load();
  }, [load]);

  const send = (body: unknown, title: string, description: string, label: string) =>
    confirm({
      title,
      description: `${description} Admission reads this on the next Free request.`,
      confirmLabel: label,
      destructive: true,
      onConfirm: async () => {
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          show((await adminMutate<{ program: FreeProgramView }>(ENDPOINT, 'POST', body)).program);
          setNotice('The Free program is updated.');
        } catch (e) {
          setError(toUserMessage(e, 'The Free program did not change.'));
        } finally {
          setBusy(false);
        }
      },
    });

  const proposed: FreeProgramSettings | null = draft
    ? {
        ...draft,
        disabledProviders: providers
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
      }
    : null;

  const toggleFeature = (feature: FreeUsageFeature) =>
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            disabledFeatures: prev.disabledFeatures.includes(feature)
              ? prev.disabledFeatures.filter((value) => value !== feature)
              : [...prev.disabledFeatures, feature],
          }
        : prev,
    );

  return (
    <section aria-label="Free program" className={CARD_CLASS}>
      <h2 className="text-h5">Free program</h2>
      {dialog}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
      {program === null && !error ? <Spinner /> : null}
      {program && draft && proposed ? (
        <div className="mt-3 flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            {describeSettings(program.settings)} · {program.cohortMembers} in the cohort · outside
            the cohort: {program.outsideCohortMode ?? 'waitlist only, pending the owner'}
          </p>
          <p className="text-sm text-muted-foreground">
            {program.lastChange
              ? `Changed by ${program.lastChange.actorId ?? 'an unknown operator'} on ${formatDateTime(program.lastChange.at)}${program.lastChange.status === 'rolled_back' ? ' (a rollback)' : ''}.`
              : 'Never changed in this console.'}
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.cohortEnabled}
              onChange={(event) => setDraft({ ...draft, cohortEnabled: event.target.checked })}
            />
            Cohort open to new accounts
          </label>
          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Cohort size
              <input
                type="number"
                min={0}
                value={draft.cohortMaxAccounts}
                onChange={(event) =>
                  setDraft({ ...draft, cohortMaxAccounts: Number(event.target.value) })
                }
                className={`${FIELD_CLASS} w-32`}
              />
            </label>
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Cohort ends, UTC
              <input
                type="datetime-local"
                value={draft.cohortEndsAt.slice(0, 16)}
                onChange={(event) =>
                  event.target.value &&
                  setDraft({
                    ...draft,
                    cohortEndsAt: new Date(`${event.target.value}:00Z`).toISOString(),
                  })
                }
                className={FIELD_CLASS}
              />
            </label>
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted-foreground">
              Providers Free may not use, comma separated
              <input
                value={providers}
                onChange={(event) => setProviders(event.target.value)}
                autoComplete="off"
                className={FIELD_CLASS}
              />
            </label>
          </div>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="mb-1 text-sm text-muted-foreground">
              Free features switched off
            </legend>
            {FREE_USAGE_FEATURES.map((feature) => (
              <label key={feature} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.disabledFeatures.includes(feature)}
                  onChange={() => toggleFeature(feature)}
                />
                {feature}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                send(
                  { action: 'set', settings: proposed },
                  'Change the Free program?',
                  `New setting: ${describeSettings(proposed)}. Closing the cohort or switching a provider or feature off refuses Free requests that reach it.`,
                  'Save',
                )
              }
              className={DESTRUCTIVE_CLASS}
            >
              Save
            </button>
            {program.rollback ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  send(
                    { action: 'rollback' },
                    'Roll the Free program back?',
                    `Restores ${describeSettings(program.rollback ?? {})}.`,
                    'Roll back',
                  )
                }
                className={ACTION_CLASS}
              >
                Roll back the last change
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
