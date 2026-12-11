'use client';

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';

import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { toUserMessage } from '@/lib/user-error-message';
import { formatDateTime } from '../lib/operator-format';
import {
  TEST_ACCOUNTS_PATH as PATH,
  testAccountPlanOverrideStepUpScope,
  type TestAccountPlanOverrideRequest,
} from '@agiworkforce/cloud-contracts/staff-console';
import { readJson, sendWithStepUp } from './staff-admin-request';

const TEST_ACCOUNT_REASON_LIMIT = 280;

const CARD_CLASS = 'rounded-2xl border border-border bg-card p-5';
const FIELD_CLASS =
  'w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-foreground/40';
const QUIET_BUTTON_CLASS =
  'rounded-full border border-border px-4 py-1.5 text-sm transition-colors hover:border-foreground/30 disabled:opacity-50';
const PRIMARY_BUTTON_CLASS =
  'rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50';

interface TestAccount {
  id: string;
  userId: string;
  email: string | null;
  reason: string;
  createdBy: string;
  createdAt: string;
  removedAt: string | null;
  removedBy: string | null;
  planOverride: string | null;
  overrideExpiresAt: string | null;
}

interface PlanOption {
  tier: string;
  label: string;
}

interface TestAccountsView {
  testAccounts: TestAccount[];
  planOptions: PlanOption[];
  canSetPlan: boolean;
}

const OWN_BILLING = '';

function who(entry: TestAccount): string {
  return entry.email ?? entry.userId;
}

