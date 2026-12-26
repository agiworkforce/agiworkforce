import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import type { LocalizedPricingCatalog as LocalizedPricingCatalogBody } from '@agiworkforce/cloud-contracts';
import { withTimeout } from '@agiworkforce/utils';
import { checkoutChargesEnabled } from '@/lib/billing/checkout-switch';
import { getLocalizedPricingCatalog } from '@/lib/server/localized-pricing-service';

export const runtime = 'nodejs';

const CHECKOUT_READ_TIMEOUT_MS = 1_500;

/** The prices never wait for a database that hangs, and checkout needs that database anyway. */
async function readCheckoutOpen(): Promise<boolean> {
  try {
    return await withTimeout(checkoutChargesEnabled, CHECKOUT_READ_TIMEOUT_MS);
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const country = request.headers.get('x-vercel-ip-country')?.trim().toUpperCase() || 'US';
  const [prices, checkoutOpen] = await Promise.all([
    getLocalizedPricingCatalog(country),
    readCheckoutOpen(),
  ]);
  const catalog: LocalizedPricingCatalogBody = { ...prices, checkoutOpen };

  return NextResponse.json(catalog, {
    headers: {
      // Short, because the answer says whether people can pay right now.
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=60',
      Vary: 'X-Vercel-IP-Country',
    },
  });
}
