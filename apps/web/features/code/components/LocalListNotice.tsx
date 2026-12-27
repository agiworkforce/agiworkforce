'use client';

import { Archive, type Icon } from '@agiworkforce/icons';
import { NoticeCard, type NoticeCardAction } from '@agiworkforce/ui';
import { CODE_COPY } from '../code-surface';
import styles from '../CloudCodePage.module.css';

export interface LocalListNoticeProps {
  line: string;
  summary: string;
  items: readonly string[];
  icon?: Icon;
  actions?: readonly NoticeCardAction[];
  onDismiss?: (() => void) | undefined;
  testId?: string;
}

/** A status line whose full list sits in a disclosure under it. */
export function LocalListNotice({
  line,
  summary,
  items,
  icon = Archive,
  actions,
  onDismiss,
  testId,
}: LocalListNoticeProps) {
  return (
    <NoticeCard
      role="status"
      className="mb-2"
      data-testid={testId}
      icon={icon}
      title={line}
      actions={actions}
      onDismiss={onDismiss}
      dismissLabel={CODE_COPY.dismiss}
    >
      {items.length > 0 && (
        <details>
          <summary>{summary}</summary>
          <pre className={styles['activityOutput']}>{items.join('\n')}</pre>
        </details>
      )}
    </NoticeCard>
  );
}
