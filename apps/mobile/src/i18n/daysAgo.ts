import { daysAgo } from '@agiworkforce/utils/format';
import i18next from 'i18next';

import { translatePlural } from './plural';

/** How long ago something happened, in the language the app is shown in: "8 days ago". */
export function translateDaysAgo(date: string | number | Date, now?: number): string {
  const ago = daysAgo(date, now);
  if (!ago) return '';
  if (ago.count === 0) {
    return i18next.isInitialized
      ? (i18next.t('relative.today', { ns: 'common', defaultValue: 'today' }) as string)
      : 'today';
  }
  return translatePlural('common', `relative.${ago.unit}sAgo`, ago.count, {
    one: `{{count}} ${ago.unit} ago`,
    other: `{{count}} ${ago.unit}s ago`,
  });
}

/** `translateDaysAgo` where the phrase stands on its own. */
export function translateDaysAgoLabel(date: string | number | Date, now?: number): string {
  const phrase = translateDaysAgo(date, now);
  return phrase.charAt(0).toLocaleUpperCase() + phrase.slice(1);
}
