import { RelativeDateText, type RelativeDateTextProps } from './RelativeDateText';

/**
 * A past date on a server-rendered page: "Today", "8 days ago", "1 month ago", counted again in the
 * visitor's browser because the page itself may have been built days earlier. The exact date is in
 * the element for hover, screen readers, search engines and the policy archive.
 */
export function RelativeDate(props: Omit<RelativeDateTextProps, 'initialNow'>) {
  return <RelativeDateText {...props} initialNow={Date.now()} />;
}
