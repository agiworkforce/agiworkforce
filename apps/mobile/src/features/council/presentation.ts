import {
  isCouncilSettled,
  readCouncilMessageReference,
  type CouncilAmount,
  type CouncilCheck,
  type CouncilMessageReference,
  type CouncilRun,
  type CouncilSpendLimit,
} from '@agiworkforce/cloud-contracts';
import i18next, { type TFunction } from 'i18next';
import { translatePlural } from '@/src/i18n/plural';
import type { ChatMessage } from '@/types/chat';

type T = TFunction<'chat'>;

/** Role and starter ids are kebab-case on the wire and camelCase in the catalogue. */
function catalogueId(id: string): string {
  return id.replace(/-([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase());
}

/** The role in the reader's language when the catalogue knows it, and the server's name otherwise. */
export function roleName(t: T, role: string, label: string): string {
  return t(`council.role.${catalogueId(role)}`, { defaultValue: label });
}

export function starterName(t: T, id: string, name: string): string {
  return t(`council.starter.${catalogueId(id)}`, { defaultValue: name });
}

/** A seat or an agent: its own name when it has one, and its role's otherwise. */
export function memberName(
  t: T,
  member: { name?: string; role: string; roleLabel: string },
): string {
  const role = roleName(t, member.role, member.roleLabel);
  const own = member.name?.trim();
  return !own || own === member.roleLabel ? role : own;
}

export function checkSummary(t: T, check: CouncilCheck): string {
  if (check.result === 'not_checked') return t('council.check.notChecked');
  return `${t(`council.check.${check.result}`)} · ${t(`council.check.${check.method}`)}`;
}

export function formatNumber(value: number, maximumFractionDigits = 0): string {
  return value.toLocaleString(i18next.language || undefined, { maximumFractionDigits });
}

export function formatPercent(value: number): string {
  return (Math.max(0, value) / 100).toLocaleString(i18next.language || undefined, {
    style: 'percent',
    maximumFractionDigits: 0,
  });
}

/** A share too small to round to one percent is said, not shown as zero. */
export function formatShare(t: T, value: number): string {
  return value > 0 && value < 1
    ? t('council.amount.shareUnderOne')
    : formatPercent(Math.round(value));
}

/**
 * An amount in its payer's unit: credits only where bought credits pay, and
 * otherwise a share of the plan's week. Null when neither can be stated.
 */
export function formatAmount(t: T, amount: CouncilAmount | null | undefined): string | null {
  if (!amount) return null;
  if (amount.credits !== null) {
    const { credits } = amount;
    return translatePlural(
      'chat',
      'council.amount.credits',
      credits,
      { one: '{{amount}} credit', other: '{{amount}} credits' },
      { amount: formatNumber(credits, credits < 10 && !Number.isInteger(credits) ? 2 : 0) },
    );
  }
  if (amount.planPercent === null) return null;
  const whole = Math.floor(amount.planPercent);
  return whole < 1
    ? t('council.amount.weekUnderOne')
    : t('council.amount.week', { percent: formatPercent(whole) });
}

export function spendAsAmount(spend: CouncilSpendLimit | null): CouncilAmount | null {
  if (!spend) return null;
  return spend.unit === 'credits'
    ? { credits: spend.value, planPercent: null }
    : { credits: null, planPercent: spend.value };
}

const MINUTE = 60;

export function formatDuration(t: T, seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  if (whole < MINUTE) return t('council.time.seconds', { seconds: whole });
  const minutes = Math.round(whole / MINUTE);
  if (minutes < MINUTE) return t('council.time.minutes', { minutes });
  const hours = Math.floor(minutes / MINUTE);
  const rest = minutes % MINUTE;
  return rest === 0
    ? t('council.time.hours', { hours })
    : t('council.time.hoursMinutes', { hours, minutes: rest });
}

export function councilReferenceOf(
  message: Pick<ChatMessage, 'role' | 'metadata'>,
): CouncilMessageReference | null {
  if (message.role !== 'assistant' || !message.metadata?.['council']) return null;
  return readCouncilMessageReference(message.metadata);
}

/** What an answer's message keeps about its council, read from the council as it is now. */
export function councilReferenceFrom(run: CouncilRun): CouncilMessageReference {
  return {
    runId: run.id,
    status: run.outcome ?? (run.hold ? 'paused' : 'running'),
    agents: run.agents.length,
    startedAt: run.createdAt,
    ...(run.completedAt ? { endedAt: run.completedAt } : {}),
  };
}

/** Whether the message still belongs to a council that may move. */
export function isOpenCouncil(reference: CouncilMessageReference | null): boolean {
  return reference?.status === 'running' || reference?.status === 'paused';
}

/** Whether the council goes on by itself now, so its state is worth asking for again. */
export function isCouncilMoving(run: CouncilRun): boolean {
  return !isCouncilSettled(run) && run.hold === null;
}
