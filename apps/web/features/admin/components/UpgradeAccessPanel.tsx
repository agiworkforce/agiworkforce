'use client';

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import {
  OPERATOR_UPGRADE_ACCESS_CODES_PATH,
  OPERATOR_UPGRADE_ACCESS_PATH,
  OperatorUpgradeAccessCodeResponseSchema,
  OperatorUpgradeAccessCodesResponseSchema,
  OperatorUpgradeAccessStateSchema,
  UPGRADE_ACCESS_CODE_MAX_LENGTH,
  UPGRADE_ACCESS_CODE_MAX_REDEMPTIONS,
  UPGRADE_ACCESS_CODE_MIN_LENGTH,
  UPGRADE_ACCESS_CODE_NOTE_MAX_LENGTH,
  type OperatorUpgradeAccessCode,
  type OperatorUpgradeAccessCodesResponse,
  type OperatorUpgradeAccessState,
} from '@agiworkforce/cloud-contracts/waitlist';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { toUserMessage } from '@/lib/user-error-message';
import { apiErrorMessage } from '@/shared/utils/api-error';
import { countOf, formatCount, formatDateTime, NONE, NOT_RECORDED } from '../lib/operator-format';
import { upgradeCodeIssueResource } from '../lib/step-up-resources';
import ReadOnlyNote from './ReadOnlyNote';
import { sendWithStepUp } from './staff-admin-request';

const CARD_CLASS = 'rounded-xl border border-border bg-card p-5';
const TABLE_WRAP_CLASS =
  'relative max-w-full min-w-0 overflow-x-auto rounded-xl border border-border';
const FIELD_CLASS =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-border';
const QUIET_BUTTON_CLASS =
  'rounded-md border border-border px-4 py-1.5 text-sm transition-colors hover:border-input disabled:opacity-50';
const PRIMARY_BUTTON_CLASS =
  'rounded-md bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50';

const STATE_UNREADABLE = 'Could not read whether paid upgrades are open.';
const STATE_UNCHANGED = 'Paid upgrade access was not changed.';
const CODES_UNREADABLE = 'Could not load the access codes.';
const CODE_NOT_CREATED = 'The access code was not created.';
const CODE_NOT_DISABLED = 'The access code was not disabled.';
const DEFAULT_MAX_REDEMPTIONS = '1';
const FORCE_OPEN_SETTING = 'AGI_BILLING_WAITLIST_OPEN=1';

async function requestJson(path: string, init: RequestInit, fallback: string): Promise<unknown> {
  const response = await fetch(path, { ...init, cache: 'no-store' });
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body;
  throw new Error(apiErrorMessage(body, fallback));
}

const UPGRADE_ACCESS_TARGET = 'billing_upgrades_open';

function codeStatus(code: OperatorUpgradeAccessCode, nowMs: number): string {
  if (!code.active) return 'Disabled';
  if (code.expiresAt !== null && Date.parse(code.expiresAt) <= nowMs) return 'Expired';
  if (code.redemptions >= code.maxRedemptions) return 'Fully redeemed';
  return 'Active';
}

function LoadingCard({ label }: { label: string }) {
  return (
    <div className={`${CARD_CLASS} flex items-center gap-3`}>
      <Spinner size="sm" />
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  );
}

