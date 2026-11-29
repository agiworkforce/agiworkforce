/** Free spend entry points a kill switch can name. Mirrors the 0441 check. */
export const FREE_USAGE_FEATURES = [
  'chat',
  'background',
  'search',
  'image',
  'voice',
  'sandbox',
  'places',
] as const;
export type FreeUsageFeature = (typeof FREE_USAGE_FEATURES)[number];
