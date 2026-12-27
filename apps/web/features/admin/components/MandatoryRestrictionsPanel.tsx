'use client';

import { OPERATOR_MANDATORY_RESTRICTIONS_PATH } from '@agiworkforce/cloud-contracts';
import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import type { LastAuditedChange } from '@/lib/server/audit-last-change';
import type { MandatorySubjectKind } from '@/lib/feature-flags/mandatory-restrictions';
import { restrictionLiftConfirmation } from '../lib/operator-actions';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { mandatoryRestrictionResource } from '../lib/step-up-resources';
import { sendWithStepUp } from './staff-admin-request';

const ENDPOINT = OPERATOR_MANDATORY_RESTRICTIONS_PATH;
const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const FIELD_CLASS =
  'rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';
const KINDS: readonly MandatorySubjectKind[] = [
  'route',
  'model',
  'developer',
  'operator',
  'gateway',
];

interface Subject {
  kind: MandatorySubjectKind;
  id: string;
  reason: string;
  lastChange: LastAuditedChange | null;
}

function isKind(value: string): value is MandatorySubjectKind {
  return (KINDS as readonly string[]).includes(value);
}

/**
 * Holds on inference that no deploy rollback can reopen: imposing one stops
 * every request to the subject at once; lifting it asks for a typed phrase.
 */
export default function MandatoryRestrictionsPanel() {
  const [subjects, setSubjects] = useState<Subject[] | null>(null);
  const [choices, setChoices] = useState<Partial<Record<MandatorySubjectKind, string[]>>>({});
  const [revision, setRevision] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<MandatorySubjectKind>('model');
  const [id, setId] = useState('');
  const [reason, setReason] = useState('');
  const [liftTyped, setLiftTyped] = useState<Record<string, string>>({});
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

  const load = useCallback(async () => {
    try {
      const { revision, subjects, choices } = await requestJson<
        Partial<{
          revision: number;
          subjects: Subject[];
          choices: Record<MandatorySubjectKind, string[]>;
        }>
      >(ENDPOINT);
      if (revision === undefined || !subjects || !choices) {
        setError('Could not load the mandatory restrictions.');
        return;
      }
      setSubjects(subjects);
      setChoices(choices);
      setRevision(revision);
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the mandatory restrictions.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (work: () => Promise<unknown>, done: string, failed: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await work();
      setNotice(done);
      await load();
    } catch (e) {
      if (!isStepUpCancelled(e)) setError(toUserMessage(e, failed));
    } finally {
      setBusy(false);
    }
  };

  const impose = () =>
    confirm({
      title: `Restrict ${kind} ${id}?`,
      description: `Every model request that would reach ${kind} ${id} is refused from the next request on, for every account, and no deploy rollback reopens it. Lifting it later needs a typed phrase.`,
      confirmLabel: 'Restrict',
      destructive: true,
      onConfirm: () =>
        run(
          async () => {
            await sendWithStepUp(
              withStepUp,
              ENDPOINT,
              'POST',
              { kind, id, reason: reason.trim() },
              mandatoryRestrictionResource(kind, id),
              'The restriction was not imposed.',
            );
            setId('');
            setReason('');
          },
          `${kind} ${id} is restricted.`,
          'The restriction was not imposed.',
        ),
    });

  const lift = (subject: Subject) => {
    const key = `${subject.kind}:${subject.id}`;
    confirm({
      title: `Lift the restriction on ${subject.kind} ${subject.id}?`,
      description: `It was held because: ${subject.reason}. Requests can reach it again on the next request unless the catalog itself still restricts it.`,
      confirmLabel: 'Lift',
      destructive: true,
      onConfirm: () =>
        run(
          () =>
            sendWithStepUp(
              withStepUp,
              ENDPOINT,
              'DELETE',
              {
                kind: subject.kind,
                id: subject.id,
                reason: `Lifted from the founder console: ${subject.reason}`.slice(0, 500),
                confirm: (liftTyped[key] ?? '').trim(),
              },
              mandatoryRestrictionResource(subject.kind, subject.id),
              'The restriction was not lifted.',
            ),
          `${subject.kind} ${subject.id} is no longer restricted by an operator.`,
          'The restriction was not lifted.',
        ),
    });
  };

  return (
    <section aria-label="Mandatory restrictions" className="flex flex-col gap-4">
      <div>
        <h2 className="text-h5">Mandatory restrictions</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Legal, privacy or security holds on a route, model, developer, operator or gateway
          {revision !== null ? ` · revision ${revision}` : ''}. A hold stops model requests only;
          web search is switched off under Kill switches.
        </p>
      </div>
      {dialog}
      {stepUpDialog}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
      {subjects === null && !error ? <Spinner /> : null}
      {subjects ? (
        <div className={CARD_CLASS}>
          {subjects.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing is restricted.</p>
          ) : (
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                {subjects.length} restricted · show each with its reason and lift
              </summary>
              <ul className="mt-2 flex flex-col divide-y divide-border">
                {subjects.map((subject) => {
                  const key = `${subject.kind}:${subject.id}`;
                  const phrase = restrictionLiftConfirmation(subject.kind, subject.id);
                  return (
                    <li key={key} className="flex flex-col gap-2 py-3">
                      <p className="text-sm font-medium">
                        {subject.id} <span className="text-muted-foreground">· {subject.kind}</span>
                      </p>
                      <p className="text-sm text-muted-foreground">{subject.reason}</p>
                      <p className="text-sm text-muted-foreground">
                        {subject.lastChange
                          ? `Changed by ${subject.lastChange.actorLabel ?? 'an unknown operator'} on ${formatDateTime(subject.lastChange.at)} (${subject.lastChange.status ?? 'change'}).`
                          : 'Held by the catalog; no console change recorded.'}
                      </p>
                      <div className="flex flex-wrap items-end gap-2">
                        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                          Type {phrase} to lift
                          <input
                            value={liftTyped[key] ?? ''}
                            onChange={(event) =>
                              setLiftTyped((prev) => ({ ...prev, [key]: event.target.value }))
                            }
                            placeholder={phrase}
                            autoComplete="off"
                            className={FIELD_CLASS}
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busy || (liftTyped[key] ?? '').trim() !== phrase}
                          onClick={() => lift(subject)}
                          className={ACTION_CLASS}
                        >
                          Lift
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
        </div>
      ) : null}
      <form
        className={`${CARD_CLASS} flex flex-col gap-3`}
        onSubmit={(event) => {
          event.preventDefault();
          impose();
        }}
      >
        <p className="text-base font-medium">Restrict a subject</p>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Kind
            <select
              value={kind}
              onChange={(event) => {
                if (isKind(event.target.value)) setKind(event.target.value);
                setId('');
              }}
              className={FIELD_CLASS}
            >
              {KINDS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted-foreground">
            The id from the catalog
            <select
              value={id}
              onChange={(event) => setId(event.target.value)}
              className={`${FIELD_CLASS} min-w-0`}
            >
              <option value="">Choose one</option>
              {(choices[kind] ?? []).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          Reason, recorded with the hold
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            className={FIELD_CLASS}
          />
        </label>
        <button
          type="submit"
          disabled={busy || !id || !reason.trim()}
          className={`${DESTRUCTIVE_CLASS} self-start`}
        >
          Restrict
        </button>
      </form>
    </section>
  );
}
