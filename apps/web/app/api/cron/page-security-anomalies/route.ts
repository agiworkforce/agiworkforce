import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { deploymentEnvironment } from '@/lib/config/runtime-environment';
import { logger } from '@/lib/logger';
import { verifyCronRequest } from '@/lib/server/cron-auth';
import {
  consumePendingSecurityAnomalyCheck,
  markSecurityEventActivity,
} from '@/lib/server/security-event-activity';
import {
  SecurityMonitoringService,
  type AlertEvaluation,
  type AlertStatus,
} from '@/lib/services/security-monitoring-service';
import { clearIncident, notifyIncident } from '@/lib/server/incident/dispatch';
import type { AlertSeverity } from '@/lib/server/incident/pager';

export const runtime = 'nodejs';
export const maxDuration = 60;

const INCIDENT_KEY = 'security-anomaly';

function worstSeverity(triggered: AlertStatus[]): AlertSeverity {
  return triggered.some((alert) => alert.severity === 'critical') ? 'critical' : 'warning';
}

function buildPage(
  severity: AlertSeverity,
  triggered: AlertStatus[],
): { subject: string; text: string } {
  const environment = deploymentEnvironment();
  const names = triggered.map((alert) => alert.alert_name).join(', ');
  const subject = `[AGI ${severity === 'critical' ? 'CRITICAL' : 'WARNING'}] ${environment} security anomaly · ${names}`;
  const text = [
    `Environment: ${environment}`,
    '',
    'TRIGGERED ALERTS',
    ...triggered.map(
      (alert) =>
        `- ${alert.alert_name}: ${alert.current_count}/${alert.threshold} in ${alert.window_minutes}m (${alert.severity})`,
    ),
  ].join('\n');
  return { subject, text };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!verifyCronRequest(request)) {
    logger.warn('Unauthorized security anomaly cron request');
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const pendingActivity = await consumePendingSecurityAnomalyCheck();
  if (pendingActivity === false) {
    return NextResponse.json({ triggered: 0, delivery: 'not_needed' });
  }

  let evaluation: AlertEvaluation;
  try {
    evaluation = await SecurityMonitoringService.evaluateAlerts();
  } catch (error) {
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Security anomaly cron could not evaluate alert thresholds',
    );
    await markSecurityEventActivity();
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }

  const { unevaluated } = evaluation;
  const triggered = evaluation.alerts.filter((alert) => alert.triggered);
  if (triggered.length === 0) {
    if (unevaluated.length > 0) {
      await markSecurityEventActivity();
      return NextResponse.json(
        { triggered: 0, delivery: 'not_needed', unevaluated },
        { status: 500 },
      );
    }
    await clearIncident(INCIDENT_KEY);
    return NextResponse.json({ triggered: 0, delivery: 'not_needed' });
  }

  const severity = worstSeverity(triggered);
  const { subject, text } = buildPage(severity, triggered);
  const { delivery, paged, level, notified } = await notifyIncident({
    key: INCIDENT_KEY,
    severity,
    subject,
    text,
    conditions: Object.fromEntries(
      triggered.map((alert) => [alert.alert_name, alert.current_count / alert.threshold]),
    ),
    publishStatus: false,
  });

  logger.warn(
    { severity, triggered: triggered.length, delivery, paged, level, notified },
    'Security anomaly alert dispatched',
  );

  const finished = delivery === 'delivered' && unevaluated.length === 0;
  if (!finished) await markSecurityEventActivity();

  return NextResponse.json(
    {
      triggered: triggered.length,
      severity,
      delivery,
      paged,
      alerts: triggered,
      ...(unevaluated.length > 0 ? { unevaluated } : {}),
    },
    { status: finished ? 200 : 500 },
  );
}
