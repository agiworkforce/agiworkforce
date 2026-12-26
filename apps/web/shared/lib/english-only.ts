/**
 * Set on an area whose text has no translation yet, so a screen reader does not
 * read its English by the rules of the page's language. A dialog is drawn
 * outside its opener and needs its own. Remove it when the area is translated.
 */
export const ENGLISH_ONLY = { lang: 'en', dir: 'ltr' } as const;
