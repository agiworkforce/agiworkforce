import 'server-only';

import { MOBILE_PRODUCT_UPDATE_EVENT_TYPE } from '@agiworkforce/cloud-contracts';
import type {
  ImprovementIssueKind,
  ImprovementIssueStatus,
  ImprovementReleaseState,
  ImprovementSurface,
} from '@agiworkforce/cloud-contracts/improvement';

import {
  ownerMayRunUnattendedSql,
  UNATTENDED_RUN_DENIED_STATUSES,
} from '@/lib/auth/account-lifecycle';
import type { JobHandler } from '@/lib/jobs/job-drain';
import { PermanentJobError } from '@/lib/jobs/job-service';
import { logger } from '@/lib/logger';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import { insertNotification } from '@/lib/services/notification-service';
import { sendPushToUser } from '@/lib/services/push-notification-service';

import { REPORT_SENDER_SQL } from '../intake/sources';
import {
  customerStatusOf,
  fixIsWithReporter,
  REPORT_PROGRESS_SQL,
  reportSubject,
} from '../reporter/reported-problems';
import { improvementEngineOn, readImprovementSettings } from '../settings';

/**
 * Tells one person that a fix for what they reported is in the app they use. The release is
 * read again when the notice goes out, not when it was queued: a fix taken back in between is
 * never announced. One notice per person and problem, however many times they reported it.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface NoticeRow {
  user_id: string | null;
  subject: string | null;
  message: string;
  surface: ImprovementSurface;
  suspicious: boolean;
  notified: boolean;
  issue_id: string | null;
  issue_kind: ImprovementIssueKind | null;
  issue_status: ImprovementIssueStatus | null;
  fix_merged: boolean;
  release_state: ImprovementReleaseState | null;
  released_on: ImprovementSurface | null;
  version: string | null;
  account_open: boolean;
}

/** Where the fix is, in the words the person knows the app by. */
const APP_NAME: Readonly<Record<ImprovementSurface, string>> = {
  web: 'the web app',
  desktop: 'the desktop app',
  mobile: 'the mobile app',
  chrome: 'the Chrome extension',
  vscode: 'the VS Code extension',
  cli: 'the command-line app',
  other: 'the product',
};

/** What the web serves is always the newest; an installed app has the fix only from its version on. */
function whereItIs(row: NoticeRow, app: string): string {
  return row.released_on === 'web' || !row.version
    ? `in ${app} now.`
    : `in version ${row.version} of ${app}. Update it if you have an older one.`;
}

function noticeCopy(row: NoticeRow): { title: string; message: string } {
  const app = APP_NAME[row.surface];
  // Their own words can describe a weakness, and a notice is read by whoever holds the phone.
  if (row.issue_kind === 'security') {
    return {
      title: 'There is news about something you reported',
      message: `Your report led to a change ${whereItIs(row, app)} Thank you for sending it.`,
    };
  }
  const what = `“${reportSubject(row.subject, row.message)}”`;
  const where = whereItIs(row, app);
  if (row.issue_kind === 'feature_request') {
    return { title: 'Something you asked for is here', message: `${what} is ${where}` };
  }
  return {
    // The release was seen; whether it holds is what the watch after it finds out.
    title: 'A fix for a problem you reported is out',
    message: `A fix for ${what} is ${where} If it still happens, say so in Settings, Help.`,
  };
}

export const notifyReporterJob: JobHandler = async ({ db, job }) => {
  const reportId = job.payload['reportId'];
  if (typeof reportId !== 'string' || !UUID.test(reportId)) {
    throw new PermanentJobError('The notice names no report');
  }
  if (!(await improvementEngineOn(db))) return { told: false, why: 'engine_off' };
  if (!(await readImprovementSettings(db)).notifyReporters) return { told: false, why: 'off' };

  const [row] = await db.query<NoticeRow>(
    `select source.user_id, source.subject, source.message, r.surface, r.suspicious,
            r.customer_notified_at is not null as notified, i.id as issue_id, i.kind as issue_kind,
            i.status as issue_status, fix.id is not null as fix_merged,
            live.state as release_state, live.surface as released_on, live.version,
            ${ownerMayRunUnattendedSql('source.user_id', 2)} as account_open
       from public.improvement_reports r
       join lateral (
         select ${REPORT_SENDER_SQL} as user_id, null::text as subject, f.message
           from public.feedback f where f.id = r.feedback_id
         union all
         select ${REPORT_SENDER_SQL} as user_id, t.subject, t.message
           from public.support_tickets t where t.id = r.ticket_id
       ) source on true
       ${REPORT_PROGRESS_SQL}
      where r.id = $1::uuid`,
    [reportId, UNATTENDED_RUN_DENIED_STATUSES],
  );
  if (!row?.user_id || !row.issue_id) return { told: false, why: 'nobody' };
  if (row.notified) return { told: false, why: 'already' };
  if (row.suspicious || !row.account_open) return { told: false, why: 'withheld' };
  const status = customerStatusOf({
    issueKind: row.issue_kind,
    issueStatus: row.issue_status,
    fixMerged: row.fix_merged,
    releaseState: row.release_state,
  });
  // A release row for their own app, always: "fixed" without one is not something we saw.
  if (row.release_state !== 'released' || !fixIsWithReporter(status)) {
    return { told: false, why: 'not_released' };
  }

  const { title, message } = noticeCopy(row);
  const written = await insertNotification(
    createClaimedUserScopedDb(db, { userId: row.user_id, organizationId: null }),
    {
      userId: row.user_id,
      category: 'general',
      severity: 'success',
      title,
      message,
      target: { kind: 'settings', id: 'help' },
      dedupeKey: `improvement-fixed:${row.issue_id}`,
    },
  );
  await db.execute(
    `update public.improvement_reports set customer_notified_at = now()
      where id = $1::uuid and customer_notified_at is null`,
    [reportId],
  );
  if (written !== 'inserted') return { told: false, why: 'already' };

  // Only a device whose owner asked for product updates is pushed to, and quiet hours hold it.
  // The notice is already in the feed, so a push that cannot leave costs nothing.
  const push = await sendPushToUser(
    row.user_id,
    { title, body: message, data: { type: MOBILE_PRODUCT_UPDATE_EVENT_TYPE } },
    { expo: true, web: false },
  ).catch((error: unknown) => {
    logger.warn({ error }, '[improvement] a fix notice was stored and not pushed');
    return null;
  });
  return { told: true, pushed: push?.sent ?? 0 };
};
