import {
  CHECKOUT_PATH_PATTERN,
  DOCUMENTATION_ADDRESS,
} from '../../src/features/computer-use/commitVocabulary';

/** The address test the policy applies, for a test that asks only about an address. */
export function isCheckoutLikeAddress(url: string): boolean {
  const parsed = new URL(url);
  if (
    DOCUMENTATION_ADDRESS.host.test(parsed.hostname) ||
    DOCUMENTATION_ADDRESS.path.test(parsed.pathname)
  )
    return false;
  return CHECKOUT_PATH_PATTERN.test(`${parsed.pathname}?`);
}
