'use client';

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { MICROUSD_PER_USD } from '@agiworkforce/types';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';

import { STAFF_ROLES, type StaffRole } from '@/features/admin/lib/staff-capabilities';
import {
  STAFF_LIMIT_DEFINITIONS,
  staffLimitIsMoney,
  type StaffLimitKey,
} from '@/features/admin/lib/staff-limit-definitions';
import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { toUserMessage } from '@/lib/user-error-message';
import { formatDateTime } from '../lib/operator-format';
import { readJson, sendWithStepUp } from './staff-admin-request';

const ROLES_PATH = '/api/admin/staff-roles';
const LIMITS_PATH = '/api/admin/staff-roles/limits';
const LIMITS_RESOURCE_ID = 'staff_limits';

const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const FIELD_CLASS =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';
const QUIET_BUTTON_CLASS =
  'rounded-full border border-border px-4 py-1.5 text-sm transition-colors hover:border-foreground/30 disabled:opacity-50';
const PRIMARY_BUTTON_CLASS =
  'rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50';

const ROLE_LABEL: Record<StaffRole, string> = {
  support: 'Support',
  finance: 'Finance',
  operations: 'Operations',
  engineering: 'Engineering',
  analyst: 'Analyst',
};

const LIMIT_LABEL: Record<StaffLimitKey, string> = {
  support_grant_max_microusd: 'Support, credits per grant',
  support_money_total_microusd_per_day: 'Support, all credits granted per day',
  support_usage_resets_per_day: 'Support, usage resets per day',
  finance_grant_max_microusd: 'Finance, credits per grant',
  finance_refund_max_microusd: 'Finance, per refund',
  finance_money_total_microusd_per_day: 'Finance, all credits and refunds per day',
  finance_plan_changes_per_day: 'Finance, plan and promotion changes per day',
  test_account_override_days: 'Test accounts, days a plan override lasts',
};

interface RoleEntry {
  id: string;
  userId: string;
  email: string | null;
  role: StaffRole;
  grantedBy: string;
  grantedAt: string;
  revokedAt: string | null;
  revokedBy: string | null;
}

interface RolesView {
  emailDomainsConfigured: boolean;
  roles: RoleEntry[];
}

type LimitValues = Record<StaffLimitKey, number>;

interface LimitsView {
  limits: LimitValues;
  lastChange: { actorLabel: string | null; at: string } | null;
  rollback: Partial<LimitValues> | null;
}

const limitIsMoney = staffLimitIsMoney;

function formatLimit(key: StaffLimitKey, value: number): string {
  return limitIsMoney(key) ? `$${value / MICROUSD_PER_USD}` : String(value);
}

function toInputValue(key: StaffLimitKey, value: number): string {
  return limitIsMoney(key) ? String(value / MICROUSD_PER_USD) : String(value);
}

function parseLimitInput(key: StaffLimitKey, text: string): number | null {
  if (text.trim() === '') return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  const value = limitIsMoney(key) ? Math.round(parsed * MICROUSD_PER_USD) : parsed;
  return Number.isSafeInteger(value) ? value : null;
}

function roleName(role: StaffRole): string {
  return ROLE_LABEL[role];
}

function who(entry: RoleEntry): string {
  return entry.email ?? entry.userId;
}

