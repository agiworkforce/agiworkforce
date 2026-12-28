import { isProductPath } from '@agiworkforce/types/product-routes';
import { productRewriteOf } from '@/lib/product-rewrites';

/** Whether a visitor gets a page of their own at this address, and a signed-in browser the product. */
export function standsForVisitorsPage(): boolean {
  return productRewriteOf(window.location.pathname) !== null;
}

/** Outside the product a page has words of its own for a visitor and stays. */
export function pageNeedsAccount(): boolean {
  return isProductPath(window.location.pathname) || standsForVisitorsPage();
}
