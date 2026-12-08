'use client';

import { OPERATOR_FREE_PROGRAM_PATH } from '@agiworkforce/cloud-contracts';
import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import type { FreeProgramView } from '@/lib/early-access/free-program-admin';
import {
  refusesFreeRequests,
  type FreeProgramSettings,
} from '@/lib/early-access/free-program-change';
import {
  FREE_USAGE_FEATURES,
  type FreeUsageFeature,
} from '@/lib/early-access/free-usage-constants';
import { formatDateTime } from '../lib/operator-format';
import { FREE_PROGRAM_PAUSE_PHRASE } from '../lib/operator-actions';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import ReadOnlyNote from './ReadOnlyNote';
import { sendWithStepUp } from './staff-admin-request';

const ENDPOINT = OPERATOR_FREE_PROGRAM_PATH;
const FREE_PROGRAM_TARGET = 'free_program';
const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const FIELD_CLASS =
  'rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';

function describeSettings(settings: Partial<FreeProgramSettings>): string {
  const parts: string[] = [];
  if (settings.cohortEnabled !== undefined)
    parts.push(settings.cohortEnabled ? 'cohort on' : 'cohort paused for every member');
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
export default function FreeProgramPanel({ readOnly = false }: { readOnly?: boolean } = {}) {
  const [program, setProgram] = useState<FreeProgramView | null>(null);
  const [draft, setDraft] = useState<FreeProgramSettings | null>(null);
  const [providers, setProviders] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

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
          const result = await sendWithStepUp<{ program: FreeProgramView }>(
            withStepUp,
            ENDPOINT,
            'POST',
            body,
            FREE_PROGRAM_TARGET,
            'The Free program did not change.',
          );
          show(result.program);
          setTyped('');
          setNotice('The Free program is updated.');
        } catch (e) {
          if (!isStepUpCancelled(e)) setError(toUserMessage(e, 'The Free program did not change.'));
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

  const needsPhrase = program && proposed ? refusesFreeRequests(program.settings, proposed) : false;
  const rollbackNeedsPhrase = program?.rollback
    ? refusesFreeRequests(program.settings, program.rollback)
    : false;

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
      {stepUpDialog}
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
        <fieldset disabled={readOnly} className="mt-3 flex min-w-0 flex-col gap-4 border-0 p-0">
          {readOnly ? <ReadOnlyNote /> : null}
          <p className="text-sm text-muted-foreground">
            {describeSettings(program.settings)} · {program.cohortMembers} in the cohort · outside
            the cohort: {program.outsideCohortMode ?? 'waitlist only, pending the owner'}
          </p>
          <p className="text-sm text-muted-foreground">
            {program.lastChange
              ? `Changed by ${program.lastChange.actorLabel ?? 'an unknown operator'} on ${formatDateTime(program.lastChange.at)}${program.lastChange.status === 'rolled_back' ? ' (a rollback)' : ''}.`
              : 'Never changed in this console.'}
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.cohortEnabled}
              onChange={(event) => setDraft({ ...draft, cohortEnabled: event.target.checked })}
            />
            Early-access cohort on. Off pauses early-access usage for every member, not only new
            accounts.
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
          {needsPhrase || rollbackNeedsPhrase ? (
            <label className="flex flex-col gap-1 text-sm text-muted-foreground">
              Type {FREE_PROGRAM_PAUSE_PHRASE} to confirm
              <input
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                placeholder={FREE_PROGRAM_PAUSE_PHRASE}
                autoComplete="off"
                className={`${FIELD_CLASS} max-w-sm`}
              />
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || (needsPhrase && typed.trim() !== FREE_PROGRAM_PAUSE_PHRASE)}
              onClick={() =>
                send(
                  {
                    action: 'set',
                    settings: proposed,
                    ...(needsPhrase ? { confirm: typed.trim() } : {}),
                  },
                  'Change the Free program?',
                  `New setting: ${describeSettings(proposed)}. ${needsPhrase ? 'Free requests this pauses are refused from the next request, including for cohort members.' : 'A smaller cohort only stops new enrolments; current members keep their access.'}`,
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
                disabled={
                  busy || (rollbackNeedsPhrase && typed.trim() !== FREE_PROGRAM_PAUSE_PHRASE)
                }
                onClick={() =>
                  send(
                    {
                      action: 'rollback',
                      ...(rollbackNeedsPhrase ? { confirm: typed.trim() } : {}),
                    },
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
        </fieldset>
      ) : null}
    </section>
  );
}
