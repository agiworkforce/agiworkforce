'use client';

import { useEffect, useState } from 'react';
import { formatDate, formatUpdatedLabel } from '@agiworkforce/utils/format';

const EXACT_DATE_LOCALE = 'en-US';
const EXACT_DATE_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: 'long', timeZone: 'UTC' };

export function UpdatedLabel({ date, initialNow }: { date: string; initialNow: number }) {
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    setNow(Date.now());
  }, []);

  const label = formatUpdatedLabel(date, now);
  if (!label) return null;
  return (
    <time dateTime={date} title={formatDate(date, EXACT_DATE_OPTIONS, EXACT_DATE_LOCALE)}>
      {label}
    </time>
  );
}
