import { buildMetadata } from '@/lib/seo/metadata';
import { EntryPage } from '@/features/site/entry/EntryPage';
import styles from '@/features/site/entry/statement.module.css';
import {
  OfflineCaptivePortalHint,
  OfflineHeading,
  OfflineLine,
  OfflineStatus,
  OfflineSummary,
} from './OfflineStatus';

export const metadata = buildMetadata({
  title: 'No connection',
  description: 'Chat cannot reach the network right now.',
  path: '/offline',
  robots: { index: false, follow: false },
});

export default function OfflinePage() {
  return (
    <EntryPage>
      <OfflineLine />
      <div className={styles['split']}>
        <OfflineHeading />
        <div className={styles['side']}>
          <OfflineSummary />
          <OfflineStatus />
          <OfflineCaptivePortalHint />
        </div>
      </div>
    </EntryPage>
  );
}