export default function StaffAccessPanel() {
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const accountId = useId();
  const roleId = useId();
  const [roles, setRoles] = useState<RolesView | null>(null);
  const [limits, setLimits] = useState<LimitsView | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<StaffLimitKey, string>>>({});
  const [account, setAccount] = useState('');
  const [role, setRole] = useState<StaffRole>(STAFF_ROLES[0]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rolesView, limitsView] = await Promise.all([
        readJson<RolesView>(ROLES_PATH, 'Could not load the staff roles.'),
        readJson<LimitsView>(LIMITS_PATH, 'Could not load the staff limits.'),
      ]);
      setRoles(rolesView);
      setLimits(limitsView);
      setDrafts({});
    } catch (loadError) {
      setError(toUserMessage(loadError, 'Could not load staff access.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (work: () => Promise<void>, failed: string) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await work();
    } catch (runError) {
      if (!isStepUpCancelled(runError)) setError(toUserMessage(runError, failed));
    } finally {
      setBusy(false);
    }
  };

  const grant = (target: string, chosen: StaffRole) =>
    run(async () => {
      setRoles(
        await sendWithStepUp<RolesView>(
          withStepUp,
          ROLES_PATH,
          'POST',
          { userId: target, role: chosen, confirm: true },
          target,
          'The role was not granted.',
        ),
      );
      setAccount('');
      setNotice(`${roleName(chosen)} role granted.`);
    }, 'The role was not granted.');

  const revoke = (entry: RoleEntry) =>
    run(async () => {
      setRoles(
        await sendWithStepUp<RolesView>(
          withStepUp,
          ROLES_PATH,
          'DELETE',
          { userId: entry.userId, confirm: true },
          entry.userId,
          'The role was not revoked.',
        ),
      );
      setNotice(`${roleName(entry.role)} role revoked from ${who(entry)}.`);
    }, 'The role was not revoked.');

  const changeLimits = (body: unknown, done: string, failed: string) =>
    run(async () => {
      setLimits(
        await sendWithStepUp<LimitsView>(
          withStepUp,
          LIMITS_PATH,
          'POST',
          body,
          LIMITS_RESOURCE_ID,
          failed,
        ),
      );
      setDrafts({});
      setNotice(done);
    }, failed);

  const onGrant = (event: FormEvent) => {
    event.preventDefault();
    const target = account.trim();
    if (!target) return;
    confirm({
      title: `Give ${target} the ${roleName(role)} role?`,
      description: `They can open the ${roleName(role)} console as soon as they next load a page, and use what that role allows, including changes that cost money or affect customers within its limits. It needs a verified company email, and you can revoke it here at any time.`,
      confirmLabel: 'Grant role',
      destructive: false,
      onConfirm: () => grant(target, role),
    });
  };

  const onRevoke = (entry: RoleEntry) =>
    confirm({
      title: `Revoke the ${roleName(entry.role)} role from ${who(entry)}?`,
      description:
        'They lose access to the staff console on their next request. Anything they already changed stays changed. You can grant a role again later.',
      confirmLabel: 'Revoke role',
      onConfirm: () => revoke(entry),
    });

  const changedLimits = (): Partial<LimitValues> | null => {
    if (!limits) return null;
    const patch: Partial<LimitValues> = {};
    for (const { key } of STAFF_LIMIT_DEFINITIONS) {
      const draft = drafts[key];
      if (draft === undefined) continue;
      const value = parseLimitInput(key, draft);
      if (value === null) return null;
      if (value !== limits.limits[key]) patch[key] = value;
    }
    return Object.keys(patch).length > 0 ? patch : null;
  };

  const onSaveLimits = (event: FormEvent) => {
    event.preventDefault();
    const patch = changedLimits();
    if (!patch || !limits) return;
    const lines = (Object.keys(patch) as StaffLimitKey[])
      .map(
        (key) =>
          `${LIMIT_LABEL[key]}: ${formatLimit(key, limits.limits[key])} to ${formatLimit(key, patch[key] as number)}`,
      )
      .join('; ');
    confirm({
      title: 'Change what staff may do on their own?',
      description: `${lines}. The new amounts apply to the next action each role takes; anything above them needs you.`,
      confirmLabel: 'Save limits',
      destructive: false,
      onConfirm: () =>
        changeLimits(
          { action: 'set', limits: patch, confirm: true },
          'Limits saved.',
          'The limits were not saved.',
        ),
    });
  };

  const onRollback = () =>
    confirm({
      title: 'Roll back the last limit change?',
      description:
        'The amounts the last change replaced are restored for every role right away. This is recorded as another change.',
      confirmLabel: 'Roll back',
      onConfirm: () =>
        changeLimits(
          { action: 'rollback', confirm: true },
          'Limits rolled back.',
          'The limits were not rolled back.',
        ),
    });

  if (!roles || !limits) {
    return error ? (
      <p role="alert" className="text-sm text-danger-text">
        {error}
      </p>
    ) : (
      <div className={`${CARD_CLASS} flex items-center gap-3`}>
        <Spinner size="sm" />
        <span className="text-sm text-muted-foreground">Loading staff access…</span>
      </div>
    );
  }

  const active = roles.roles.filter((entry) => entry.revokedAt === null);
  const past = roles.roles.filter((entry) => entry.revokedAt !== null).slice(0, 10);

  return (
    <section aria-labelledby={`${accountId}-title`} className="flex flex-col gap-6">
      <div>
        <h2 id={`${accountId}-title`} className="text-h2 text-foreground">
          Staff access
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Give someone on the company domain one role. A role needs a verified company email and an
          active account, and it ends the moment you revoke it.
        </p>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-foreground">
          {notice}
        </p>
      ) : null}
      {!roles.emailDomainsConfigured ? (
        <p role="alert" className="text-sm text-danger-text">
          No company email domain is configured, so no one can hold a role yet.
        </p>
      ) : null}

      <form onSubmit={onGrant} className={`${CARD_CLASS} grid gap-4 md:grid-cols-[1fr_12rem_auto]`}>
        <div>
          <label htmlFor={accountId} className="mb-1 block text-sm font-medium">
            Account id
          </label>
          <input
            id={accountId}
            className={FIELD_CLASS}
            value={account}
            onChange={(event) => setAccount(event.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div>
          <label htmlFor={roleId} className="mb-1 block text-sm font-medium">
            Role
          </label>
          <select
            id={roleId}
            className={FIELD_CLASS}
            value={role}
            onChange={(event) => setRole(event.target.value as StaffRole)}
          >
            {STAFF_ROLES.map((value) => (
              <option key={value} value={value}>
                {roleName(value)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <button type="submit" className={PRIMARY_BUTTON_CLASS} disabled={busy || !account.trim()}>
            Grant role
          </button>
        </div>
      </form>

      <div className={CARD_CLASS}>
        <h3 className="text-sm font-medium">Current roles</h3>
        {active.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No one holds a staff role.</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {active.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                  <p className="truncate text-foreground">{who(entry)}</p>
                  <p className="text-muted-foreground">
                    {roleName(entry.role)}, since {formatDateTime(entry.grantedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  className={QUIET_BUTTON_CLASS}
                  disabled={busy}
                  aria-label={`Revoke the ${roleName(entry.role)} role from ${who(entry)}`}
                  onClick={() => onRevoke(entry)}
                >
                  Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
        {past.length > 0 ? (
          <>
            <h3 className="mt-4 text-sm font-medium">Recently revoked</h3>
            <ul className="mt-2 divide-y divide-border text-sm text-muted-foreground">
              {past.map((entry) => (
                <li key={entry.id} className="py-2">
                  {who(entry)}, {roleName(entry.role)}, revoked{' '}
                  {formatDateTime(entry.revokedAt as string)}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>

      <form onSubmit={onSaveLimits} className={`${CARD_CLASS} flex flex-col gap-4`}>
        <div>
          <h3 className="text-sm font-medium">What staff may do on their own</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Anything above these amounts needs you. Money is in US dollars.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {STAFF_LIMIT_DEFINITIONS.map(({ key }) => (
            <div key={key}>
              <label htmlFor={`${accountId}-${key}`} className="mb-1 block text-sm font-medium">
                {LIMIT_LABEL[key]}
              </label>
              <input
                id={`${accountId}-${key}`}
                className={FIELD_CLASS}
                inputMode="decimal"
                value={drafts[key] ?? toInputValue(key, limits.limits[key])}
                onChange={(event) =>
                  setDrafts((current) => ({ ...current, [key]: event.target.value }))
                }
              />
            </div>
          ))}
        </div>
        {limits.lastChange ? (
          <p className="text-sm text-muted-foreground">
            Last changed {formatDateTime(limits.lastChange.at)}
            {limits.lastChange.actorLabel ? ` by ${limits.lastChange.actorLabel}` : ''}.
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            className={PRIMARY_BUTTON_CLASS}
            disabled={busy || !changedLimits()}
          >
            Save limits
          </button>
          {limits.rollback ? (
            <button
              type="button"
              className={QUIET_BUTTON_CLASS}
              disabled={busy}
              onClick={onRollback}
            >
              Roll back the last change
            </button>
          ) : null}
        </div>
      </form>

      {confirmDialog}
      {stepUpDialog}
    </section>
  );
}
