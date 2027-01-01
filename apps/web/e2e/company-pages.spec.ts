import { expect, test, type Page } from '@playwright/test';
import { SUBSCRIPTION_GUIDE } from '../lib/blog-posts';
import { CONTACT_EMAIL, CONTACT_SUBJECTS, FOUNDER_NAME } from '../lib/legal-constants';

const PAGES = [
  { route: '/about', heading: 'About AGI Workforce' },
  { route: '/founder', heading: `${FOUNDER_NAME}.` },
  { route: '/press', heading: 'Company facts and press resources.' },
  { route: '/careers', heading: 'Founder-led, no open roles.' },
  {
    route: '/partners',
    heading: 'No partner program yet, and two ways to work with us now.',
  },
  { route: '/contact', heading: 'Contact us' },
  { route: '/release-notes', heading: 'What shipped, and when.' },
  { route: '/blog', heading: 'Guides to AI models, plans and workflows' },
  { route: SUBSCRIPTION_GUIDE.path, heading: SUBSCRIPTION_GUIDE.title },
] as const;
const WIDTHS = [1440, 768, 390, 320] as const;

/** Mail links cannot open in a test browser, so the address is read instead of followed. */
async function mailOf(page: Page, name: string | RegExp): Promise<URL> {
  const href = await page.getByRole('link', { name }).first().getAttribute('href');
  return new URL(href ?? '');
}

for (const { route, heading } of PAGES) {
  test(`${route} has one title and no sideways scroll at any width`, async ({ page }) => {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toHaveCount(0);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${route} at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
}

test('/about keeps one of its rules open at a time', async ({ page }) => {
  await page.goto('/about');
  const rules = page.locator('#mission details');
  await expect(rules.first()).toHaveAttribute('open', '');
  await rules.nth(1).locator('summary').click();
  await expect(rules.nth(1)).toHaveAttribute('open', '');
  await expect(rules.first()).not.toHaveAttribute('open', '');
});

test('/founder names the subject of the message it opens', async ({ page }) => {
  await page.goto('/founder');
  await page.getByRole('radio', { name: 'A bug' }).check();
  const mail = await mailOf(page, /^Write to/u);
  expect(mail.pathname).toBe(CONTACT_EMAIL);
  expect(mail.searchParams.get('subject')).toBe('A bug');
});

test('/press shows and copies the length that is chosen', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/press');
  const sheet = page.locator('#boilerplate');
  await expect(sheet.locator('[data-length="Short"]')).toBeVisible();
  await expect(sheet.locator('[data-length="Long"]')).toBeHidden();
  await sheet.getByRole('radio', { name: 'Long' }).check();
  await expect(sheet.locator('[data-length="Short"]')).toBeHidden();
  await sheet.getByRole('button', { name: /^Copy/u }).click();
  await expect(sheet.getByRole('button', { name: /^Copied/u })).toBeVisible();
  const taken = await page.evaluate(() => navigator.clipboard.readText());
  expect(taken).toBe(await sheet.locator('[data-length="Long"]').innerText());
});

test('/partners arrives at the form with the choice a link names', async ({ page }) => {
  await page.goto('/partners');
  await page.getByRole('link', { name: /local runtime and model ecosystems/iu }).click();
  const choice = page.getByRole('radio', { name: 'A local runtime or model ecosystem' });
  await expect(choice).toBeChecked();
  await expect(choice).toBeInViewport();
});

test('/contact puts a routed subject into the draft', async ({ page }) => {
  await page.goto('/contact');
  await page.getByText('Legal and privacy requests').click();
  await page.getByRole('button', { name: CONTACT_SUBJECTS.security, exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Subject' })).toHaveValue(
    CONTACT_SUBJECTS.security,
  );
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeFocused();
});

test('the subscription guide works out the reader’s own difference', async ({ page }) => {
  await page.goto(SUBSCRIPTION_GUIDE.path);
  const sum = page.getByRole('form', { name: 'Your own numbers' });
  await sum.getByLabel('Subscriptions you can cancel').fill('2');
  await sum.getByLabel('Each costs a month').fill('30');
  await sum.getByLabel('The plan that replaces them').fill('20');
  await sum.getByLabel('Extra usage and storage').fill('5');
  await expect(sum.getByRole('status')).toContainText('$35.00');
  await expect(sum.getByRole('status')).toContainText('$420.00');
});

test('a missing page answers 404 and its composer finds a page or asks a question', async ({
  page,
}) => {
  const response = await page.goto('/pricing-old');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('That page is not here.');
  await expect(
    page.getByRole('list').filter({ hasText: 'Pricing' }).getByRole('link').first(),
  ).toBeVisible();

  const composer = page.getByRole('main').getByRole('combobox');
  await composer.fill('pricing');
  const options = page.getByRole('main').getByRole('option');
  await expect(options.first()).toContainText('Pricing');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await expect(options.last()).toContainText('Ask in chat');
  await composer.press('Enter');
  await expect(page).toHaveURL(/\/pricing$/u, { timeout: 30_000 });
});
