'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { toUserMessage } from '@/lib/user-error-message';
import { requestJson } from '@/shared/utils/request-json';
import type { LastAuditedChange } from '@/lib/server/audit-last-change';
import { killSwitchReleaseConfirmation } from '../lib/kill-switch-phrase';
import { killSwitchConfirmation } from '../lib/operator-actions';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { sendWithStepUp } from './staff-admin-request';

const ENDPOINT = '/api/admin/feature-flags/kill-switches';
const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const FIELD_CLASS =
  'rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';

const SCOPES = ['capability', 'model', 'provider', 'route'] as const;
type Scope = (typeof SCOPES)[number];
const ENGAGED = 'engaged';

const SCOPE_EFFECT: Record<Scope, string> = {
  capability: 'Every account loses this capability on every surface',
  model: 'No request is sent to this model; Auto routes around it',
  provider: 'No request is sent to this provider; Auto routes around it',
  route: 'No request is sent over this route; Auto routes around it',
};

interface ActiveSwitch {
  key: string;
  scope: string;
  subject: string;
  global: boolean;
  versionRules: Array<{ ruleId: string; min: string | null; max: string | null }>;
  lastChange: LastAuditedChange | null;
}

interface RecentSwitch {
  key: string;
  scope: string;
  subject: string;
  lastChange: LastAuditedChange;
}

interface KillSwitchList {
  active: ActiveSwitch[];
  recent: RecentSwitch[];
  capabilities: string[];
}

/** The list as the route answers it, or null when the answer is not that shape. */
function readKillSwitchList(body: unknown): KillSwitchList | null {
  if (typeof body !== 'object' || body === null) return null;
  const { active, recent, capabilities } = body as Partial<KillSwitchList>;
  if (!Array.isArray(active) || !Array.isArray(recent) || !Array.isArray(capabilities)) {
    return null;
  }
  return { active, recent, capabilities };
}

function isScope(value: string): value is Scope {
  return (SCOPES as readonly string[]).includes(value);
}

function changeLine(change: LastAuditedChange | null): string {
  if (!change) return 'No change recorded in this console.';
  const what = change.after[0] === ENGAGED ? 'Switched off' : 'Switched back on';
  return `${what} by ${change.actorLabel ?? 'an unknown operator'} on ${formatDateTime(change.at)}.`;
}

/**
 * Switch a capability, model, provider or route off for everyone, and back on.
 * Switching off asks for a phrase naming the subject, checked by the server.
 */
