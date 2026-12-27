export const AGI_WORK_PATH = '/agi-work';
export const AGI_CODE_PATH = '/agi-code';

export const CHAT_ROOT_PATH = '/chat';
const CLOUD_CODE_PATH = '/code';

/**
 * Pages for visitors at whose address a signed-in browser gets the product instead. The address bar
 * keeps the short path, so a path alone does not say which of the two a page is.
 */
const PRODUCT_REWRITES: Readonly<Record<string, string>> = {
  '/': CHAT_ROOT_PATH,
  [AGI_WORK_PATH]: CHAT_ROOT_PATH,
  [AGI_CODE_PATH]: CLOUD_CODE_PATH,
};

/** The product path served at this address to a signed-in browser; null where there is none. */
export function productRewriteOf(pathname: string): string | null {
  return PRODUCT_REWRITES[pathname] ?? null;
}
