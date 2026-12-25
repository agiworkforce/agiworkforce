import { daysAgo } from '@agiworkforce/utils/format';
import { translateUi, translateUiPlural } from './translate';

/** How long ago something happened, in the language the app is shown in: "8 days ago". */
export function translateDaysAgo(date: string | number | Date, now?: number): string {
  const ago = daysAgo(date, now);
  if (!ago) return '';
  if (ago.count === 0) return translateUi('common', 'relative.today', 'today');
  return translateUiPlural('common', `relative.${ago.unit}sAgo`, ago.count, {
    one: `{{count}} ${ago.unit} ago`,
    other: `{{count}} ${ago.unit}s ago`,
  });
}

/** `translateDaysAgo` where the phrase stands on its own. */
export function translateDaysAgoLabel(date: string | number | Date, now?: number): string {
  const phrase = translateDaysAgo(date, now);
  return phrase.charAt(0).toLocaleUpperCase() + phrase.slice(1);
}
