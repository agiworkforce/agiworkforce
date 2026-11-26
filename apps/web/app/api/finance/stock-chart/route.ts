import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { STOCK_QUOTE_CHART_RANGES, STOCK_QUOTE_SYMBOL_PATTERN } from '@agiworkforce/types';
import { getClerkAuthUser } from '@/lib/api-auth';
import { withErrorHandler } from '@/lib/error-handler';
import { withRateLimit } from '@/lib/rate-limit';
import { resolveStockQuoteProvider } from '@/lib/services/stock-quote/stock-quote-tool-service';

export const runtime = 'nodejs';

const CACHE = { 'Cache-Control': 'private, max-age=60' };

async function handleGet(request: NextRequest): Promise<Response> {
  const limited = await withRateLimit(request, 'stock-chart');
  if (limited) return limited;
  await getClerkAuthUser(request);

  const symbol = (request.nextUrl.searchParams.get('symbol') ?? '').toUpperCase();
  const range = request.nextUrl.searchParams.get('range') ?? '';
  if (!STOCK_QUOTE_SYMBOL_PATTERN.test(symbol)) {
    return NextResponse.json({ error: 'Unknown ticker.' }, { status: 400 });
  }
  if (!(STOCK_QUOTE_CHART_RANGES as readonly string[]).includes(range)) {
    return NextResponse.json({ error: 'Unknown range.' }, { status: 400 });
  }

  const provider = resolveStockQuoteProvider();
  if (!provider) {
    return NextResponse.json({ error: 'Stock charts are not available.' }, { status: 503 });
  }
  try {
    const chart = await provider.chart(
      symbol,
      range as (typeof STOCK_QUOTE_CHART_RANGES)[number],
      AbortSignal.timeout(8000),
    );
    return NextResponse.json({ chart }, { headers: CACHE });
  } catch {
    return NextResponse.json(
      { error: 'The market data service could not be reached.' },
      { status: 502 },
    );
  }
}

export const GET = withErrorHandler(handleGet);