export default function KillSwitchesPanel() {
  const [list, setList] = useState<KillSwitchList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<Scope>('capability');
  const [subject, setSubject] = useState('');
  const [typed, setTyped] = useState<Record<string, string>>({});
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();

  const load = useCallback(async () => {
    try {
      const read = readKillSwitchList(await requestJson<unknown>(ENDPOINT));
      if (!read) {
        setError('Could not load the kill switches.');
        return;
      }
      setList(read);
      setError(null);
    } catch (e) {
      setError(toUserMessage(e, 'Could not load the kill switches.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const send = useCallback(
    (input: { scope: Scope; subject: string; engaged: boolean; phrase: string }) => {
      const effect = SCOPE_EFFECT[input.scope];
      confirm({
        title: input.engaged ? `Switch off ${input.subject}?` : `Switch ${input.subject} back on?`,
        description: input.engaged
          ? `${effect} until it is switched back on. It applies to the next request on every instance.`
          : `${input.subject} is offered again to every account it covers on the next request.`,
        confirmLabel: input.engaged ? 'Switch off' : 'Switch back on',
        destructive: input.engaged,
        onConfirm: async () => {
          setBusy(true);
          setError(null);
          setNotice(null);
          try {
            await sendWithStepUp(
              withStepUp,
              ENDPOINT,
              'POST',
              {
                scope: input.scope,
                subject: input.subject,
                engaged: input.engaged,
                confirm: input.phrase.trim(),
              },
              `${input.scope}:${input.subject}`,
              'The switch did not change.',
            );
            setNotice(
              input.engaged ? `${input.subject} is switched off.` : `${input.subject} is back on.`,
            );
            setTyped({});
            setSubject('');
            await load();
          } catch (e) {
            if (!isStepUpCancelled(e)) setError(toUserMessage(e, 'The switch did not change.'));
          } finally {
            setBusy(false);
          }
        },
      });
    },
    [confirm, load, withStepUp],
  );

  // Other flags read off too (a lever set off, a closed gate); they have their own controls.
  const active = list?.active.filter((entry) => isScope(entry.scope)) ?? [];
  const trimmedSubject = subject.trim();
  const engagePhrase = killSwitchConfirmation(trimmedSubject);
  const engageTyped = typed['__engage'] ?? '';

  return (
    <section aria-label="Kill switches" className="flex flex-col gap-4">
      <div>
        <h2 className="text-h5">Kill switches</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Switch a capability, model, provider or route off for everyone, and back on.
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
      {list === null && !error ? <Spinner /> : null}

      <form
        className={`${CARD_CLASS} flex flex-col gap-3`}
        onSubmit={(event) => {
          event.preventDefault();
          send({ scope, subject: trimmedSubject, engaged: true, phrase: engageTyped });
        }}
      >
        <p className="text-base font-medium">Switch something off</p>
        <div className="flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            What
            <select
              value={scope}
              onChange={(event) => {
                if (isScope(event.target.value)) setScope(event.target.value);
                setSubject('');
              }}
              className={FIELD_CLASS}
            >
              {SCOPES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label htmlFor="kill-switch-subject" className="text-sm text-muted-foreground">
              {scope === 'capability' ? 'Capability' : `The ${scope} id from the catalog`}
            </label>
            {scope === 'capability' ? (
              <select
                id="kill-switch-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                className={FIELD_CLASS}
              >
                <option value="">Choose a capability</option>
                {(list?.capabilities ?? []).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="kill-switch-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                autoComplete="off"
                className={FIELD_CLASS}
              />
            )}
          </div>
        </div>
        {trimmedSubject ? (
          <label className="flex flex-col gap-1 text-sm text-muted-foreground">
            Type {engagePhrase} to confirm
            <input
              value={engageTyped}
              onChange={(event) => setTyped((prev) => ({ ...prev, __engage: event.target.value }))}
              placeholder={engagePhrase}
              autoComplete="off"
              className={`${FIELD_CLASS} max-w-sm`}
            />
          </label>
        ) : null}
        <button
          type="submit"
          disabled={busy || !trimmedSubject || engageTyped.trim() !== engagePhrase}
          className={`${DESTRUCTIVE_CLASS} self-start`}
        >
          Switch off
        </button>
      </form>

      {list ? (
        <div className={CARD_CLASS}>
          <p className="text-base font-medium">Switched off now</p>
          {active.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Nothing is switched off.</p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-border">
              {active.map((entry) => (
                <li
                  key={entry.key}
                  role="group"
                  aria-label={`${entry.scope} ${entry.subject}`}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {entry.subject}{' '}
                      <span className="text-muted-foreground">
                        · {entry.scope} · {entry.global ? 'for everyone' : 'for some builds'}
                      </span>
                    </p>
                    <p className="text-sm text-muted-foreground">{changeLine(entry.lastChange)}</p>
                  </div>
                  {entry.global && isScope(entry.scope) ? (
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                        Type {killSwitchReleaseConfirmation(entry.subject)} to switch back on
                        <input
                          value={typed[`${entry.key}:on`] ?? ''}
                          onChange={(event) =>
                            setTyped((prev) => ({
                              ...prev,
                              [`${entry.key}:on`]: event.target.value,
                            }))
                          }
                          placeholder={killSwitchReleaseConfirmation(entry.subject)}
                          autoComplete="off"
                          className={FIELD_CLASS}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={
                          busy ||
                          (typed[`${entry.key}:on`] ?? '').trim() !==
                            killSwitchReleaseConfirmation(entry.subject)
                        }
                        onClick={() =>
                          isScope(entry.scope) &&
                          send({
                            scope: entry.scope,
                            subject: entry.subject,
                            engaged: false,
                            phrase: typed[`${entry.key}:on`] ?? '',
                          })
                        }
                        className={ACTION_CLASS}
                      >
                        Switch back on
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {list && list.recent.length > 0 ? (
        <div className={CARD_CLASS}>
          <p className="text-base font-medium">Recent changes</p>
          <ul className="mt-2 flex flex-col divide-y divide-border">
            {list.recent.map((entry) => {
              const restore = entry.lastChange.before[0];
              const reengage = restore === ENGAGED;
              const phrase = reengage
                ? killSwitchConfirmation(entry.subject)
                : killSwitchReleaseConfirmation(entry.subject);
              const rowTyped = typed[entry.key] ?? '';
              const stillActive = list.active.some((active) => active.key === entry.key);
              const canRollBack =
                isScope(entry.scope) && restore !== undefined && reengage !== stillActive;
              return (
                <li
                  key={entry.key}
                  role="group"
                  aria-label={`Recent ${entry.scope} ${entry.subject}`}
                  className="flex flex-col gap-2 py-3"
                >
                  <p className="text-sm">
                    {entry.subject} <span className="text-muted-foreground">· {entry.scope}</span>
                  </p>
                  <p className="text-sm text-muted-foreground">{changeLine(entry.lastChange)}</p>
                  {canRollBack ? (
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                        Type {phrase} to roll back
                        <input
                          value={rowTyped}
                          onChange={(event) =>
                            setTyped((prev) => ({ ...prev, [entry.key]: event.target.value }))
                          }
                          placeholder={phrase}
                          autoComplete="off"
                          className={FIELD_CLASS}
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busy || rowTyped.trim() !== phrase}
                        onClick={() =>
                          isScope(entry.scope) &&
                          send({
                            scope: entry.scope,
                            subject: entry.subject,
                            engaged: reengage,
                            phrase: rowTyped,
                          })
                        }
                        className={reengage ? DESTRUCTIVE_CLASS : ACTION_CLASS}
                      >
                        {reengage ? 'Roll back: switch off again' : 'Roll back: switch back on'}
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
