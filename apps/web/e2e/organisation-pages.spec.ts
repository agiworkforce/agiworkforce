import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  BILLING_PLAN_PRICING,
  ENTERPRISE_SSO_COMING_SOON_LABEL,
  MIN_PURCHASABLE_SEATS,
} from '@agiworkforce/types';
import { CONTACT_EMAIL } from '../lib/legal-constants';

/** The pages an organisation reads before it buys: what they show, and that their parts work. */

const PAGES = [
  { route: '/enterprise', windows: 3 },
  { route: '/teams', windows: 1 },
  { route: '/trust', windows: 0 },
  { route: '/security', windows: 0 },
  { route: '/contact-sales', windows: 0 },
  { route: '/integrations', windows: 1 },
  { route: '/connectors', windows: 1 },
  { route: '/connectors/mcp-directory', windows: 0 },
] as const;
const WIDTHS = [320, 390, 768, 1440] as const;
/** A first heading in one size stays near 66px; the hub page sets its first words at 100px. */
const TITLE_MAX_PX = 100;
const TEXT_MIN_PX = 13;

async function open(page: Page, route: string): Promise<void> {
  expect((await page.goto(route))?.status(), route).toBe(200);
  await page.evaluate(() => document.fonts.ready);
}

for (const { route, windows } of PAGES) {
  test(`${route} fits every width, with its windows whole and its text readable`, async ({
    page,
  }) => {
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await open(page, route);
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(main.locator('figure.agi-app')).toHaveCount(windows);

      const measured = await main.evaluate((root) => {
        const viewport = document.documentElement.clientWidth;
        const outside = [...root.querySelectorAll('figure.agi-app, ul, dl, table, form, fieldset')]
          .map((element) => element.getBoundingClientRect())
          .filter((box) => box.width > 0 && (box.left < -1 || box.right > viewport + 1)).length;
        const small = [...root.querySelectorAll('p, li, dd, dt, td, th, a, button, label')]
          .filter((element) => !element.closest('figure.agi-app, .sr-only, .s-tile'))
          .filter((element) => (element as HTMLElement).checkVisibility())
          .filter((element) =>
            [...element.childNodes].some(
              (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
            ),
          )
          .map((element) => Number.parseFloat(getComputedStyle(element).fontSize));
        const levels = [...root.querySelectorAll('h1, h2, h3, h4')].map((heading) =>
          Number(heading.tagName.slice(1)),
        );
        return {
          scroll: document.documentElement.scrollWidth - viewport,
          outside,
          smallest: Math.min(...small),
          title: Number.parseFloat(getComputedStyle(root.querySelector('h1')!).fontSize),
          skipped: levels.some((level, index) => index > 0 && level > (levels[index - 1] ?? 1) + 1),
          cut: [...root.querySelectorAll('[class*="console"] .agi-scene-console-main')].filter(
            (part) => part.scrollHeight > part.clientHeight + 1,
          ).length,
        };
      });
      const where = `${route} at ${width}`;
      expect(measured.scroll, where).toBeLessThanOrEqual(0);
      expect(measured.outside, where).toBe(0);
      expect(measured.smallest, where).toBeGreaterThanOrEqual(TEXT_MIN_PX);
      expect(measured.title, where).toBeLessThanOrEqual(TITLE_MAX_PX);
      expect(measured.skipped, where).toBe(false);
      expect(measured.cut, where).toBe(0);
    }
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`has no serious accessibility fault in ${theme}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme);
    for (const { route } of PAGES) {
      await open(page, route);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const { violations } = await new AxeBuilder({ page: page as never })
        .include('main')
        .exclude('.s-copyline')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        violations
          .filter(({ impact }) => impact === 'serious' || impact === 'critical')
          .map(
            ({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(' ')).join(' | ')}`,
          ),
        `${route} in ${theme}`,
      ).toEqual([]);
    }
  });
}

