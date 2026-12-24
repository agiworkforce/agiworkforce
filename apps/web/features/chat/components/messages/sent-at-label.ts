import { formatDaysAgoLabel } from '@agiworkforce/utils/format';

const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

/**
 * The visible "sent" time of a message: the time alone for today, and how long
 * ago with the time for an earlier day, so a message from another day never
 * reads as if it were sent today.
 */
export function sentAtLabel(sent: Date, now: Date = new Date(), locale?: string): string {
  const time = sent.toLocaleTimeString(locale, TIME);
  if (sent.toDateString() === now.toDateString()) return time;
  return `${formatDaysAgoLabel(sent, now.getTime())}, ${time}`;
}
