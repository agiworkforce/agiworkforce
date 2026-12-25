'use client';

import { useEffect, useState } from 'react';
import { formatDate, formatDaysAgo, formatDaysAgoLabel } from '@agiworkforce/utils/format';

const EXACT_DATE_LOCALE = 'en-US';
const EXACT_DATE_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: 'long', timeZone: 'UTC' };

export interface RelativeDateTextProps {
  date: string;
  /** The server's clock when it rendered, so the first client render matches it. */
  initialNow: number;
  /** Lower case, for the middle of a sentence. */
  inline?: boolean;
}

export function RelativeDateText({ date, initialNow, inline = false }: RelativeDateTextProps) {
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    setNow(Date.now());
  }, []);

  const label = inline ? formatDaysAgo(date, now) : formatDaysAgoLabel(date, now);
  if (!label) return null;
  return (
    <time dateTime={date} title={formatDate(date, EXACT_DATE_OPTIONS, EXACT_DATE_LOCALE)}>
      {label}
    </time>
  );
}
