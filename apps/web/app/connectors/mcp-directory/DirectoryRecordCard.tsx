import Link from 'next/link';

import styles from '@/features/site/organisations/directory.module.css';
import type { DirectoryRecord } from '@/lib/connectors/directory/types';
import { DirectoryCardIcon, DirectoryMonogram } from './DirectoryCardIcon';
import { BADGE_LABELS, directoryIconHref, directoryRecordPath } from './directory-public';

function toolCount(record: DirectoryRecord): string | null {
  const count = record.toolNames.length;
  if (count === 0) return null;
  return `${count} ${count === 1 ? 'tool' : 'tools'}`;
}

export function DirectoryRecordCard({ record }: { record: DirectoryRecord }) {
  const icon = directoryIconHref(record);
  const tools = toolCount(record);
  const description = record.description.trim();

  return (
    <li className={styles['record']}>
      {icon ? (
        <DirectoryCardIcon src={icon} monogram={record.monogram} />
      ) : (
        <DirectoryMonogram>{record.monogram}</DirectoryMonogram>
      )}
      <div className={styles['what']}>
        <h3 className="line-clamp-2" title={record.name}>
          <Link href={directoryRecordPath(record.id)} prefetch={false}>
            {record.name}
          </Link>
        </h3>
        {description ? <p className="line-clamp-2">{description}</p> : null}
      </div>
      <div className={styles['meta']}>
        <span className={styles['publisher']}>{record.publisher}</span>
        <span className="s-chip">{BADGE_LABELS[record.badge]}</span>
        <span className={styles['tools']}>{tools}</span>
      </div>
    </li>
  );
}
