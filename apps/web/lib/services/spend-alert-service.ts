import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  centsFromCredits,
  creditsFromMicrousd,
  formatCredits,
  isOrganizationAdminRole,
  type OrganizationRole,
} from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { recordNotification } from '@/lib/services/notification-service';
import { getNeonDb } from '@/lib/server/neon-db';
import { recordAuditEvent } from '@/lib/security-audit';
import { sendSpendAlertEmail } from '@/lib/services/notification-email-service';
import type { SpendState } from '@/lib/services/spend-limit-service';

export type SpendAlertKind = 'threshold' | 'cap';

export type SpendAlertOutcome =
  | { dispatched: false; reason: 'not_due' | 'already_sent' }
  | { dispatched: true; kind: SpendAlertKind; recipientsNotified: number };

export function dueSpendAlertKind(state: SpendState): SpendAlertKind | null {
  if (!state.configured || state.enforcement === 'off' || state.monthlyCapCredits === null) {
    return null;
  }
  if (state.overCap) return 'cap';
  if (state.overThreshold) return 'threshold';
  return null;
}

interface AdminRecipientRow {
  user_id: string;
  role: OrganizationRole;
  email: string | null;
  workspace_name: string | null;
}

export async function dispatchSpendAlertIfDue(
  organizationId: string,
  state: SpendState,
  db: DatabaseAdapter = getNeonDb(),
): Promise<SpendAlertOutcome> {
  const kind = dueSpendAlertKind(state);
  if (!kind || state.monthlyCapCredits === null || state.enforcement === 'off') {
    return { dispatched: false, reason: 'not_due' };
  }
  const enforcement = state.enforcement;
  const cap = state.monthlyCapCredits;

  const claimed = await db.query<{ period_start: string }>(
    `insert into public.organization_spend_alerts
       (organization_id, period_start, kind, enforcement, spent_cents, monthly_cap_cents, alert_threshold_pct)
     values ($1::uuid, date_trunc('month', now())::date, $2, $3, $4, $5, $6)
     on conflict (organization_id, period_start, kind) do nothing
     returning to_char(period_start, 'YYYY-MM-DD') as period_start`,
    [
      organizationId,
      kind,
      enforcement,
      Math.max(0, Math.round(centsFromCredits(state.spentCredits))),
      Math.round(centsFromCredits(cap)),
      state.alertThresholdPct,
    ],
  );
  const periodKey = claimed[0]?.period_start;
  if (periodKey === undefined) return { dispatched: false, reason: 'already_sent' };

  let delivery: AlertDelivery;
  try {
    delivery = await deliverSpendAlert(
      db,
      organizationId,
      periodKey,
      kind,
      enforcement,
      cap,
      state,
    );
  } catch (error) {
    await releaseSpendAlertClaim(db, organizationId, periodKey, kind);
    throw error;
  }
  if (delivery.retryable) {
    await releaseSpendAlertClaim(db, organizationId, periodKey, kind);
    logger.warn(
      { organizationId, kind, recipients: delivery.recipients },
      '[spend-alert] email delivery failed; the claim was released so a later evaluation retries',
    );
    return { dispatched: true, kind, recipientsNotified: delivery.recipientsNotified };
  }

  logger.info(
    {
      organizationId,
      kind,
      enforcement,
      recipients: delivery.recipients,
      recipientsNotified: delivery.recipientsNotified,
    },
    '[spend-alert] workspace spend limit crossing announced',
  );
  return { dispatched: true, kind, recipientsNotified: delivery.recipientsNotified };
}

interface AlertDelivery {
  recipients: number;
  recipientsNotified: number;
  retryable: boolean;
}

async function releaseSpendAlertClaim(
  db: DatabaseAdapter,
  organizationId: string,
  periodKey: string,
  kind: SpendAlertKind,
): Promise<void> {
  try {
    await db.execute(
      `delete from public.organization_spend_alerts
        where organization_id = $1::uuid and period_start = $2::date and kind = $3`,
      [organizationId, periodKey, kind],
    );
  } catch (error) {
    logger.error(
      { error, organizationId, kind },
      '[spend-alert] claim could not be released after a failed delivery',
    );
  }
}

