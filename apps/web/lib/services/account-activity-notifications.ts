import 'server-only';

import {
  DEVICE_OPERATING_SYSTEM_NAMES,
  type DeviceOperatingSystem,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { notificationTargetHref } from '@/features/notifications/lib/notification-target';
import { logger } from '@/lib/logger';
import { SITE_URL } from '@/lib/seo/site';
import { sendSecurityAlertEmail } from './notification-email-service';
import { recordNotification, type NotificationInput } from './notification-service';
import {
  identitySecurityEventSpec,
  type IdentitySecurityEventKey,
} from './identity-events/catalogue';

const DEVICES_SETTINGS_SECTION = 'account';

export interface IdentitySecurityNotificationInput {
  userId: string;
  event: IdentitySecurityEventKey;
  /** Distinguishes two notices of the same event; without one they collapse. */
  subjectRef?: string | null;
  /** A whole sentence the call site owns, naming the device, place or key. */
  context?: string | null;
}

export async function notifyIdentitySecurityEvent(
  db: DatabaseAdapter,
  input: IdentitySecurityNotificationInput,
): Promise<void> {
  const spec = identitySecurityEventSpec(input.event);
  const context = input.context?.trim();
  const subjectRef = input.subjectRef?.trim();
  const message = context ? `${spec.message} ${context}` : spec.message;
  const notice: SecurityNotice = {
    userId: input.userId,
    category: spec.category,
    severity: spec.severity,
    title: spec.title,
    message,
    target: { kind: 'settings', id: spec.settingsSection },
    dedupeKey: `identity:${input.event}:${subjectRef || 'account'}`,
  };
  await emailSecurityNotice(db, notice, await recordNotification(db, notice));
}

type SecurityNotice = NotificationInput & {
  target: { kind: 'settings'; id: string };
  dedupeKey: string;
};

/** Emails a security notice where the person keeps those emails on, once per notice. */
async function emailSecurityNotice(
  db: DatabaseAdapter,
  notice: SecurityNotice,
  { recorded, failed }: Awaited<ReturnType<typeof recordNotification>>,
): Promise<void> {
  // Not recorded means one of two things. A duplicate was already announced, and its email went
  // with it. A failed insert announced nothing, so the email is the only notice this change gets.
  if (!recorded && !failed) return;

  const address = await securityAlertEmailAddress(db, notice.userId);
  if (!address) return;
  const href = notificationTargetHref(notice.target.kind, notice.target.id) ?? '/chat';
  await sendSecurityAlertEmail({
    to: address,
    title: notice.title,
    message: notice.message,
    settingsUrl: `${SITE_URL}${href}`,
    idempotencyKey: `${notice.userId}:${notice.dedupeKey}`,
  });
}

const SECURITY_EMAIL_PREFERENCE_KEY = 'emailSecurityAlerts';

async function securityAlertsRequired(db: DatabaseAdapter, userId: string): Promise<boolean> {
  try {
    const [row] = await db.query<{ enrolled: boolean }>(
      `select exists (
                select 1 from public.account_security_enrollments
                 where user_id = $1 and enrolled_at is not null
              ) as enrolled`,
      [userId],
    );
    return row?.enrolled === true;
  } catch (error) {
    logger.warn({ error, userId }, '[notifications] advanced account security state unreadable');
    return false;
  }
}

async function securityAlertEmailAddress(
  db: DatabaseAdapter,
  userId: string,
): Promise<string | null> {
  try {
    const [row] = await db.query<{ opted_out: boolean; email: string | null }>(
      `select coalesce((us.settings -> 'notifications' ->> $2) = 'false', false) as opted_out,
              p.email as email
         from public.profiles as p
         left join public.user_settings as us on us.user_id = p.id
        where p.id = $1
        limit 1`,
      [userId, SECURITY_EMAIL_PREFERENCE_KEY],
    );
    if (!row?.email) return null;
    if (!row.opted_out) return row.email;
    return (await securityAlertsRequired(db, userId)) ? row.email : null;
  } catch (error) {
    logger.warn({ error, userId }, '[notifications] security alert preference unreadable');
    return null;
  }
}

export async function notifyAccountCompromiseContained(
  db: DatabaseAdapter,
  input: {
    userId: string;
    responseId: string;
    sessionsRevoked: number;
    cleanupIncomplete: boolean;
  },
): Promise<void> {
  const notice: SecurityNotice = {
    userId: input.userId,
    category: 'security',
    severity: 'error',
    title: input.cleanupIncomplete
      ? 'Account security response needs attention'
      : 'Account security response',
    message:
      `We signed out ${input.sessionsRevoked} session${input.sessionsRevoked === 1 ? '' : 's'} because your account may be compromised. Check your sign-in methods and devices.` +
      (input.cleanupIncomplete
        ? ' We could not confirm that all cleanup steps finished. Contact support for help with unresolved access.'
        : ''),
    target: { kind: 'settings', id: 'security' },
    dedupeKey: `account-compromise:${input.responseId}`,
  };
  await emailSecurityNotice(db, notice, await recordNotification(db, notice));
}

/** Goes out when the alert is closed, so an owner who did not close it learns of it. */
export async function notifyAccountCompromiseClosed(
  db: DatabaseAdapter,
  input: { userId: string; responseId: string; sessionsEnded: number },
): Promise<void> {
  const notice: SecurityNotice = {
    userId: input.userId,
    category: 'security',
    severity: 'warning',
    title: 'Account security alert closed',
    message: `Someone signed in to your account closed a security alert and signed out ${input.sessionsEnded} other session${input.sessionsEnded === 1 ? '' : 's'}. If that wasn't you, reset your password now and contact support.`,
    target: { kind: 'settings', id: 'security' },
    dedupeKey: `account-compromise-closed:${input.responseId}`,
  };
  await emailSecurityNotice(db, notice, await recordNotification(db, notice));
}

export async function notifyDeviceSignInApproved(
  db: DatabaseAdapter,
  input: { userId: string; deviceRef: string },
): Promise<void> {
  const notice: SecurityNotice = {
    userId: input.userId,
    category: 'security',
    severity: 'warning',
    title: 'A new device signed in to your account',
    message:
      "You approved a device sign-in code. If that wasn't you, unlink the device and check your account security.",
    target: { kind: 'settings', id: DEVICES_SETTINGS_SECTION },
    dedupeKey: `device-sign-in:${input.deviceRef}`,
  };
  await emailSecurityNotice(db, notice, await recordNotification(db, notice));
}

const SURFACE_LABEL: Readonly<Record<string, string>> = {
  desktop: 'The desktop app',
  cli: 'The CLI',
  vscode: 'The VS Code extension',
  chrome: 'The Chrome extension',
  mobile: 'The mobile app',
};

/** In the app only: the sign-in that let this device register was already emailed. */
export async function notifyNewDeviceRegistered(
  db: DatabaseAdapter,
  input: {
    userId: string;
    deviceId: string;
    surface: string;
    name: string | null;
    os: DeviceOperatingSystem;
  },
): Promise<void> {
  const label = input.name?.trim() || SURFACE_LABEL[input.surface] || 'A new device';
  const system = input.os === 'other' ? '' : ` on ${DEVICE_OPERATING_SYSTEM_NAMES[input.os]}`;
  await recordNotification(db, {
    userId: input.userId,
    category: 'security',
    severity: 'warning',
    title: `${label} started using your account`,
    message: `It's signed in to your account${system}. If that wasn't you, unlink it and check your account security.`,
    target: { kind: 'settings', id: DEVICES_SETTINGS_SECTION },
    dedupeKey: `device-registered:${input.deviceId}`,
  });
}

/**
 * A spent credential presented a second time means someone else holds a copy.
 * The device it belonged to is already signed out by the time this is sent.
 */
export async function notifyDeviceCredentialCompromised(
  db: DatabaseAdapter,
  input: { userId: string; sessionRef: string; deviceName: string | null },
): Promise<void> {
  const label = input.deviceName?.trim() || 'A signed-in device';
  const notice: SecurityNotice = {
    userId: input.userId,
    category: 'security',
    severity: 'error',
    title: `${label} was signed out to protect your account`,
    message:
      "Its sign-in was used twice, so someone may have a copy. Sign in on that device again. If you didn't expect this, check your account security.",
    target: { kind: 'settings', id: DEVICES_SETTINGS_SECTION },
    dedupeKey: `device-credential-compromised:${input.sessionRef}`,
  };
  await emailSecurityNotice(db, notice, await recordNotification(db, notice));
}

export async function notifyDeviceDisconnected(
  db: DatabaseAdapter,
  input: { userId: string; deviceId: string; kind: string; name: string | null },
): Promise<void> {
  const label = input.name?.trim() || (input.kind === 'mobile' ? 'A phone' : 'A desktop app');
  await recordNotification(db, {
    userId: input.userId,
    category: 'device',
    severity: 'info',
    title: `${label} was disconnected`,
    message: "It's no longer linked. It must sign in again to reach your chats, Work or files.",
    target: { kind: 'settings', id: DEVICES_SETTINGS_SECTION },
    dedupeKey: `device-disconnected:${input.deviceId}`,
  });
}