export default function TestAccountsPanel() {
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const accountId = useId();
  const reasonId = useId();
  const [accounts, setAccounts] = useState<TestAccount[] | null>(null);
  const [planOptions, setPlanOptions] = useState<PlanOption[]>([]);
  const [canSetPlan, setCanSetPlan] = useState(false);
  const [account, setAccount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const view = await readJson<TestAccountsView>(PATH, 'Could not load the test accounts.');
      setAccounts(view.testAccounts);
      setPlanOptions(view.planOptions);
      setCanSetPlan(view.canSetPlan);
    } catch (loadError) {
      setError(toUserMessage(loadError, 'Could not load the test accounts.'));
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

  const register = (target: string, why: string) =>
    run(async () => {
      const view = await sendWithStepUp<TestAccountsView>(
        withStepUp,
        PATH,
        'POST',
        { userId: target, reason: why, confirm: true },
        target,
        'The account was not registered.',
      );
      setAccounts(view.testAccounts);
      setAccount('');
      setReason('');
      setNotice('Test account registered.');
    }, 'The account was not registered.');

  const remove = (entry: TestAccount) =>
    run(async () => {
      const view = await sendWithStepUp<TestAccountsView>(
        withStepUp,
        PATH,
        'DELETE',
        { userId: entry.userId, confirm: true },
        entry.userId,
        'The test account was not removed.',
      );
      setAccounts(view.testAccounts);
      setNotice('Test account removed.');
    }, 'The test account was not removed.');

  const setPlan = (entry: TestAccount, planOverride: string | null) =>
    run(async () => {
      const payload: TestAccountPlanOverrideRequest = {
        userId: entry.userId,
        planOverride: planOverride as TestAccountPlanOverrideRequest['planOverride'],
        confirm: true,
      };
      const view = await sendWithStepUp<TestAccountsView>(
        withStepUp,
        PATH,
        'PATCH',
        payload,
        testAccountPlanOverrideStepUpScope(entry.userId, planOverride),
        'The plan was not changed.',
      );
      setAccounts(view.testAccounts);
      setPlanOptions(view.planOptions);
      setCanSetPlan(view.canSetPlan);
      setNotice(planOverride ? 'Test account plan set.' : 'Test account plan cleared.');
    }, 'The plan was not changed.');

  // An override past its expiry is no longer served, so it reads as the own plan.
  const activePlan = (entry: TestAccount): string | null =>
    entry.planOverride &&
    entry.overrideExpiresAt &&
    Date.parse(entry.overrideExpiresAt) > Date.now()
      ? entry.planOverride
      : null;

  const expiry = (entry: TestAccount): string | null => {
    if (!entry.planOverride || !entry.overrideExpiresAt) return null;
    return Date.parse(entry.overrideExpiresAt) > Date.now()
      ? `Plan override ends ${formatDateTime(entry.overrideExpiresAt)}`
      : `Plan override ended ${formatDateTime(entry.overrideExpiresAt)}`;
  };

  const planLabel = (tier: string) =>
    planOptions.find((option) => option.tier === tier)?.label ?? tier;

  const onPlanChange = (entry: TestAccount, value: string) => {
    const planOverride = value === OWN_BILLING ? null : value;
    if (planOverride === activePlan(entry) && planOverride === null) return;
    confirm(
      planOverride
        ? {
            title: `Serve ${who(entry)} as ${planLabel(planOverride)}?`,
            description: `On every app, this account gets the ${planLabel(planOverride)} plan, its models and its usage limits, with no payment and no Stripe record, until the override expires, you clear it or you remove the test account. Its usage is real and is not billed. Setting the plan again renews the expiry.`,
            confirmLabel: `Serve as ${planLabel(planOverride)}`,
            destructive: false,
            onConfirm: () => setPlan(entry, planOverride),
          }
        : {
            title: `Clear the plan on ${who(entry)}?`,
            description:
              'The account goes back to its own plan, Free, on every app at once, with Free models and limits.',
            confirmLabel: 'Clear plan',
            onConfirm: () => setPlan(entry, null),
          },
    );
  };

  const onRegister = (event: FormEvent) => {
    event.preventDefault();
    const target = account.trim();
    const why = reason.trim();
    if (!target || !why) return;
    confirm({
      title: `Register ${target} as a test account?`,
      description:
        'It is the only kind of account a plan or model override may be set on. An account that has paid, bought credits or has a payment-provider record is refused. You can remove it from the registry later.',
      confirmLabel: 'Register test account',
      destructive: false,
      onConfirm: () => register(target, why),
    });
  };

  const onRemove = (entry: TestAccount) =>
    confirm({
      title: `Remove ${who(entry)} from the test accounts?`,
      description:
        'It stops being a test account, so no plan or model override can be set on it, and any override it carried no longer applies. The account itself is not deleted.',
      confirmLabel: 'Remove test account',
      onConfirm: () => remove(entry),
    });

  if (!accounts) {
    return error ? (
      <p role="alert" className="text-sm text-danger-text">
        {error}
      </p>
    ) : (
      <div className={`${CARD_CLASS} flex items-center gap-3`}>
        <Spinner size="sm" />
        <span className="text-sm text-muted-foreground">Loading test accounts…</span>
      </div>
    );
  }

  const active = accounts.filter((entry) => entry.removedAt === null);
  const removed = accounts.filter((entry) => entry.removedAt !== null).slice(0, 10);

  return (
    <section aria-labelledby={`${accountId}-title`} className="flex flex-col gap-6">
      <div>
        <h2 id={`${accountId}-title`} className="text-h2 text-foreground">
          Test accounts
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Flag an existing account as a test account. The CEO chooses the plan it is served as, for
          a limited time; its models follow that plan. Real customers cannot be added.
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

      <form
        onSubmit={onRegister}
        className={`${CARD_CLASS} grid gap-4 md:grid-cols-[1fr_1fr_auto]`}
      >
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
          <label htmlFor={reasonId} className="mb-1 block text-sm font-medium">
            Reason
          </label>
          <input
            id={reasonId}
            className={FIELD_CLASS}
            value={reason}
            maxLength={TEST_ACCOUNT_REASON_LIMIT}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            className={PRIMARY_BUTTON_CLASS}
            disabled={busy || !account.trim() || !reason.trim()}
          >
            Register
          </button>
        </div>
      </form>

      <div className={CARD_CLASS}>
        {active.length === 0 ? (
          <p className="text-sm text-muted-foreground">No test accounts are registered.</p>
        ) : (
          <ul className="divide-y divide-border">
            {active.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                  <p className="truncate text-foreground">{who(entry)}</p>
                  <p className="text-muted-foreground">
                    {entry.reason}, registered {formatDateTime(entry.createdAt)}
                  </p>
                  {expiry(entry) ? <p className="text-muted-foreground">{expiry(entry)}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  {canSetPlan ? (
                    <select
                      className={`${FIELD_CLASS} w-auto`}
                      aria-label={`Plan for ${who(entry)}`}
                      value={activePlan(entry) ?? OWN_BILLING}
                      disabled={busy}
                      onChange={(event) => onPlanChange(entry, event.target.value)}
                    >
                      <option value={OWN_BILLING}>Own plan (Free)</option>
                      {planOptions.map((option) => (
                        <option key={option.tier} value={option.tier}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      {activePlan(entry)
                        ? planLabel(activePlan(entry) as string)
                        : 'Own plan (Free)'}
                    </span>
                  )}
                  <button
                    type="button"
                    className={QUIET_BUTTON_CLASS}
                    disabled={busy}
                    aria-label={`Remove ${who(entry)} from the test accounts`}
                    onClick={() => onRemove(entry)}
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {removed.length > 0 ? (
          <>
            <h3 className="mt-4 text-sm font-medium">Recently removed</h3>
            <ul className="mt-2 divide-y divide-border text-sm text-muted-foreground">
              {removed.map((entry) => (
                <li key={entry.id} className="py-2">
                  {who(entry)}, removed {formatDateTime(entry.removedAt as string)}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>

      {confirmDialog}
      {stepUpDialog}
    </section>
  );
}
