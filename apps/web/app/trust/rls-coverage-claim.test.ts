import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROUTE_ISOLATION_COUNTS } from '@/lib/legal/published-counts';
import { measureRouteIsolation } from '@/lib/legal/route-isolation-counts';

/**
 * Pins the row-level-isolation figure on /trust to what the tree actually
 * contains. Enterprise security reviewers read this claim, and it has gone
 * stale before, so it is measured here rather than maintained by hand.
 *
 * When the published counts differ, start the web app once (next.config.ts
 * writes the file) and commit lib/legal/route-isolation.generated.json. Do not
 * relax the test.
 */

const page = readFileSync(join(process.cwd(), 'app/trust/page.tsx'), 'utf8');

describe('/trust row-level isolation claim', () => {
  it('publishes exactly what the build measures from the tree', () => {
    const measured = measureRouteIsolation(process.cwd());
    expect(ROUTE_ISOLATION_COUNTS).toEqual(measured);
    expect(measured.callerBound + measured.ownerOnly).toBe(measured.databaseBacked);
    expect(measured.callerBound).toBeLessThan(measured.databaseBacked);
    expect(page).not.toContain("export const dynamic = 'force-static';");
    expect(page).not.toContain('measureRouteIsolation');
  }, 60_000);

  it('renders the caller-bound routes from that measurement', () => {
    expect(page).toContain(
      '${ROUTE_ISOLATION.callerBound} of ${ROUTE_ISOLATION.databaseBacked} database-backed',
    );
  });

  it('says how many of those can also reach the owner connection', () => {
    expect(page).toContain(
      '${ROUTE_ISOLATION.callerBoundAndOwner} of the ${ROUTE_ISOLATION.callerBound} can also reach the owner connection',
    );
  });

  it('renders the routes that reach only the owner connection from that measurement', () => {
    expect(page).toContain(
      'The other ${ROUTE_ISOLATION.ownerOnly} reach the database only as its owner',
    );
  });

  it('says that the count is what a route can reach, not what a request used', () => {
    expect(page).toContain(
      'It says which connections a route can reach, not which one a given query used',
    );
  });

  it('does not promise a figure that another page has to carry', () => {
    expect(page).not.toContain('The exact figure and the covered surfaces are on /security');
  });
});
