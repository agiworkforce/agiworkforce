import { PRODUCT_BRAND } from '@agiworkforce/types';
import { buildMetadata } from '@/lib/seo/metadata';
import type { ReactNode } from 'react';
import { Action } from '@/features/site/components/Action';
import { EntryPage } from '@/features/site/entry/EntryPage';
import { Hours } from '@/features/site/entry/Hours';
import styles from '@/features/site/entry/statement.module.css';
import { CONTACT_EMAIL, contactMailto } from '@/lib/legal-constants';
import {
  formatMaintenanceEnd,
  formatMaintenanceStart,
  readMaintenanceSchedule,
} from '@/lib/server/service-notices';

export const dynamic = 'force-dynamic';

export const metadata = buildMetadata({
  title: 'Planned maintenance',
  description: `Scheduled maintenance windows for ${PRODUCT_BRAND}.`,
  path: '/maintenance',
  robots: { index: false, follow: false },
});

function MaintenanceStatement({
  headline,
  hours,
  children,
}: {
  headline: string;
  hours?: ReactNode;
  children: ReactNode;
}) {
  return (
    <EntryPage>
      <div className={styles['notice']}>
        <h1 className="s-hero">{headline}</h1>
        {hours}
        <div className={styles['noticeText']}>
          {children}
          <Action href="/status" kind="line" arrow>
            Check live status
          </Action>
        </div>
      </div>
    </EntryPage>
  );
}

export default function MaintenancePage() {
  const schedule = readMaintenanceSchedule();

  if (!schedule) {
    return (
      <MaintenanceStatement headline="No maintenance is scheduled.">
        <p className="s-lead">
          There is no planned maintenance window right now. If something looks wrong, the live
          status page shows what we are seeing.
        </p>
      </MaintenanceStatement>
    );
  }

  const start = formatMaintenanceStart(schedule.window);
  const end = formatMaintenanceEnd(schedule.window);
  const hours = <Hours window={schedule.window} start={start} end={end} />;

  if (schedule.phase === 'upcoming') {
    return (
      <MaintenanceStatement headline="Maintenance is coming up." hours={hours}>
        <p className="s-lead">
          Planned maintenance runs from {start} to {end}. Nothing changes until it starts. New chats
          will be paused while it runs, and open chats may be interrupted.
        </p>
      </MaintenanceStatement>
    );
  }

  return (
    <MaintenanceStatement headline="We’ll be back shortly." hours={hours}>
      <p className="s-lead">
        {PRODUCT_BRAND} is unavailable for new chats while we finish planned maintenance, due to end
        at {end}. This is deliberate, not an outage, and your data is untouched.
      </p>
      <p className="s-small">
        Conversations, projects, and files are stored and unaffected. Anything that was running when
        maintenance started will either have finished or will resume; nothing is discarded because
        of this window. If something looks wrong after we return, write to{' '}
        <a className="s-link" href={contactMailto('Maintenance question')}>
          {CONTACT_EMAIL}
        </a>
        .
      </p>
    </MaintenanceStatement>
  );
}
