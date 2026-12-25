import { test, expect, type Page, type ConsoleMessage } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mockAuthProvider } from './lib/mock-auth-provider';

/**
 * Sweeps the surface an enterprise buyer actually walks before signing.
 *
 * Runs against whatever `ENTERPRISE_SWEEP_BASE_URL` points at, defaulting to
 * the local Playwright server, because the question this answers is "what does a customer see",
 * not "what does the branch build". Everything here is a public GET; no
 * credential is used and nothing is written.
 */
const BASE =
  process.env['ENTERPRISE_SWEEP_BASE_URL'] ??
  process.env['PLAYWRIGHT_BASE_URL'] ??
  'http://localhost:3000';

test.beforeEach(async ({ page }) => {
  if (['localhost', '127.0.0.1', '[::1]'].includes(new URL(BASE).hostname)) {
    await mockAuthProvider(page);
  }
});

/** The buyer's path: what it is, what it costs, and whether it survives review. */
const ENTERPRISE_ROUTES = [
  '/enterprise',
  '/teams',
  '/pricing',
  '/trust',
  '/security',
  '/byok',
  '/local',
  '/dpa',
  '/sla',
  '/subprocessors',
  '/data-use',
  '/acceptable-use',
  '/privacy',
  '/terms',
  '/model-licenses',
  '/accessibility',
  '/refund-policy',
  '/contact-sales',
  '/customers',
  '/use-cases',
  '/download',
] as const;

interface PageFailures {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
}

// /download probes these, and each answers 404 when nothing is published or
// GitHub refuses the lookup; the page renders that answer as "not available yet".
const RELEASE_AVAILABILITY_PROBES = new Set([
  '/api/releases/desktop-cloud/latest',
  '/api/releases/cli/latest',
  '/api/download/checksums',
]);

function isUnpublishedReleaseAnswer(message: ConsoleMessage): boolean {
  if (!/status of 404/.test(message.text())) return false;
  try {
    return RELEASE_AVAILABILITY_PROBES.has(new URL(message.location().url).pathname);
  } catch {
    return false;
  }
}

function watch(page: Page): PageFailures {
  const f: PageFailures = { consoleErrors: [], pageErrors: [], failedRequests: [] };
  page.on('console', (m: ConsoleMessage) => {
    if (m.type() !== 'error' || isUnpublishedReleaseAnswer(m)) return;
    f.consoleErrors.push(m.text().slice(0, 200));
  });
  page.on('pageerror', (e) => f.pageErrors.push(String(e).slice(0, 200)));
  page.on('requestfailed', (r) => {
    const url = r.url();
    // Analytics and telemetry beacons fail on a blocked network and say nothing
    // about the page a buyer is reading.
    if (/google-analytics|googletagmanager|clerk-telemetry|vitals\.vercel/.test(url)) return;
    // A route prefetch the router abandons when the page moves on is not a
    // failed request the buyer can see.
    if (r.failure()?.errorText === 'net::ERR_ABORTED' && /[?&]_rsc=/.test(url)) return;
    f.failedRequests.push(`${r.failure()?.errorText ?? 'failed'} ${url.slice(0, 140)}`);
  });
  return f;
}

/**
 * Walks the page to its end and back, so no part still waits hidden for a visitor to reach it. Axe
 * skips what is hidden, and an audit of a page nobody scrolled would pass over most of its text.
 * The header marks itself as scrolled only once the page's scripts run.
 */
async function bringEveryPartIn(page: Page): Promise<void> {
  const atEnd = page.locator('header[data-site][data-scrolled]');
  await expect(async () => {
    await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
      const step = window.innerHeight / 2;
      for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
        window.scrollTo({ top: y, behavior: 'instant' });
        await frame();
        await frame();
      }
    });
    await expect(atEnd).toHaveCount(1, { timeout: 1_000 });
    await expect(page.locator('[data-reveal="wait"]')).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
}

/**
 * Waits until the theme's custom properties have actually painted.
 *
 * Axe compares computed colours. Run it before the token stylesheet applies and
 * `body` is still transparent, so every element is measured against the browser
 * default and a clean page reports about fifty colour-contrast violations that
 * vanish on the next run. That flakiness is worse than no check: it trains you
 * to ignore the result.
 */
async function settleTheme(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const bg = getComputedStyle(document.body).backgroundColor;
      return bg !== '' && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)';
    },
    undefined,
    { timeout: 15_000 },
  );
  await page.evaluate(async () => {
    await document.fonts?.ready;
  });
  await bringEveryPartIn(page);
  // The consent banner fades in late; measured halfway, its text has only part of its contrast.
  await expect(page.getByRole('region', { name: 'Cookie consent', exact: true })).toBeVisible();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  // An animation tied to scrolling follows the page and never finishes, so it is not waited for.
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => {
      const timing = animation.effect?.getComputedTiming();
      return (
        !(animation.timeline instanceof DocumentTimeline) ||
        timing?.iterations === Infinity ||
        animation.playState === 'finished' ||
        animation.playState === 'idle'
      );
    }),
  );
}