async function deliverSpendAlert(
  db: DatabaseAdapter,
  organizationId: string,
  periodKey: string,
  kind: SpendAlertKind,
  enforcement: 'notify' | 'block',
  cap: number,
  state: SpendState,
): Promise<AlertDelivery> {
  await recordAuditEvent({
    organizationId,
    eventType: 'spend_cap_exceeded',
    outcome: 'success',
    severity: kind === 'cap' ? 'critical' : 'warning',
    surface: 'spend_limit',
    detail: {
      resourceType: 'organization_spend_limit',
      resourceId: organizationId,
      status: kind === 'cap' ? 'cap_reached' : 'threshold_reached',
      scope: enforcement,
      count: Math.round(state.spentCredits),
    },
  }).catch((error) => {
    logger.error(
      { error, organizationId, kind },
      '[spend-alert] audit event could not be recorded',
    );
  });

  const members = await db.query<AdminRecipientRow>(
    `select m.user_id, m.role, p.email, o.name as workspace_name
       from public.organization_members m
       join public.organizations o on o.id = m.organization_id
       left join public.profiles p on p.id = m.user_id
      where m.organization_id = $1::uuid
        and m.status = 'active'`,
    [organizationId],
  );
  await Promise.all(
    members
      .filter((member) => isOrganizationAdminRole(member.role))
      .map((member) =>
        recordNotification(db, {
          userId: member.user_id,
          category: 'billing',
          severity: kind === 'cap' ? 'error' : 'warning',
          title:
            kind === 'cap'
              ? `${member.workspace_name ?? 'Your workspace'} reached its monthly spend limit`
              : `${member.workspace_name ?? 'Your workspace'} passed ${state.alertThresholdPct}% of its monthly spend limit`,
          message:
            enforcement === 'block'
              ? kind === 'cap'
                ? "Members' cloud requests are refused until you raise the limit or the month resets."
                : "Members' cloud requests will be refused when the limit is reached."
              : 'Review or change the limit in the workspace console under Spend limit.',
          dedupeKey: `spend-alert:${organizationId}:${periodKey}:${kind}`,
        }),
      ),
  );

  const recipients = members.filter(
    (member): member is AdminRecipientRow & { email: string } =>
      isOrganizationAdminRole(member.role) && typeof member.email === 'string',
  );

  const spent = formatCredits(state.spentCredits);
  const capDisplay = formatCredits(cap);
  const results = await Promise.all(
    recipients.map((recipient) =>
      sendSpendAlertEmail({
        to: recipient.email,
        workspaceName: recipient.workspace_name ?? 'Your workspace',
        kind,
        enforcement,
        spent,
        cap: capDisplay,
        thresholdPct: state.alertThresholdPct,
        idempotencyKey: `spend-alert:${organizationId}:${periodKey}:${kind}:${recipient.user_id}`,
      }).catch((error) => {
        logger.warn({ error, organizationId, kind }, '[spend-alert] email send threw');
        return null;
      }),
    ),
  );
  const recipientsNotified = results.filter((result) => result?.delivered === true).length;
  const retryable = results.some(
    (result) =>
      result === null ||
      (!result.delivered && result.reason !== 'not_configured' && result.retryable === true),
  );

  await db.execute(
    `update public.organization_spend_alerts
        set recipients_notified = $4
      where organization_id = $1::uuid and period_start = $2::date and kind = $3`,
    [organizationId, periodKey, kind, recipientsNotified],
  );

  return { recipients: recipients.length, recipientsNotified, retryable };
}

interface CeilingCrossingRow {
  threshold_pct: number;
  period_start: string;
  billing_state: string;
  ceiling_source: string | null;
  ceiling_microusd: string | number;
  used_microusd: string | number;
}

function toMicrousd(value: string | number): number {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Announces each 80% and 100% crossing of an organization's spend ceiling that
 * the reservation hook (0436) recorded and nobody has announced yet: a billing
 * notification to the organization's owners and admins, an audit event, and a
 * structured log line the operator's alerting reads. A row is claimed before it
 * is announced, so concurrent turns announce it once.
 */
export async function announceSpendCeilingCrossings(
  organizationId: string,
  db: DatabaseAdapter = getNeonDb(),
): Promise<number> {
  const crossings = await db.query<CeilingCrossingRow>(
    `update public.organization_spend_ceiling_alerts
        set notified_at = now()
      where organization_id = $1::uuid
        and notified_at is null
      returning threshold_pct, to_char(period_start, 'YYYY-MM-DD') as period_start,
                billing_state, ceiling_source, ceiling_microusd, used_microusd`,
    [organizationId],
  );
  if (crossings.length === 0) return 0;

  const members = await db.query<AdminRecipientRow>(
    `select m.user_id, m.role, p.email, o.name as workspace_name
       from public.organization_members m
       join public.organizations o on o.id = m.organization_id
       left join public.profiles p on p.id = m.user_id
      where m.organization_id = $1::uuid
        and m.status = 'active'`,
    [organizationId],
  );
  const admins = members.filter((member) => isOrganizationAdminRole(member.role));

  for (const crossing of crossings) {
    const reached = crossing.threshold_pct >= 100;
    const used = creditsFromMicrousd(toMicrousd(crossing.used_microusd));
    const ceiling = creditsFromMicrousd(toMicrousd(crossing.ceiling_microusd));
    logger.warn(
      {
        organizationId,
        thresholdPct: crossing.threshold_pct,
        periodStart: crossing.period_start,
        billingState: crossing.billing_state,
        ceilingSource: crossing.ceiling_source,
        usedCredits: used,
        ceilingCredits: ceiling,
      },
      '[spend-ceiling] organization crossed a spend ceiling threshold',
    );
    await recordAuditEvent({
      organizationId,
      eventType: 'spend_cap_exceeded',
      outcome: 'success',
      severity: reached ? 'critical' : 'warning',
      surface: 'spend_limit',
      detail: {
        resourceType: 'organization_spend_ceiling',
        resourceId: organizationId,
        status: reached ? 'cap_reached' : 'threshold_reached',
        scope: crossing.billing_state,
        count: Math.round(used),
      },
    }).catch((error) => {
      logger.error({ error, organizationId }, '[spend-ceiling] audit event could not be recorded');
    });
    await Promise.all(
      admins.map((member) =>
        recordNotification(db, {
          userId: member.user_id,
          category: 'billing',
          severity: reached ? 'error' : 'warning',
          title: reached
            ? `${member.workspace_name ?? 'Your workspace'} reached its spending limit for the month`
            : `${member.workspace_name ?? 'Your workspace'} used ${crossing.threshold_pct}% of its spending limit for the month`,
          message: reached
            ? `Members' cloud requests are refused until you raise the limit or the month resets. ${formatCredits(used)} of ${formatCredits(ceiling)} used.`
            : `${formatCredits(used)} of ${formatCredits(ceiling)} used. Requests are refused once the limit is reached.`,
          dedupeKey: `spend-ceiling:${organizationId}:${crossing.period_start}:${crossing.threshold_pct}`,
        }),
      ),
    );
  }
  return crossings.length;
}
