import { FEEDBACK_REPORT_QUEUE_MAX } from '@agiworkforce/cloud-contracts';
import type { TFunction } from 'i18next';
import type { FeedbackDelivery } from '@/services/feedbackQueue';

export interface DeliveryNotice {
  title: string;
  body: string;
  /** Whether the report left the form: the server or the queue holds it now. */
  settled: boolean;
}

/** What became of a report, in the words the person reads. */
export function deliveryNotice(
  delivery: FeedbackDelivery,
  t: TFunction<['settings']>,
): DeliveryNotice {
  switch (delivery.kind) {
    case 'sent':
      return {
        title: t('settings:feedbackReport.sentTitle'),
        body: delivery.pictureLost
          ? t('settings:feedbackReport.sentPictureLost')
          : t('settings:feedbackReport.sentBody'),
        settled: true,
      };
    case 'queued':
      return {
        title: t('settings:feedbackReport.savedTitle'),
        body: t('settings:feedbackReport.savedBody'),
        settled: true,
      };
    case 'rate-limited':
      return {
        title: t('settings:feedbackReport.limitTitle'),
        body: delivery.kept
          ? t('settings:feedbackReport.limitKept')
          : t('settings:feedbackReport.limitTryLater'),
        settled: delivery.kept,
      };
    case 'refused':
      return {
        title: t('settings:feedbackReport.notSentTitle'),
        body: t('settings:feedbackReport.refused'),
        settled: false,
      };
    case 'not-sent':
      return {
        title: t('settings:feedbackReport.notSentTitle'),
        body:
          delivery.reason === 'queue-full'
            ? t('settings:feedbackReport.queueFull', { limit: FEEDBACK_REPORT_QUEUE_MAX })
            : t('settings:feedbackReport.notSentBody'),
        settled: false,
      };
  }
}
