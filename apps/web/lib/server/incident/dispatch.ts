import 'server-only';

import { logger } from '@/lib/logger';
import { getKeyValueStore } from '@/lib/server/key-value';
import { getHandoffConfig } from '@/lib/support/handoff/config';
import { sendSupportEmail } from '@/lib/support/handoff/resend-client';

import {
  levelForElapsedMinutes,
  respondersForLevel,
  resolveOnCallRotation,
  type EscalationLevel,
} from './on-call';
import {
  alertHtml,
  pageOnCall,
  postToIncidentChannel,
  type AlertSeverity,
  type PageOutcome,
  type PageTarget,
} from './pager';
import { publishStatusMirror, sendOutOfBandAlert } from './out-of-band';

const INCIDENT_KEY_PREFIX = 'agi-incident';
const INCIDENT_TTL_SECONDS = 6 * 60 * 60;
const MINUTE_MS = 60 * 1_000;

// Five minutes short of the hour, so an hourly job that starts a little early still counts it.
const ABOUT_AN_HOUR_MS = 55 * MINUTE_MS;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** A condition gets worse by whole steps: less than one is noise, not news. */
const WORSE_BY = 1;

/** A forgotten entry is sent again, so the cap can only add a mail. */
const MAX_REMEMBERED_NOTICES = 20;

interface SentNotice {
  severity: AlertSeverity;
  subject: string;
  atMs: number;
  /** How often a person has had it, unchanged. */
  times: number;
  notified: readonly string[];
  paged: PageOutcome;
  channel: PageOutcome;
}

interface ToldCondition {
  /** How bad it was when a person last heard of it, or how bad it has become since if less. */
  value: number;
  seenAtMs: number;
}

interface IncidentState {
  firstNotifiedAtMs: number;
  level: EscalationLevel;
  /** What a person was told, by severity and subject. Absent in state older releases wrote. */
  sent?: readonly SentNotice[];
  told?: Readonly<Record<string, ToldCondition>>;
}

/** The mirror is public, so it says this and never an alert's own words. */
const PUBLIC_HEADLINE: Readonly<Record<AlertSeverity, string>> = {
  critical: 'AGI is not available',
  warning: 'Some AGI features are not working',
};

export interface IncidentNotification {
  key: string;
  severity: AlertSeverity;
  subject: string;
  text: string;
  source?: string;
  /**
   * What is wrong, by id, each with how bad it is in whole steps. With it, the
   * notice is news when a condition is new, returned or a step worse, and the
   * subject may change without a mail. Without it, a changed subject is news.
   */
  conditions?: Readonly<Record<string, number>>;
  /**
   * True puts a service outage no channel carried on the public status mirror,
   * as a fixed sentence.
   */
  publishStatus?: boolean;
}

export interface IncidentDispatchResult {
  level: EscalationLevel;
  notified: readonly string[];
  delivery: 'delivered' | 'undeliverable';
  paged: PageOutcome;
  channel: PageOutcome;
  /** The transport that shares no vendor with the email channel. */
  outOfBand: PageOutcome;
  reason?: string;
  /** Nothing was sent: a person already has this notice, and `paged` and `channel` are its own. */
  suppressed?: true;
}

function stateKey(key: string): string {
  return `${INCIDENT_KEY_PREFIX}:${key}`;
}

async function readIncident(key: string): Promise<IncidentState | null> {
  const store = getKeyValueStore();
  if (!store) return null;
  try {
    return await store.get<IncidentState>(stateKey(key));
  } catch (error) {
    logger.error({ error, key }, 'Incident escalation state could not be read');
    return null;
  }
}

async function writeIncident(key: string, state: IncidentState): Promise<void> {
  const store = getKeyValueStore();
  if (!store) return;
  try {
    await store.set(stateKey(key), state, { ttlSeconds: INCIDENT_TTL_SECONDS });
  } catch (error) {
    logger.error({ error, key }, 'Incident escalation state could not be written');
  }
}

/**
 * How long this condition has been firing, which is the only acknowledgement
 * signal available without a pager vendor: a page nobody acted on is a page
 * whose condition is still true on the next run.
 */
function currentIncident(existing: IncidentState | null, now: Date): IncidentState {
  const firstNotifiedAtMs = existing?.firstNotifiedAtMs ?? now.getTime();
  const elapsedMinutes = (now.getTime() - firstNotifiedAtMs) / MINUTE_MS;
  return {
    firstNotifiedAtMs,
    level: levelForElapsedMinutes(elapsedMinutes, resolveOnCallRotation()),
    sent: existing?.sent ?? [],
    told: existing?.told ?? {},
  };
}

/**
 * What a person still knows of. A condition that was gone for about an hour is
 * forgotten, so its return is news; one that flickers is not.
 */
function stillKnown(
  told: Readonly<Record<string, ToldCondition>>,
  conditions: Readonly<Record<string, number>>,
  now: Date,
): Record<string, ToldCondition> {
  const known: Record<string, ToldCondition> = {};
  for (const [id, condition] of Object.entries(told)) {
    const value = conditions[id];
    if (value !== undefined) {
      known[id] = { value: Math.min(condition.value, value), seenAtMs: now.getTime() };
    } else if (now.getTime() - condition.seenAtMs < ABOUT_AN_HOUR_MS) {
      known[id] = condition;
    }
  }
  return known;
}

function hasNews(incident: IncidentState, notification: IncidentNotification): boolean {
  return Object.entries(notification.conditions ?? {}).some(([id, value]) => {
    const known = incident.told?.[id];
    return known === undefined || value - known.value >= WORSE_BY;
  });
}