test.describe('enterprise buyer surface', () => {
  test('/trust renders fresh request-bound script nonces', async ({ page }) => {
    const failures = watch(page);
    const nonces: string[] = [];
    for (let request = 0; request < 2; request += 1) {
      const response = await page.goto(`${BASE}/trust`, { waitUntil: 'load' });
      expect(response).not.toBeNull();
      expect(response!.status()).toBe(200);
      await settleTheme(page);
      await expect(page.locator('main')).toBeVisible();
      const nonce = /'nonce-([^']+)'/.exec(
        response!.headers()['content-security-policy'] ?? '',
      )?.[1];
      expect(nonce).toBeTruthy();
      const inlineScripts = await page.evaluate(() =>
        Array.from(document.scripts)
          .filter(
            (script) => !script.src && script.type !== 'application/ld+json' && script.text.trim(),
          )
          .map((script) => script.nonce),
      );
      expect(inlineScripts.length).toBeGreaterThan(0);
      expect(inlineScripts.every((scriptNonce) => scriptNonce === nonce)).toBe(true);
      nonces.push(nonce!);
    }
    expect(nonces[0]).not.toBe(nonces[1]);
    expect(failures.pageErrors).toEqual([]);
    expect(failures.failedRequests).toEqual([]);
    expect(failures.consoleErrors).toEqual([]);
  });

  for (const route of ENTERPRISE_ROUTES) {
    test(`${route} renders clean`, async ({ page }) => {
      const failures = watch(page);
      const response = await page.goto(`${BASE}${route}`, { waitUntil: 'load' });

      expect(response, `${route} produced no response`).not.toBeNull();
      expect(response!.status(), `${route} HTTP status`).toBeLessThan(400);

      // Wait for rendered content, not just a parsed document. Reading
      // innerText at domcontentloaded returns the pre-hydration skeleton, a
      // 30-character "Loading" that looks exactly like a broken page.
      await page.locator('h1, h2, main').first().waitFor({ state: 'attached', timeout: 20_000 });
      await expect
        .poll(
          async () =>
            (
              (await page
                .locator('body')
                .innerText()
                .catch(() => '')) || ''
            ).length,
          {
            timeout: 20_000,
          },
        )
        .toBeGreaterThan(200);

      // A page that renders its error boundary is a 200 that failed.
      const body =
        (await page
          .locator('body')
          .innerText()
          .catch(() => '')) || '';
      expect(body).not.toMatch(/Application error: a client-side exception/i);
      expect(body).not.toMatch(/This page could not be found/i);

      expect(failures.pageErrors, `${route} threw`).toEqual([]);
      expect(failures.failedRequests, `${route} had failed requests`).toEqual([]);
      expect(failures.consoleErrors, `${route} logged console errors`).toEqual([]);
    });
  }
});

test.describe('enterprise surface accessibility', () => {
  for (const route of ['/enterprise', '/pricing', '/trust', '/security', '/contact-sales']) {
    test(`${route} has no serious or critical axe violations`, async ({ page }) => {
      await page.goto(`${BASE}${route}`, { waitUntil: 'load' });
      await settleTheme(page);

      // @axe-core/playwright bundles its own Playwright types, which do not
      // structurally match this repo's. The other specs cast the same way.
      const results = await new AxeBuilder({ page: page as never })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === 'serious' || v.impact === 'critical',
      );
      expect(
        blocking.map(
          (v) =>
            `${v.impact}: ${v.id}, ${v.help}: ${v.nodes.map((node) => node.target.join(' ')).join(', ')}`,
        ),
        `${route} accessibility`,
      ).toEqual([]);
    });
  }
});

test.describe('compliance claims stay consistent across pages', () => {
  /**
   * A reviewer reads /enterprise and /trust together. If one claims a
   * certification the other denies, the contradiction is the finding, this is
   * the check the product's own honesty rules exist to enforce, applied to the
   * rendered page rather than to source.
   */
  test('no page claims a certification we do not hold', async ({ page }) => {
    const offenders: string[] = [];
    for (const route of ['/enterprise', '/trust', '/security', '/pricing']) {
      await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
      const text =
        (await page
          .locator('body')
          .innerText()
          .catch(() => '')) || '';

      // Claiming the badge, as opposed to stating it is NOT held. The naive
      // version of this regex matches "ISO 27001, Not certified", because
      // "Not certified" contains "certified": the negation has to be excluded
      // or the check reports every honest disclosure as a violation.
      const claims = (subject: RegExp, verbs: string): boolean => {
        const window = new RegExp(`${subject.source}[^.]{0,80}`, 'gi');
        for (const match of text.match(window) ?? []) {
          if (!new RegExp(`\\b(${verbs})\\b`, 'i').test(match)) continue;
          if (/\b(no|not|never|without|neither|nor|lacks?|absent|pending|planned)\b/i.test(match))
            continue;
          return true;
        }
        return false;
      };
      const soc2Claimed = claims(/\bSOC\s?2\b/, 'certified|compliant|attested');
      const isoClaimed = claims(/\bISO\s?27001\b/, 'certified|compliant');
      const hipaaClaimed = claims(/\bHIPAA\b/, 'compliant|certified|ready');
      if (soc2Claimed) offenders.push(`${route}: claims SOC 2`);
      if (isoClaimed) offenders.push(`${route}: claims ISO 27001`);
      if (hipaaClaimed) offenders.push(`${route}: claims HIPAA`);
    }
    expect(offenders, 'pages claiming certifications the ledger says are not held').toEqual([]);
  });
});