function UpgradeSwitch({ readOnly = false }: { readOnly?: boolean }) {
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const [state, setState] = useState<OperatorUpgradeAccessState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setState(
        OperatorUpgradeAccessStateSchema.parse(
          await requestJson(OPERATOR_UPGRADE_ACCESS_PATH, {}, STATE_UNREADABLE),
        ),
      );
    } catch (loadError) {
      setError(toUserMessage(loadError, STATE_UNREADABLE));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const change = async (open: boolean) => {
    setBusy(true);
    setError(null);
    try {
      setState(
        OperatorUpgradeAccessStateSchema.parse(
          await sendWithStepUp(
            withStepUp,
            OPERATOR_UPGRADE_ACCESS_PATH,
            'POST',
            { open },
            UPGRADE_ACCESS_TARGET,
            STATE_UNCHANGED,
          ),
        ),
      );
    } catch (changeError) {
      if (!isStepUpCancelled(changeError)) setError(toUserMessage(changeError, STATE_UNCHANGED));
    } finally {
      setBusy(false);
    }
  };

  const askToOpen = () =>
    confirm({
      title: 'Open paid upgrades to everyone?',
      description:
        'Everyone signed in can pay and buy now, without a code or waitlist. Real cards are charged. Takes effect in a few minutes, and you can close it again here.',
      confirmLabel: 'Open paid upgrades',
      destructive: false,
      onConfirm: () => change(true),
    });

  const askToClose = () =>
    confirm({
      title: 'Close paid upgrades?',
      description:
        'New upgrades need an access code again, and others see the waitlist. Current subscribers keep their plan and renewals. Takes effect in a few minutes.',
      confirmLabel: 'Close paid upgrades',
      onConfirm: () => change(false),
    });

  if (state === null) {
    return error ? (
      <p role="alert" className="text-sm text-danger-text">
        {error}
      </p>
    ) : (
      <LoadingCard label="Reading paid upgrade access…" />
    );
  }

  return (
    <div className={CARD_CLASS}>
      {dialog}
      {stepUpDialog}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-muted-foreground">Paid upgrades are</p>
          <p className="mt-1 text-h5" data-testid="upgrade-access-state">
            {state.open ? 'Open to everyone' : 'Behind the waitlist'}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {state.open
              ? 'Any signed-in account can pay, open the billing portal and buy in the mobile stores.'
              : "Only accounts with an access code can buy. Others see the waitlist. Current subscribers aren't affected."}
          </p>
        </div>
        {state.switchOpen ? (
          <button
            type="button"
            className={QUIET_BUTTON_CLASS}
            disabled={busy || readOnly}
            onClick={askToClose}
          >
            Close paid upgrades
          </button>
        ) : (
          <button
            type="button"
            className={PRIMARY_BUTTON_CLASS}
            disabled={busy || readOnly}
            onClick={askToOpen}
          >
            Open paid upgrades to everyone
          </button>
        )}
      </div>
      {readOnly ? (
        <div className="mt-3">
          <ReadOnlyNote />
        </div>
      ) : null}
      <p className="mt-3 text-sm text-muted-foreground">
        {state.lastChange
          ? `Last ${state.lastChange.opened ? 'opened' : 'closed'} on ${formatDateTime(state.lastChange.changedAt)} by ${state.lastChange.changedBy ?? NOT_RECORDED}.`
          : 'Nobody has changed this switch yet.'}
      </p>
      {state.forcedOpenByEnvironment ? (
        <p className="mt-2 text-sm">
          <span className="font-mono">{FORCE_OPEN_SETTING}</span> on this deployment keeps upgrades
          open whatever this switch says. Remove it and redeploy first.
        </p>
      ) : null}
      {state.targetingRules > 0 ? (
        <p className="mt-2 text-sm">
          {countOf(state.targetingRules, 'rule', 'rules')} on this switch also{' '}
          {state.targetingRules === 1 ? 'allows or refuses' : 'allow or refuse'} some accounts. See
          the flags tab.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function AccessCodes() {
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const codeId = useId();
  const limitId = useId();
  const expiryId = useId();
  const noteId = useId();
  const [list, setList] = useState<OperatorUpgradeAccessCodesResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [maxRedemptions, setMaxRedemptions] = useState(DEFAULT_MAX_REDEMPTIONS);
  const [expiresAt, setExpiresAt] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setList(
        OperatorUpgradeAccessCodesResponseSchema.parse(
          await requestJson(OPERATOR_UPGRADE_ACCESS_CODES_PATH, {}, CODES_UNREADABLE),
        ),
      );
    } catch (error) {
      setLoadError(toUserMessage(error, CODES_UNREADABLE));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const issue = async () => {
    setBusy(true);
    setFormError(null);
    setCreated(null);
    try {
      const { code: issued } = OperatorUpgradeAccessCodeResponseSchema.parse(
        await sendWithStepUp(
          withStepUp,
          OPERATOR_UPGRADE_ACCESS_CODES_PATH,
          'POST',
          {
            ...(code.trim() ? { code: code.trim() } : {}),
            maxRedemptions: Number(maxRedemptions),
            ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
            ...(note.trim() ? { note: note.trim() } : {}),
          },
          upgradeCodeIssueResource({
            code,
            maxRedemptions: Number(maxRedemptions),
            expiresAt: expiresAt || null,
          }),
          CODE_NOT_CREATED,
        ),
      );
      setCreated(issued.code);
      setCode('');
      setMaxRedemptions(DEFAULT_MAX_REDEMPTIONS);
      setExpiresAt('');
      setNote('');
      await load();
    } catch (error) {
      if (!isStepUpCancelled(error)) setFormError(toUserMessage(error, CODE_NOT_CREATED));
    } finally {
      setBusy(false);
    }
  };

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    confirm({
      title: 'Issue an access code?',
      description: `Whoever redeems it can upgrade while upgrades are closed, up to ${countOf(Number(maxRedemptions), 'time', 'times')}${expiresAt ? ' before it expires' : ' and until it is disabled'}. Redeemed access can't be taken back.`,
      confirmLabel: 'Issue code',
      onConfirm: issue,
    });
  };

  const disable = async (target: OperatorUpgradeAccessCode) => {
    setBusy(true);
    setFormError(null);
    try {
      await sendWithStepUp(
        withStepUp,
        OPERATOR_UPGRADE_ACCESS_CODES_PATH,
        'DELETE',
        { id: target.id },
        target.id,
        CODE_NOT_DISABLED,
      );
      await load();
    } catch (error) {
      if (!isStepUpCancelled(error)) setFormError(toUserMessage(error, CODE_NOT_DISABLED));
    } finally {
      setBusy(false);
    }
  };

  const nowMs = Date.now();

  return (
    <div className="flex flex-col gap-4">
      {dialog}
      {stepUpDialog}
      <div>
        <h3 className="text-h5">Access codes</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          A code lets an account upgrade while upgrades are closed. It gives access to checkout,
          never a plan or trial. Changes go to the audit log, never the code itself.
        </p>
      </div>

      <form className={`${CARD_CLASS} grid gap-3 sm:grid-cols-2`} onSubmit={create}>
        <div>
          <label htmlFor={codeId} className="text-sm font-medium">
            Code
          </label>
          <input
            id={codeId}
            value={code}
            disabled={busy}
            spellCheck={false}
            autoComplete="off"
            minLength={UPGRADE_ACCESS_CODE_MIN_LENGTH}
            maxLength={UPGRADE_ACCESS_CODE_MAX_LENGTH}
            pattern="[A-Za-z0-9]+"
            placeholder="Leave empty to generate one"
            onChange={(event) => setCode(event.target.value)}
            className={`${FIELD_CLASS} mt-1 font-mono uppercase`}
          />
          <p className="mt-1 text-sm text-muted-foreground">
            Letters and digits only, {UPGRADE_ACCESS_CODE_MIN_LENGTH} to{' '}
            {UPGRADE_ACCESS_CODE_MAX_LENGTH} characters.
          </p>
        </div>
        <div>
          <label htmlFor={limitId} className="text-sm font-medium">
            Maximum redemptions
          </label>
          <input
            id={limitId}
            type="number"
            required
            min={1}
            max={UPGRADE_ACCESS_CODE_MAX_REDEMPTIONS}
            step={1}
            value={maxRedemptions}
            disabled={busy}
            onChange={(event) => setMaxRedemptions(event.target.value)}
            className={`${FIELD_CLASS} mt-1`}
          />
          <p className="mt-1 text-sm text-muted-foreground">
            How many different accounts may redeem it.
          </p>
        </div>
        <div>
          <label htmlFor={expiryId} className="text-sm font-medium">
            Expires
          </label>
          <input
            id={expiryId}
            type="datetime-local"
            value={expiresAt}
            disabled={busy}
            onChange={(event) => setExpiresAt(event.target.value)}
            className={`${FIELD_CLASS} mt-1`}
          />
          <p className="mt-1 text-sm text-muted-foreground">
            Optional, in your local time. Empty means it does not expire.
          </p>
        </div>
        <div>
          <label htmlFor={noteId} className="text-sm font-medium">
            Note
          </label>
          <input
            id={noteId}
            value={note}
            disabled={busy}
            maxLength={UPGRADE_ACCESS_CODE_NOTE_MAX_LENGTH}
            placeholder="Who this code is for"
            onChange={(event) => setNote(event.target.value)}
            className={`${FIELD_CLASS} mt-1`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" className={PRIMARY_BUTTON_CLASS} disabled={busy}>
            {busy ? 'Working…' : 'Create access code'}
          </button>
          {created ? (
            <p role="status" className="text-sm">
              Created <span className="font-mono">{created}</span>. Share it with the people it is
              for.
            </p>
          ) : null}
          {formError ? (
            <p role="alert" className="text-sm text-danger-text">
              {formError}
            </p>
          ) : null}
        </div>
      </form>

      {loadError ? (
        <p role="alert" className="text-sm text-danger-text">
          {loadError}
        </p>
      ) : null}

      {list === null ? (
        loadError ? null : (
          <LoadingCard label="Reading the access codes…" />
        )
      ) : list.codes.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No access codes. Nobody can pass the waitlist until you create one.
        </p>
      ) : (
        <>
          {list.truncated ? (
            <p className="text-sm text-muted-foreground">
              Showing the newest {formatCount(list.codes.length)} codes.
            </p>
          ) : null}
          <div className={TABLE_WRAP_CLASS}>
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-card text-start">
                <tr>
                  <th scope="col" className="p-3 font-medium">
                    Code
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Redeemed
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Expires
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Status
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Note
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    Created
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.codes.map((entry) => (
                  <tr key={entry.id} className="border-t border-border align-top">
                    <td className="break-all p-3 font-mono">{entry.code}</td>
                    <td className="p-3 tabular-nums">
                      {formatCount(entry.redemptions)} of {formatCount(entry.maxRedemptions)}
                    </td>
                    <td className="p-3 text-muted-foreground">
                      {entry.expiresAt ? formatDateTime(entry.expiresAt) : NONE}
                    </td>
                    <td className="p-3">{codeStatus(entry, nowMs)}</td>
                    <td className="p-3 text-muted-foreground">{entry.note ?? NONE}</td>
                    <td className="p-3 text-muted-foreground">{formatDateTime(entry.createdAt)}</td>
                    <td className="p-3">
                      {entry.active ? (
                        <button
                          type="button"
                          className={QUIET_BUTTON_CLASS}
                          disabled={busy}
                          aria-label={`Disable ${entry.code}`}
                          onClick={() =>
                            confirm({
                              title: `Disable ${entry.code}?`,
                              description: `Nobody else can redeem this code. ${entry.redemptions === 1 ? 'The one account that did keeps its access' : `The ${formatCount(entry.redemptions)} accounts that did keep their access`}. It can't be turned back on.`,
                              confirmLabel: 'Disable code',
                              onConfirm: () => disable(entry),
                            })
                          }
                        >
                          Disable
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/** `switchReadOnly` is for a role that reads whether upgrades are open but only manages the codes. */
export default function UpgradeAccessPanel({
  switchReadOnly = false,
}: { switchReadOnly?: boolean } = {}) {
  return (
    <section className="flex flex-col gap-4" aria-labelledby="operator-upgrade-access-title">
      <div>
        <h2 id="operator-upgrade-access-title" className="text-h5">
          Paid upgrade access
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Opens paid upgrades to everyone, or keeps them behind the waitlist and access codes. No
          deploy needed. Changes go to the audit log.
        </p>
      </div>
      <UpgradeSwitch readOnly={switchReadOnly} />
      <AccessCodes />
    </section>
  );
}