function isSameNotice(sent: SentNotice, notification: IncidentNotification): boolean {
  if (sent.severity !== notification.severity) return false;
  return notification.conditions !== undefined || sent.subject === notification.subject;
}

/** A warning waits a day. A critical one comes back after an hour, then ever less often. */
function repeatAfterMs(sent: SentNotice): number {
  if (sent.severity === 'warning') return DAY_MS;
  return Math.min(ABOUT_AN_HOUR_MS * 2 ** (sent.times - 1), DAY_MS);
}

/** The delivered notice that makes another one now a repeat, or null when it must go out. */
function standingNotice(
  last: SentNotice | undefined,
  targets: readonly PageTarget[],
  now: Date,
): SentNotice | null {
  if (!last || targets.some((target) => !last.notified.includes(target.handle))) return null;
  const ageMs = now.getTime() - last.atMs;
  return ageMs >= 0 && ageMs < repeatAfterMs(last) ? last : null;
}

export async function clearIncident(key: string): Promise<void> {
  const store = getKeyValueStore();
  if (!store) return;
  try {
    await store.delete(stateKey(key));
  } catch (error) {
    logger.error({ error, key }, 'Incident escalation state could not be cleared');
  }
}

function recipients(level: EscalationLevel, now: Date): readonly PageTarget[] {
  const responders = respondersForLevel(level, now);
  if (responders.length > 0) return responders;
  return [{ handle: 'support mailbox', email: getHandoffConfig().fallbackEmail }];
}

function escalationNote(level: EscalationLevel, targets: readonly PageTarget[]): string {
  const names = targets.map((target) => target.handle).join(', ');
  return `Escalation level ${level} · notified: ${names}`;
}

/**
 * One place an incident reaches people: the responder the rotation says holds
 * the pager, the pager webhook, and the shared channel. The detectors call it
 * on every run that still sees the condition, so it sends only what a person
 * has not been told: a new incident, a worse or returned one, one that now
 * reaches somebody else, or one that has stood long enough to say again. Whatever it cannot be sure of is sent.
 */
export async function notifyIncident(
  notification: IncidentNotification,
  now: Date = new Date(),
): Promise<IncidentDispatchResult> {
  const current = currentIncident(await readIncident(notification.key), now);
  const incident: IncidentState = {
    ...current,
    told: stillKnown(current.told ?? {}, notification.conditions ?? {}, now),
  };
  const { level } = incident;
  const targets = recipients(level, now);
  await writeIncident(notification.key, incident);

  const news = hasNews(incident, notification);
  const last = news ? undefined : incident.sent?.find((sent) => isSameNotice(sent, notification));
  const standing = standingNotice(last, targets, now);
  if (standing) {
    return {
      level,
      notified: targets.map((target) => target.handle),
      delivery: 'delivered',
      paged: standing.paged,
      channel: standing.channel,
      outOfBand: 'unconfigured',
      suppressed: true,
    };
  }

  const text = `${notification.text}\n\n${escalationNote(level, targets)}`;
  const html = alertHtml(text);

  const [emails, paged, channel] = await Promise.all([
    Promise.all(
      targets.map((target) =>
        sendSupportEmail({ to: target.email, subject: notification.subject, text, html }),
      ),
    ),
    pageOnCall(
      notification.severity,
      notification.subject,
      text,
      targets[0],
      notification.source ?? notification.key,
    ),
    postToIncidentChannel(notification.severity, notification.subject, text, targets[0]),
  ]);

  const emailDelivered = emails.some((sent) => sent.delivered);
  const reason = emails.find((sent) => !sent.delivered)?.reason;
  const delivered = emailDelivered || paged === 'paged' || channel === 'paged';

  // Every channel above depends on something that may be part of the outage:
  // the email vendor, or this application reaching its own webhooks. The
  // out-of-band transport is tried whenever none of them carried the alert.
  const needsFallback = !delivered;
  const outOfBand = needsFallback
    ? await sendOutOfBandAlert({
        severity: notification.severity,
        subject: notification.subject,
        text,
        target: targets[0],
        source: notification.source ?? notification.key,
      })
    : 'unconfigured';

  if (needsFallback && notification.publishStatus === true) {
    await publishStatusMirror({
      publishedAt: now.toISOString(),
      status: notification.severity === 'critical' ? 'disrupted' : 'degraded',
      headline: PUBLIC_HEADLINE[notification.severity],
    });
  }

  const reached = delivered || outOfBand === 'paged';
  if (reached) {
    const notice: SentNotice = {
      severity: notification.severity,
      subject: notification.subject,
      atMs: now.getTime(),
      times: (last?.times ?? 0) + 1,
      notified: targets.map((target) => target.handle),
      paged,
      channel,
    };
    const others = (incident.sent ?? []).filter((sent) => !isSameNotice(sent, notification));
    await writeIncident(notification.key, {
      ...incident,
      sent: [notice, ...others].slice(0, MAX_REMEMBERED_NOTICES),
      told: {
        ...incident.told,
        ...Object.fromEntries(
          Object.entries(notification.conditions ?? {}).map(([id, value]) => [
            id,
            { value, seenAtMs: now.getTime() },
          ]),
        ),
      },
    });
  }

  if (!reached) {
    logger.error(
      { key: notification.key, severity: notification.severity, level, reason },
      'Incident alert could NOT be delivered · no human has been told',
    );
  }

  return {
    level,
    notified: targets.map((target) => target.handle),
    delivery: reached ? 'delivered' : 'undeliverable',
    paged,
    channel,
    outOfBand,
    ...(emailDelivered ? {} : { reason }),
  };
}
