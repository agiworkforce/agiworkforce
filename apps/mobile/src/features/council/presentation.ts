import {
  readCouncilMessageReference,
  type CouncilAmount,
  type CouncilCheck,
  type CouncilHold,
  type CouncilMessageReference,
  type CouncilRun,
} from '@agiworkforce/cloud-contracts';
import i18next, { type TFunction } from 'i18next';
import { purchaseNeutralRemainder } from '@/services/failureCopy';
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

/** Hermes, which runs this app on a phone, has no `Intl.ListFormat`. */
function joinList(parts: readonly string[]): string {
  return typeof Intl.ListFormat === 'function'
    ? new Intl.ListFormat(i18next.language || undefined, { type: 'conjunction' }).format(parts)
    : parts.join(', ');
}

/**
 * An amount in its payers' units: a share of the plan's week, credits where
 * bought credits paid, both when a council used both. Null when neither can be
 * stated.
 */
export function formatAmount(t: T, amount: CouncilAmount | null | undefined): string | null {
  if (!amount) return null;
  const { planPercent, credits } = amount;
  const parts: string[] = [];
  if (planPercent !== null) {
    const whole = Math.floor(planPercent);
    parts.push(
      whole < 1
        ? t('council.amount.weekUnderOne')
        : t('council.amount.week', { percent: formatPercent(whole) }),
    );
  }
  if (credits !== null) {
    parts.push(
      translatePlural(
        'chat',
        'council.amount.credits',
        credits,
        { one: '{{amount}} credit', other: '{{amount}} credits' },
        { amount: formatNumber(credits, credits < 10 && !Number.isInteger(credits) ? 2 : 0) },
      ),
    );
  }
  return parts.length > 0 ? joinList(parts) : null;
}

/** What the person asked that waits for the running work. A stop shows on its own control. */
export function askedNote(t: T, run: CouncilRun): string | null {
  return run.asked === 'pause' || run.asked === 'finish' ? t(`council.asked.${run.asked}`) : null;
}

const HOLD_KEY = {
  person: 'council.hold.person',
  plan_approval: 'council.hold.planApproval',
  spend_limit: 'council.hold.spendLimit',
  agent_paused: 'council.hold.agentPaused',
  agent_share: 'council.hold.agentShare',
  not_started: 'council.hold.notStarted',
} as const satisfies Record<
  Exclude<CouncilHold['reason'], 'usage_limit'> | NonNullable<CouncilHold['detail']>,
  string
>;

/** What a held council waits for. Only the server can say what the account's own usage limit is. */
export function holdSentence(t: T, hold: CouncilHold): string {
  if (hold.reason === 'usage_limit') return purchaseNeutralRemainder(hold.message);
  return t(HOLD_KEY[hold.detail ?? hold.reason]);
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

export {
  councilReferenceFrom,
  isCouncilMoving,
  isOpenCouncil,
} from '@agiworkforce/cloud-contracts';
