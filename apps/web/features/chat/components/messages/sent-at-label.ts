const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

/**
 * The visible "sent" time of a message: the time alone for today, the day and
 * time for an earlier day this year, and the full date for an earlier year, so
 * a message from another day never reads as if it were sent today.
 */
export function sentAtLabel(sent: Date, now: Date = new Date(), locale?: string): string {
  const time = sent.toLocaleTimeString(locale, TIME);
  if (sent.toDateString() === now.toDateString()) return time;
  const date = sent.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    ...(sent.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
  return `${date}, ${time}`;
}
