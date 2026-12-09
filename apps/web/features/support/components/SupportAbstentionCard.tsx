'use client';

import { TriangleAlert } from 'lucide-react';
import type { SupportAbstentionView } from '@agiworkforce/cloud-contracts/support';
import { ABSTENTION_HEADING } from '../lib/normalize-answer';
import { renderSupportText } from '../lib/RenderText';
import { SupportCitationList } from './SupportCitationList';
import styles from './SupportWidget.module.css';

export function SupportAbstentionCard({
  abstention,
  onEscalate,
  escalateLabel = 'Send this to a person',
  escalationDisabled = false,
}: {
  abstention: SupportAbstentionView;
  onEscalate?: (() => void) | undefined;
  escalateLabel?: string;
  escalationDisabled?: boolean;
}) {
  return (
    <div
      className={styles['abstention']}
      data-support-message="abstention"
      data-support-abstention-reason={abstention.reason}
    >
      <p className={styles['abstentionHeading']}>
        <TriangleAlert size={14} aria-hidden="true" />
        <span className={styles['abstentionHeadingText']}>
          {ABSTENTION_HEADING[abstention.reason]}
        </span>
      </p>
      <div className={styles['abstentionBody']}>{renderSupportText(abstention.text)}</div>

      <SupportCitationList citations={abstention.citations} label="Where to look" />

      {onEscalate && abstention.escalationOffered ? (
        <div className={styles['cardActions']}>
          <button
            type="button"
            className={styles['ghostButton']}
            onClick={onEscalate}
            disabled={escalationDisabled}
          >
            {escalateLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
