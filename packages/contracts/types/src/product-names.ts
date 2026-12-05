export const PRODUCT_BRAND = 'AGIWORKFORCE';

export const PRODUCT_COPYRIGHT_NAME = 'AGI';

export const COMPANY_SITE_NAME = 'AGI Workforce';

/**
 * Every app's full name, the AGI family name before the product (founder
 * decision D-2026-12-02-15). Use it whole: never prefix it with
 * PRODUCT_COPYRIGHT_NAME, and never type a product name as a literal.
 * Agents names a feature inside the apps, not an app, so it has no prefix.
 */
export const PRODUCT_NAMES = {
  chat: 'AGI Chat',
  mobile: 'AGI Mobile',
  desktop: 'AGI Desktop',
  cli: 'AGI CLI',
  extension: 'AGI Extension',
  code: 'AGI Code',
  work: 'AGI Work',
  agents: 'Agents',
} as const;

export type ProductKey = keyof typeof PRODUCT_NAMES;

export type ProductName = (typeof PRODUCT_NAMES)[ProductKey];

const LETTER_NAMES_WITH_A_VOWEL_SOUND = 'AEFHILMNORSX';

export function productNameWithArticle(product: ProductKey): string {
  const name = PRODUCT_NAMES[product];
  const firstWord = name.split(' ')[0] ?? name;
  const initial = firstWord.charAt(0).toUpperCase();
  const spelledOut = firstWord.length > 1 && firstWord === firstWord.toUpperCase();
  const vowelSound = spelledOut
    ? LETTER_NAMES_WITH_A_VOWEL_SOUND.includes(initial)
    : 'AEIOU'.includes(initial);
  return `${vowelSound ? 'an' : 'a'} ${name}`;
}
