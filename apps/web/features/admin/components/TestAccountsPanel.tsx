'use client';

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';

import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { toUserMessage } from '@/lib/user-error-message';
import { formatDateTime } from '../lib/operator-format';
import { readJson, sendWithStepUp } from './staff-admin-request';

const PATH = '/api/admin/test-accounts';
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
}

interface TestAccountsView {
  testAccounts: TestAccount[];
}

function who(entry: TestAccount): string {
  return entry.email ?? entry.userId;
}

export default function TestAccountsPanel() {
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const accountId = useId();
  const reasonId = useId();
  const [accounts, setAccounts] = useState<TestAccount[] | null>(null);
  const [account, setAccount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setAccounts(
        (await readJson<TestAccountsView>(PATH, 'Could not load the test accounts.')).testAccounts,
      );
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
          Flag an existing account as a test account. Real customers cannot be added.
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
                </div>
                <button
                  type="button"
                  className={QUIET_BUTTON_CLASS}
                  disabled={busy}
                  aria-label={`Remove ${who(entry)} from the test accounts`}
                  onClick={() => onRemove(entry)}
                >
                  Remove
                </button>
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
