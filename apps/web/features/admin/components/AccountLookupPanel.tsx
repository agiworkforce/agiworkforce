'use client';

import {
  DEFAULT_SUPPORT_ACCESS_TTL_MS,
  MAX_SUPPORT_ACCESS_TTL_MS,
  MIN_SUPPORT_ACCESS_REASON_LENGTH,
  OPERATOR_SUPPORT_ACCESS_PATH,
  SUPPORT_ACCESS_PURPOSES,
  SUPPORT_ACCESS_SCOPES,
} from '@agiworkforce/cloud-contracts';
import { useCallback, useEffect, useState } from 'react';
import { useSession } from '@/lib/identity/client';
import { formatCredits, isPerSeatBillingPlan } from '@agiworkforce/types';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';

import { isStepUpCancelled } from '@/features/auth/step-up-fetch';
import { useStepUp } from '@/features/settings/hooks/useStepUp';
import { useNow } from '@/features/support-desk/lib/use-now';
import { BILLING_UPGRADES_OPEN_FLAG_KEY } from '@/lib/feature-flags/billing-upgrades';
import type { Capability } from '../lib/staff-capabilities';
import type { ResetPromotionOption } from '../services/founder-accounts';
import type { FilteredAccount } from '../services/operator-field-filters';
import { OPERATOR_PATH, operatorRead } from '../services/founder-console-client';
import {
  creditGrantResource,
  flagOverrideResource,
  grantBankedResetResource,
  usageResetResource,
  spendBankedResetResource,
  supportAccessApproveResource,
  supportAccessRequestResource,
} from '../lib/step-up-resources';
import { sendWithStepUp } from './staff-admin-request';
import { adminWrite } from '../services/founder-console-client';
import { performAdminAccountAction } from '../services/admin-security-client';
import {
  formatCreditAmount,
  formatDateTime,
  formatDurationMs,
  formatPlanLabel,
  NOT_RECORDED,
} from '../lib/operator-format';
import { grantMicrousdForCredits } from '../lib/operator-actions';
import { ACTION_CLASS, DESTRUCTIVE_CLASS } from '../lib/operator-styles';
import { accountHref, CONSOLE_ACCOUNTS_PAGE } from '../lib/account-links';
import { supportCaseHref } from '../lib/support-case-links';
import { toUserMessage } from '@/lib/user-error-message';
import { isUuid } from '@/lib/uuid';

const UPGRADE_OVERRIDE_PATH = '/api/admin/feature-flags/billing.upgrades_open/overrides';
const SUPPORT_ACCESS_PATH = OPERATOR_SUPPORT_ACCESS_PATH;
const MIN_ACCESS_REASON = MIN_SUPPORT_ACCESS_REASON_LENGTH;
const ACCOUNT_QUERY_PARAM = 'account';

/** The role is `platform_admin` for the CEO; the server sends the capabilities it would accept. */
interface Viewer {
  role: string;
  capabilities: Capability[];
}

interface LookupResponse {
  account: FilteredAccount;
  resetPromotions: ResetPromotionOption[];
  viewer: Viewer;
}

const CEO_ROLE = 'platform_admin';

interface SupportGrant {
  id: string;
  organization_id: string;
  requested_by: string;
  requested_at: string;
  ticket_ref: string;
  status: string;
  purpose: string;
  scopes: string[];
  reason: string;
  expires_at: string | null;
}

const FIELD_CLASS =
  'rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground';

const LINK_CLASS = 'underline underline-offset-2';

const ACCESS_WINDOW_HOURS = MAX_SUPPORT_ACCESS_TTL_MS / 3_600_000;

/** What is left of the hours a request has, approved or not. */
function accessTimeLeft(grant: SupportGrant, now: number): number {
  return Date.parse(grant.requested_at) + MAX_SUPPORT_ACCESS_TTL_MS - now;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}

