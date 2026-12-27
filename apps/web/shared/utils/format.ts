export {
  formatDate,
  formatDateTime,
  formatRelativeTime,
  formatDaysAgo,
  formatDaysAgoLabel,
  formatCurrency,
  formatNumber,
  formatBytes,
  formatDuration,
  formatPercent,
  truncate,
  formatFileName,
} from '@agiworkforce/utils';

/** A label from a list of choices, put after a comma: "Learn it, new to it". */
export function inPhrase(label: string): string {
  return label.charAt(0).toLowerCase() + label.slice(1);
}

const SHORT_DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const SHORT_DATE_TIME = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** The one form of a day in the app: Dec 26, 2026. */
export function shortDate(date: Date): string {
  return SHORT_DATE.format(date);
}

/** The same with its time: Dec 26, 2026, 7:26 PM. */
export function shortDateTime(date: Date): string {
  return SHORT_DATE_TIME.format(date);
}