test('/enterprise: the policy, audit and export parts work', async ({ page }) => {
  await open(page, '/enterprise');
  await page.getByRole('switch', { name: 'Public sharing' }).click();
  await page.getByRole('switch', { name: 'Cloud compute' }).press('Space');
  await page.getByRole('combobox', { name: 'Secrets typed into chat' }).selectOption('block');
  await expect(page.getByText('Off. No new public links.')).toBeVisible();
  const mail = await page
    .getByRole('link', { name: 'Send these settings to sales' })
    .getAttribute('href');
  expect(decodeURIComponent(mail ?? '')).toContain(
    'Cloud: Refused for every member\nPublic links: No new ones',
  );

  await page.getByRole('combobox', { name: 'All outcomes' }).selectOption('denied');
  await expect(page.getByText('Showing the most recent 1.')).toBeVisible();
  await page.getByRole('link', { name: 'Export JSONL' }).click();
  await expect(page).toHaveURL(/#audit-artifact$/u);

  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save these two rows' }).click();
  expect((await saved).suggestedFilename()).toMatch(/^agi-audit-.*\.jsonl$/u);
  await expect(page.getByRole('figure', { name: 'Two rows of an audit export' })).toBeVisible();
});

test('/teams: seats add up, carry over to pricing, and an invitation holds one', async ({
  page,
}) => {
  await open(page, '/teams');
  const choose = page.getByRole('link', { name: 'Choose Team seats' });
  await expect(choose).toHaveAttribute('href', '/pricing#pricing-team-title');
  await page.getByRole('button', { name: 'One Standard seat more' }).click();
  await page.getByRole('button', { name: 'One Premium seat more' }).click();
  const seats = MIN_PURCHASABLE_SEATS + 2;
  const total =
    (MIN_PURCHASABLE_SEATS + 1) * BILLING_PLAN_PRICING.team.monthlyPriceUsd +
    BILLING_PLAN_PRICING.team_premium.monthlyPriceUsd;
  await expect(page.locator('output')).toContainText(`${seats} seats a month`);
  await expect(page.locator('output')).toContainText(`$${total}`);
  await expect(choose).toHaveAttribute('href', `/pricing?seats=${seats}#pricing-team-title`);

  await page.getByRole('button', { name: 'Create invitation' }).click();
  await expect(page.getByText(/^4 seats held: 3 members and 1 invitation\./u)).toBeVisible();
  await page.getByRole('button', { name: /^Revoke invitation/u }).click();
  await expect(page.getByText(/^3 seats held/u)).toBeVisible();
});

test('/trust: a claim is found by word and by state, and the header check answers', async ({
  page,
}) => {
  await open(page, '/trust');
  const find = page.getByRole('searchbox', { name: 'Find a claim' });
  await find.fill('gdpr representative');
  await expect(page.getByText(/^1 of \d+ claims$/u)).toBeVisible();
  await expect(page.getByText('Not appointed', { exact: true })).toBeVisible();
  await expect(page.getByText(/tracked at \/legal\/eu-representative/u)).toBeVisible();
  await find.fill('nothing says this');
  await page.getByRole('button', { name: 'Show every claim' }).click();
  await expect(page.getByText(/^\d+ claims$/u)).toBeVisible();

  await page.getByRole('button', { name: 'Run this check now' }).click();
  await expect(page.getByText(/^Two answers from /u)).toBeVisible();
  await expect(page.getByText('nosniff', { exact: true })).toBeVisible();
  await expect(page.getByText('Different, as /security says.')).toBeVisible();
});

test('/security: a boundary can be marked, and is the one a phone shows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/security');
  const lanes = page.getByRole('group', { name: 'Mark the answers for' });
  await expect(page.getByText('Nothing we operate is in the path.')).toBeVisible();
  await lanes.getByRole('button', { name: 'Cloud' }).click();
  await expect(page.getByText('We host it, so we hold it. Public alpha.')).toBeVisible();
  await expect(page.getByText('Nothing we operate is in the path.')).toBeHidden();
  await expect(page.getByText('Neon Postgres (United States).')).toBeVisible();
});

test('/contact-sales: the answers become a message, and an email alone is enough', async ({
  page,
}) => {
  await open(page, '/contact-sales');
  await expect(page.getByRole('textbox', { name: 'Email address' })).toBeVisible();
  await page.getByLabel('Team size').fill('40');
  await page.getByRole('checkbox', { name: 'CLI' }).check();
  const mail = await page
    .getByRole('link', { name: 'Open in your email app' })
    .getAttribute('href');
  expect(mail).toContain(`mailto:${CONTACT_EMAIL}?`);
  expect(decodeURIComponent(mail ?? '')).toContain('Team size: 40\nSurfaces: CLI\n');
  await expect(page.getByRole('main')).toContainText(
    `single sign-on is ${ENTERPRISE_SSO_COMING_SOON_LABEL}`,
  );
});

test('/integrations: each connection has its command', async ({ page }) => {
  await open(page, '/integrations');
  const command = page.getByRole('button', { name: /^Copy command/u });
  await page.getByRole('radio', { name: 'OpenAI' }).check();
  await expect(command).toContainText('agi login openai');
  await page.getByRole('radio', { name: 'LM Studio' }).check();
  await expect(command).toContainText('agi --provider lmstudio --model <model>');
  await page.getByRole('radio', { name: 'MCP server' }).check();
  await page
    .getByRole('textbox', { name: 'Address', exact: true })
    .fill('https://mcp.example.com/mcp');
  await expect(command).toContainText('agi mcp add my-server --url https://mcp.example.com/mcp');
});

test('/connectors: the approval waits, and the directory can be searched from here', async ({
  page,
}) => {
  await open(page, '/connectors');
  await page.getByRole('button', { name: 'Deny' }).click();
  await expect(page.getByText('Nothing was changed in Linear.')).toBeVisible();
  await page.getByRole('button', { name: 'Ask me again' }).click();
  await page.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(page.getByText('The issue is in Linear.')).toBeVisible();

  const search = page.getByRole('main').getByRole('search');
  await search.getByRole('searchbox').fill('calendar');
  await search.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/\/connectors\/mcp-directory\?q=calendar/u);
});