export default function AccountLookupPanel() {
  const { getToken } = useSession();
  const [query, setQuery] = useState('');
  const [data, setData] = useState<LookupResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [grantCredits, setGrantCredits] = useState('');
  const [grantReason, setGrantReason] = useState('');
  const [resetPromotion, setResetPromotion] = useState('');
  const [resetCount, setResetCount] = useState('1');
  const [resetReason, setResetReason] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [accessWorkspace, setAccessWorkspace] = useState('');
  const [accessPurpose, setAccessPurpose] = useState('support');
  const [accessScopes, setAccessScopes] = useState<string[]>(['conversations']);
  const [accessReason, setAccessReason] = useState('');
  const [accessTicket, setAccessTicket] = useState('');
  const [grants, setGrants] = useState<SupportGrant[]>([]);
  const { confirm, dialog } = useConfirmAction();
  const { withStepUp, dialog: stepUpDialog } = useStepUp();
  const now = useNow();

  const account = data?.account ?? null;
  const label = account ? (account.email ?? account.id) : '';
  // Hiding a control is only courtesy: the server refuses what the role does not
  // hold. Without the server's word on who is looking, nothing is offered.
  const viewer = data?.viewer ?? null;
  const can = (capability: Capability): boolean =>
    viewer?.capabilities.includes(capability) ?? false;
  const isCeo = viewer?.role === CEO_ROLE;
  const workspaces = account?.workspaces ?? [];

  // A console write that asks for a fresh proof, bound to the account it changes.
  function operatorWrite<T>(body: Record<string, unknown>, target: string): Promise<T> {
    return sendWithStepUp<T>(
      withStepUp,
      OPERATOR_PATH,
      'POST',
      body,
      target,
      'Could not complete that change.',
    );
  }

  // A refresh after an action keeps the action's notice; a new lookup clears it.
  const lookUp = useCallback(async (search: string, refresh = false) => {
    const needle = search.trim();
    if (!needle) return;
    setBusy(true);
    setError(null);
    if (!refresh) setNotice(null);
    try {
      const result = await operatorRead<LookupResponse>({ view: 'account', q: needle });
      setData(result);
      setResetPromotion(result.resetPromotions[0]?.id ?? '');
      setAccessWorkspace(result.account.workspaces?.[0]?.id ?? '');
    } catch (e) {
      setData(null);
      setError(toUserMessage(e, 'No account matches that email or id.'));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    const preset = new URLSearchParams(window.location.search).get(ACCOUNT_QUERY_PARAM);
    if (preset) {
      setQuery(preset);
      void lookUp(preset);
    }
  }, [lookUp]);

  const loadGrants = useCallback(async (organizationId: string) => {
    if (!organizationId) {
      setGrants([]);
      return;
    }
    try {
      const result = await operatorReadGrants(organizationId);
      setGrants(result);
    } catch (e) {
      setGrants([]);
      setError(toUserMessage(e, 'Support access grants could not be read.'));
    }
  }, []);

  // Support access grants are the CEO's alone, so no other role asks the route.
  useEffect(() => {
    void loadGrants(isCeo ? accessWorkspace : '');
  }, [accessWorkspace, isCeo, loadGrants]);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const message = await action();
      if (account) await lookUp(account.id, true);
      setNotice(message);
    } catch (e) {
      if (isStepUpCancelled(e)) setNotice('Confirmation cancelled. Nothing was changed.');
      else setError(toUserMessage(e, 'The action did not complete. Nothing was changed.'));
    } finally {
      setBusy(false);
    }
  }

  function resetUsage() {
    if (!account) return;
    confirm({
      title: `Reset usage for ${label}?`,
      description:
        'This clears what the account used in its current period, so it can use its full allowance again now. Allocation is untouched, the amount cleared is recorded on the account, and it cannot be undone. You will be asked to confirm it is you.',
      confirmLabel: 'Reset usage',
      destructive: true,
      onConfirm: () =>
        run(async () => {
          const result = await operatorWrite<{ reset: boolean; clearedCredits: number }>(
            { action: 'reset-usage', userId: account.id },
            usageResetResource(account.id),
          );
          return result.reset
            ? `Cleared ${formatCreditAmount(result.clearedCredits)} of usage for ${label}.`
            : `${label} has no active credit period, so there was nothing to reset.`;
        }),
    });
  }

  function giveCredits() {
    if (!account) return;
    const credits = Number(grantCredits);
    const amountMicrousd = grantMicrousdForCredits(credits);
    if (amountMicrousd === null || !grantReason.trim()) {
      setError('Enter a positive number of credits, to at most four decimal places, and a reason.');
      return;
    }
    confirm({
      title: `Give ${formatCredits(credits)} to ${label}?`,
      description:
        'The account can spend these credits until they expire at the end of its credit period. They are added at our cost and cannot be taken back. The grant and your reason are recorded on the account, and you will be asked to confirm it is you.',
      confirmLabel: 'Give credits',
      onConfirm: () =>
        run(async () => {
          const result = await operatorWrite<{ granted: boolean; credits: number }>(
            {
              action: 'grant-credits',
              userId: account.id,
              amountMicrousd,
              reason: grantReason.trim(),
            },
            creditGrantResource(account.id, amountMicrousd),
          );
          setGrantCredits('');
          setGrantReason('');
          return result.granted
            ? `Gave ${formatCredits(result.credits)} to ${label}.`
            : `${label} has no active credit period, so nothing was given.`;
        }),
    });
  }

  function giveResets() {
    if (!account) return;
    const count = Number(resetCount);
    const promotion = data?.resetPromotions.find((option) => option.id === resetPromotion);
    if (!promotion || !Number.isInteger(count) || count < 1 || !resetReason.trim()) {
      setError('Choose a reset promotion, a number of resets and a reason.');
      return;
    }
    confirm({
      title: `Bank ${count} reset${count === 1 ? '' : 's'} for ${label}?`,
      description: `Each reset lets the account restart its 5-hour and weekly windows once, when it is near a limit. They stay usable for ${promotion.resetValidDays} days and count against the "${promotion.description}" promotion's cost ceiling. Each one also counts toward your daily limit on usage resets. You will be asked to confirm it is you.`,
      confirmLabel: 'Bank resets',
      onConfirm: () =>
        run(async () => {
          const result = await operatorWrite<{ granted: number; expiresAt: string }>(
            {
              action: 'grant-banked-reset',
              userId: account.id,
              promotionId: promotion.id,
              count,
              reason: resetReason.trim(),
            },
            grantBankedResetResource(account.id, promotion.id, count),
          );
          setResetReason('');
          return `Banked ${result.granted} reset${result.granted === 1 ? '' : 's'} for ${label}, usable until ${formatDateTime(result.expiresAt)}.`;
        }),
    });
  }

  function useReset() {
    if (!account) return;
    confirm({
      title: `Use one of ${label}'s banked resets now?`,
      description:
        'Their 5-hour and weekly windows restart now and one banked reset is spent. It only applies when they are near a limit; it cannot be given back once used, and it counts toward your daily limit on usage resets. You will be asked to confirm it is you.',
      confirmLabel: 'Use a reset',
      destructive: true,
      onConfirm: () =>
        run(async () => {
          const result = await operatorWrite<{ status: string; reason?: string }>(
            { action: 'use-banked-reset', userId: account.id },
            spendBankedResetResource(account.id),
          );
          return result.status === 'refused'
            ? `No reset was used: ${(result.reason ?? 'refused').replace(/_/g, ' ')}.`
            : `Used a banked reset for ${label}; their windows restarted.`;
        }),
    });
  }

  function setUpgradeAccess(open: boolean) {
    if (!account) return;
    confirm({
      title: open ? `Let ${label} upgrade?` : `Take upgrade access away from ${label}?`,
      description: open
        ? 'This one account can start paid checkout, open the billing portal and buy in the mobile stores, even while upgrades stay closed for everyone else.'
        : 'This account goes back to the general upgrade switch. An upgrade they already bought is not affected.',
      confirmLabel: open ? 'Give upgrade access' : 'Remove upgrade access',
      destructive: !open,
      onConfirm: () =>
        run(async () => {
          if (open) {
            await sendWithStepUp(
              withStepUp,
              UPGRADE_OVERRIDE_PATH,
              'PUT',
              { subject: 'user', subjectId: account.id, variant: 'on' },
              flagOverrideResource(BILLING_UPGRADES_OPEN_FLAG_KEY, 'user', account.id),
              'Could not change upgrade access.',
            );
            return `${label} can now upgrade.`;
          }
          await sendWithStepUp(
            withStepUp,
            UPGRADE_OVERRIDE_PATH,
            'DELETE',
            { subject: 'user', subjectId: account.id },
            flagOverrideResource(BILLING_UPGRADES_OPEN_FLAG_KEY, 'user', account.id),
            'Could not change upgrade access.',
          );
          return `${label} is back on the general upgrade switch.`;
        }),
    });
  }

  function changeStatus(action: 'suspend-user' | 'reactivate-user') {
    if (!account) return;
    if (statusReason.trim().length === 0) {
      setError('Give a reason; it is recorded with the change.');
      return;
    }
    const suspend = action === 'suspend-user';
    confirm({
      title: suspend ? `Suspend ${label}?` : `Restore ${label}?`,
      description: suspend
        ? [
            'Every app refuses the account and shows the suspension notice until it is restored. They can still sign in to read it and appeal. Their data is kept. Their web plan stops renewing and nothing is refunded; a plan bought in an app store keeps charging until they cancel it there.',
            ...(isPerSeatBillingPlan(account.planTier)
              ? ['Everyone with a seat on it loses the plan when the current period ends.']
              : []),
          ].join(' ')
        : 'The account can sign in and use every surface again. A plan the suspension stopped from renewing renews again.',
      confirmLabel: suspend ? 'Suspend account' : 'Restore account',
      destructive: suspend,
      onConfirm: () =>
        run(async () => {
          const token = (await getToken()) ?? '';
          const result = await performAdminAccountAction(
            token,
            action,
            account.id,
            statusReason.trim(),
            withStepUp,
          );
          setStatusReason('');
          // The server's line names the account by id; a finished change is reported by the
          // label the operator looked up, and a partial one keeps the server's explanation.
          if (!result.complete) return result.message;
          const done = suspend ? `${label} is suspended.` : `${label} is restored.`;
          return result.plan_message ? `${done} ${result.plan_message}` : done;
        }),
    });
  }

  function requestSupportAccess() {
    if (!account || !accessWorkspace) return;
    if (accessReason.trim().length < MIN_ACCESS_REASON || accessTicket.trim().length < 3) {
      setError(
        `A reason of at least ${MIN_ACCESS_REASON} characters and a ticket reference are required.`,
      );
      return;
    }
    const workspace = workspaces.find((entry) => entry.id === accessWorkspace);
    confirm({
      title: `Request support access to ${workspace?.name ?? 'this workspace'}?`,
      description: `This asks for ${accessPurpose} access to ${accessScopes.join(', ')}. Nothing is readable until the request is approved, and the workspace's audit trail records it.`,
      confirmLabel: 'Request access',
      onConfirm: () =>
        run(async () => {
          await sendWithStepUp(
            withStepUp,
            SUPPORT_ACCESS_PATH,
            'POST',
            {
              action: 'request',
              organizationId: accessWorkspace,
              reason: accessReason.trim(),
              ticketRef: accessTicket.trim(),
              purpose: accessPurpose,
              scopes: accessScopes,
            },
            supportAccessRequestResource(accessWorkspace),
            'Support access was not requested.',
          );
          await loadGrants(accessWorkspace);
          return 'Support access requested.';
        }),
    });
  }

  function decideGrant(grant: SupportGrant, action: 'approve' | 'deny' | 'revoke') {
    const left = accessTimeLeft(grant, Date.now());
    const lasts =
      left < DEFAULT_SUPPORT_ACCESS_TTL_MS
        ? `${formatDurationMs(Math.max(0, left))}. Access ends ${ACCESS_WINDOW_HOURS} hours after it was asked for.`
        : 'hour.';
    const descriptions = {
      approve: `Support can read ${grant.scopes.join(', ')} in this workspace for the next ${lasts} The workspace's audit trail records every read.`,
      deny: 'The request closes and nothing becomes readable.',
      revoke: 'Support loses access straight away.',
    };
    confirm({
      title: `${action[0]?.toUpperCase()}${action.slice(1)} this support access?`,
      description: descriptions[action],
      confirmLabel: action[0]?.toUpperCase() + action.slice(1),
      destructive: action !== 'approve',
      onConfirm: () =>
        run(async () => {
          if (action === 'approve') {
            await sendWithStepUp(
              withStepUp,
              SUPPORT_ACCESS_PATH,
              'POST',
              { action, grantId: grant.id },
              supportAccessApproveResource(grant.id),
              'Support access was not approved.',
            );
          } else {
            await adminWrite(SUPPORT_ACCESS_PATH, 'POST', { action, grantId: grant.id });
          }
          await loadGrants(grant.organization_id);
          return `Support access ${action === 'approve' ? 'approved' : action === 'deny' ? 'denied' : 'revoked'}.`;
        }),
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {dialog}
      {stepUpDialog}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void lookUp(query);
        }}
      >
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted-foreground">
          Account email or id
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            className={FIELD_CLASS}
          />
        </label>
        <button type="submit" disabled={busy || !query.trim()} className={ACTION_CLASS}>
          {busy ? 'Looking up…' : 'Look up'}
        </button>
      </form>

      {busy && !account ? <Spinner /> : null}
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

      {account ? (
        <div className="flex flex-col gap-4" data-testid="account-card">
          <Section title={label}>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-sm text-muted-foreground">Plan</dt>
                <dd>
                  {formatPlanLabel(account.planTier ?? 'free')}
                  {account.subscriptionStatus ? `, ${account.subscriptionStatus}` : ''}
                </dd>
              </div>
              {account.accountStatus !== undefined ? (
                <div>
                  <dt className="text-sm text-muted-foreground">Account</dt>
                  <dd>{account.accountStatus ?? NOT_RECORDED}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-sm text-muted-foreground">Usage this period</dt>
                <dd className="tabular-nums">
                  {formatCreditAmount(account.creditsUsed)} /{' '}
                  {formatCreditAmount(account.creditsAllocated)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Banked resets</dt>
                <dd className="tabular-nums">{account.bankedResets}</dd>
              </div>
              {account.createdAt !== undefined ? (
                <div>
                  <dt className="text-sm text-muted-foreground">Joined</dt>
                  <dd>{formatDateTime(account.createdAt)}</dd>
                </div>
              ) : null}
              {account.feedbackCount !== undefined ? (
                <div>
                  <dt className="text-sm text-muted-foreground">Feedback sent</dt>
                  <dd className="tabular-nums">{account.feedbackCount}</dd>
                </div>
              ) : null}
              {account.openTickets !== undefined ? (
                <div>
                  <dt className="text-sm text-muted-foreground">Open tickets</dt>
                  <dd className="tabular-nums">{account.openTickets}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-sm text-muted-foreground">Upgrade access</dt>
                <dd>
                  {account.upgradeAccessOverride ? 'Given to this account' : 'General switch'}
                </dd>
              </div>
            </dl>
            <CopyAccountId accountId={account.id} />
          </Section>

          {can('usage.reset_one') || can('credits.grant') ? (
            <Section title="Usage and credits">
              {can('usage.reset_one') ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={resetUsage}
                    className={DESTRUCTIVE_CLASS}
                  >
                    Reset usage
                  </button>
                  <button type="button" disabled={busy} onClick={useReset} className={ACTION_CLASS}>
                    Use a banked reset
                  </button>
                </div>
              ) : null}
              {can('credits.grant') ? (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                    Credits
                    <input
                      type="number"
                      min={1}
                      inputMode="numeric"
                      value={grantCredits}
                      onChange={(event) => setGrantCredits(event.target.value)}
                      className={`${FIELD_CLASS} w-32`}
                    />
                  </label>
                  <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted-foreground">
                    Reason
                    <input
                      value={grantReason}
                      onChange={(event) => setGrantReason(event.target.value)}
                      maxLength={280}
                      className={FIELD_CLASS}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={giveCredits}
                    className={ACTION_CLASS}
                  >
                    Give credits
                  </button>
                </div>
              ) : null}
              {!can('usage.reset_one') ? null : data && data.resetPromotions.length > 0 ? (
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                    Reset promotion
                    <select
                      value={resetPromotion}
                      onChange={(event) => setResetPromotion(event.target.value)}
                      className={FIELD_CLASS}
                    >
                      {data.resetPromotions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.description}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                    Resets
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={resetCount}
                      onChange={(event) => setResetCount(event.target.value)}
                      className={`${FIELD_CLASS} w-20`}
                    />
                  </label>
                  <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted-foreground">
                    Reason
                    <input
                      value={resetReason}
                      onChange={(event) => setResetReason(event.target.value)}
                      maxLength={280}
                      className={FIELD_CLASS}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={giveResets}
                    className={ACTION_CLASS}
                  >
                    Bank resets
                  </button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Banking resets needs an enabled reset promotion; create one under Plans and Free.
                </p>
              )}
            </Section>
          ) : null}

          {can('flags.manage') || can('billing.refund') ? (
            <Section title="Upgrade access and refunds">
              <div className="flex flex-wrap gap-2">
                {!can('flags.manage') ? null : account.upgradeAccessOverride ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setUpgradeAccess(false)}
                    className={DESTRUCTIVE_CLASS}
                  >
                    Remove upgrade access
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setUpgradeAccess(true)}
                    className={ACTION_CLASS}
                  >
                    Give upgrade access
                  </button>
                )}
                {can('billing.refund') ? (
                  <a
                    href={`/admin/refunds?account=${encodeURIComponent(account.id)}`}
                    className={ACTION_CLASS}
                  >
                    Refund a payment
                  </a>
                ) : null}
              </div>
            </Section>
          ) : null}

          {isCeo ? (
            <Section title="Account status">
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted-foreground">
                  Reason, recorded with the change
                  <input
                    value={statusReason}
                    onChange={(event) => setStatusReason(event.target.value)}
                    maxLength={500}
                    className={FIELD_CLASS}
                  />
                </label>
                {account.accountStatus === 'active' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => changeStatus('suspend-user')}
                    className={DESTRUCTIVE_CLASS}
                  >
                    Suspend
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => changeStatus('reactivate-user')}
                    className={ACTION_CLASS}
                  >
                    Restore
                  </button>
                )}
              </div>
            </Section>
          ) : null}

          {isCeo ? (
            <Section title="Support access">
              {workspaces.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  This account belongs to no workspace, so there is nothing to grant access to.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                      Workspace
                      <select
                        value={accessWorkspace}
                        onChange={(event) => setAccessWorkspace(event.target.value)}
                        className={FIELD_CLASS}
                      >
                        {workspaces.map((workspace) => (
                          <option key={workspace.id} value={workspace.id}>
                            {workspace.name ?? workspace.id} ({workspace.role})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                      Purpose
                      <select
                        value={accessPurpose}
                        onChange={(event) => setAccessPurpose(event.target.value)}
                        className={FIELD_CLASS}
                      >
                        {SUPPORT_ACCESS_PURPOSES.map((purpose) => (
                          <option key={purpose} value={purpose}>
                            {purpose.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-sm text-muted-foreground">
                      Ticket reference
                      <input
                        value={accessTicket}
                        onChange={(event) => setAccessTicket(event.target.value)}
                        maxLength={128}
                        className={`${FIELD_CLASS} w-40`}
                      />
                    </label>
                  </div>
                  <fieldset className="flex flex-wrap gap-3 text-sm">
                    <legend className="mb-1 text-muted-foreground">What support may read</legend>
                    {SUPPORT_ACCESS_SCOPES.map((scope) => (
                      <label key={scope} className="flex items-center gap-1">
                        <input
                          type="checkbox"
                          checked={accessScopes.includes(scope)}
                          onChange={(event) =>
                            setAccessScopes((current) =>
                              event.target.checked
                                ? [...current, scope]
                                : current.filter((entry) => entry !== scope),
                            )
                          }
                        />
                        {scope.replace(/_/g, ' ')}
                      </label>
                    ))}
                  </fieldset>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm text-muted-foreground">
                      Reason, at least {MIN_ACCESS_REASON} characters
                      <input
                        value={accessReason}
                        onChange={(event) => setAccessReason(event.target.value)}
                        maxLength={2000}
                        className={FIELD_CLASS}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy || accessScopes.length === 0}
                      onClick={requestSupportAccess}
                      className={ACTION_CLASS}
                    >
                      Request access
                    </button>
                  </div>
                  {grants.length > 0 ? (
                    <ul className="flex flex-col gap-2">
                      {grants.map((grant) => (
                        <li
                          key={grant.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-2 text-sm"
                        >
                          <span className="min-w-0 break-words">
                            {grant.status}, {grant.purpose}, {grant.scopes.join(', ')}
                            {grant.expires_at ? `, until ${formatDateTime(grant.expires_at)}` : ''}
                            <br />
                            Reason: {grant.reason}
                            <br />
                            Asked {formatDateTime(grant.requested_at)} by{' '}
                            <a
                              href={accountHref(CONSOLE_ACCOUNTS_PAGE, grant.requested_by)}
                              className={LINK_CLASS}
                            >
                              {grant.requested_by}
                            </a>
                            {', '}
                            {isUuid(grant.ticket_ref) ? (
                              <a href={supportCaseHref(grant.ticket_ref)} className={LINK_CLASS}>
                                Open the case
                              </a>
                            ) : (
                              `ticket ${grant.ticket_ref}`
                            )}
                            {grant.status === 'pending' && accessTimeLeft(grant, now) <= 0 ? (
                              <span className="block">
                                Asked for more than {ACCESS_WINDOW_HOURS} hours ago, so it can no
                                longer be approved. Deny it and make a new request.
                              </span>
                            ) : null}
                          </span>
                          <span className="flex gap-2">
                            {grant.status === 'pending' ? (
                              <>
                                {accessTimeLeft(grant, now) > 0 ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => decideGrant(grant, 'approve')}
                                    className={ACTION_CLASS}
                                  >
                                    Approve
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => decideGrant(grant, 'deny')}
                                  className={ACTION_CLASS}
                                >
                                  Deny
                                </button>
                              </>
                            ) : null}
                            {grant.status === 'approved' ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => decideGrant(grant, 'revoke')}
                                className={DESTRUCTIVE_CLASS}
                              >
                                Revoke
                              </button>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </Section>
          ) : null}

          <Section title="Credit ledger, newest first">
            {account.ledger.length === 0 ? (
              <p className="text-sm text-muted-foreground">No credit transactions recorded.</p>
            ) : (
              <ul className="flex flex-col gap-1 text-sm" aria-label="Credit ledger">
                {account.ledger.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap gap-2">
                    <span className="text-muted-foreground">{formatDateTime(entry.at)}</span>
                    <span>{entry.type}</span>
                    <span className="tabular-nums">{formatCreditAmount(entry.credits)}</span>
                    {(entry.description ?? entry.source) ? (
                      <span className="text-muted-foreground">
                        {entry.description ?? entry.source}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {account.resets.length > 0 ? (
              <ul className="flex flex-col gap-1 text-sm">
                {account.resets.map((reset) => (
                  <li key={reset.id} className="flex flex-wrap gap-2">
                    <span className="text-muted-foreground">{formatDateTime(reset.grantedAt)}</span>
                    <span>reset from {reset.source}</span>
                    <span className="text-muted-foreground">
                      {reset.appliedAt
                        ? `used ${formatDateTime(reset.appliedAt)}`
                        : `usable until ${formatDateTime(reset.expiresAt)}`}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </Section>
        </div>
      ) : null}
    </div>
  );
}

async function operatorReadGrants(organizationId: string): Promise<SupportGrant[]> {
  const response = await fetch(
    `${SUPPORT_ACCESS_PATH}?organizationId=${encodeURIComponent(organizationId)}`,
    { cache: 'no-store' },
  );
  if (!response.ok) throw new Error(`Support access grants unreadable (${response.status})`);
  const body = (await response.json()) as { grants: SupportGrant[] };
  return body.grants;
}

/**
 * The account id is for pasting into a ticket or a query, not for reading, so
 * it sits behind a copy action instead of printing as body text.
 */
function CopyAccountId({ accountId }: { accountId: string }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(accountId);
      setFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => void copy()} className={ACTION_CLASS}>
        {copied ? 'Copied' : 'Copy account ID'}
      </button>
      {failed ? (
        <p role="alert" className="text-sm text-danger">
          The browser refused the clipboard.
        </p>
      ) : null}
    </div>
  );
}
