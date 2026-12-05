import 'server-only';

import { logger } from '@/lib/logger';

/**
 * The secret ping URL of an external heartbeat monitor. Every detector inside
 * this deployment shares its fate (INFRA-58): when the deployment, its cron
 * scheduler or every alert channel is down, none of them can say so. A
 * heartbeat inverts that: the monitor lives elsewhere and raises an incident
 * when the pings stop, so silence itself becomes the alert.
 */
export const UPTIME_HEARTBEAT_URL_ENV = 'AGI_UPTIME_HEARTBEAT_URL';

/**
 * Appended to the ping URL to report a failure at once instead of waiting for
 * the missed period. Better Stack and Healthchecks.io both read this suffix.
 */
export const HEARTBEAT_FAILURE_SUFFIX = '/fail';

const HEARTBEAT_TIMEOUT_MS = 5_000;

export type HeartbeatSignal = 'alive' | 'failing';

export type HeartbeatOutcome = 'sent' | 'unconfigured' | 'invalid' | 'failed';

type EnvironmentSource = Readonly<Record<string, string | undefined>>;

/** What one health probe run concluded, in the terms the heartbeat needs. */
export interface ProbeHeartbeatInput {
  status: string;
  alerted: boolean;
  severity?: 'critical' | 'warning' | undefined;
  delivery: 'not_needed' | 'delivered' | 'undeliverable';
}

/**
 * A failing heartbeat opens an incident in the external monitor, which reaches
 * the founder by a vendor that shares nothing with this deployment or its
 * email sender. It fails for a critical page (the platform cannot serve) and
 * for any alert no channel delivered; a delivered warning stays alive, so the
 * monitor does not page for what the probe itself treats as business hours.
 * A first miss the probe is still holding sends nothing (null): calling it
 * alive would resolve an open incident whenever the failure streak expired
 * between two runs of a sustained outage, which low-power mode guarantees.
 */
export function heartbeatSignalForProbe(summary: ProbeHeartbeatInput): HeartbeatSignal | null {
  if (!summary.alerted) return summary.status === 'healthy' ? 'alive' : null;
  if (summary.delivery === 'undeliverable') return 'failing';
  return summary.severity === 'critical' ? 'failing' : 'alive';
}

/**
 * The signal a run may send before its alert is dispatched, or null when it
 * depends on whether the alert is delivered. A critical page fails the
 * heartbeat whatever the email does (`heartbeatSignalForProbe`), so it goes out
 * beside the email: a stalled mail provider would otherwise use up the probe's
 * time limit before the external monitor hears, in exactly the outage `/fail`
 * exists for.
 */
export function heartbeatSignalBeforeAlert(
  severity: 'critical' | 'warning',
): HeartbeatSignal | null {
  return severity === 'critical' ? 'failing' : null;
}

/**
 * The URL a signal is sent to, or null when the configured value is not an
 * https URL. The value is a credential (whoever holds it can silence the
 * monitor), so it is never logged.
 */
export function heartbeatUrl(configured: string, signal: HeartbeatSignal): string | null {
  const trimmed = configured.trim();
  if (!URL.canParse(trimmed)) return null;
  const url = new URL(trimmed);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    return null;
  }
  if (signal === 'alive') return url.toString();
  url.pathname = `${url.pathname.replace(/\/+$/u, '')}${HEARTBEAT_FAILURE_SUFFIX}`;
  return url.toString();
}

/**
 * Sends one heartbeat. Carries no body, so nothing about the incident, a user
 * or an account leaves the deployment; the monitor learns only alive or
 * failing. Never throws: a monitor that is down must not fail the probe.
 */
export async function sendUptimeHeartbeat(
  signal: HeartbeatSignal,
  options: { env?: EnvironmentSource; fetchImpl?: typeof fetch } = {},
): Promise<HeartbeatOutcome> {
  const configured = (
    options.env ? options.env[UPTIME_HEARTBEAT_URL_ENV] : process.env['AGI_UPTIME_HEARTBEAT_URL']
  )?.trim();
  if (!configured) return 'unconfigured';
  const target = heartbeatUrl(configured, signal);
  if (!target) {
    logger.error(
      { setting: UPTIME_HEARTBEAT_URL_ENV },
      'Uptime heartbeat URL is not a plain https URL · the external monitor is not being fed',
    );
    return 'invalid';
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(target, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(HEARTBEAT_TIMEOUT_MS),
    });
    if (!response.ok) {
      logger.error(
        { status: response.status, signal },
        'Uptime heartbeat was rejected by the external monitor',
      );
      return 'failed';
    }
    return 'sent';
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.name : 'unknown', signal },
      'Uptime heartbeat could not reach the external monitor',
    );
    return 'failed';
  }
}
