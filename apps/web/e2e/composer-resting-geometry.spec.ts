import { expect, test } from '@playwright/test';
import { signIn } from './qa-capability-harness';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'narrow phone', width: 375, height: 667 },
] as const;

interface ComposerGeometry {
  cardHeight: number;
  rowHeight: number;
  rowClientWidth: number;
  rowScrollWidth: number;
  bottoms: number[];
  backdropFilter: string;
  footerInsideCard: boolean;
  footerGap: number;
  footerHeight: number;
  footerClientWidth: number;
  footerScrollWidth: number;
}

test('an existing chat keeps the resting composer on one line', async ({ page }) => {
  await signIn(page);
  await page.goto('/chat', { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle').catch(() => undefined);

  const conversationHref = await page
    .locator('a[href^="/chat/"]')
    .evaluateAll((links) =>
      links
        .map((link) => link.getAttribute('href'))
        .find((href) => href && /^\/chat\/[0-9a-f-]{36}$/.test(href)),
    );
  expect(conversationHref, 'the QA account needs at least one existing conversation').toBeTruthy();

  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto(conversationHref!, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const composer = page.locator('#chat-composer');
    await expect(composer).toBeVisible();

    const geometry: ComposerGeometry = await composer.evaluate((card) => {
      const row = card.querySelector<HTMLElement>('.chat-composer-row');
      const field = card.querySelector<HTMLElement>('.chat-composer-field');
      const send = card.querySelector<HTMLElement>('.chat-composer-send');
      const footer = document.querySelector<HTMLElement>('.chat-composer-footer');
      if (!row || !field || !send || !footer) {
        throw new Error('composer controls did not render');
      }
      const cardBox = card.getBoundingClientRect();
      const footerBox = footer.getBoundingClientRect();
      return {
        cardHeight: cardBox.height,
        rowHeight: row.getBoundingClientRect().height,
        rowClientWidth: row.clientWidth,
        rowScrollWidth: row.scrollWidth,
        bottoms: [field, send].map((node) => node.getBoundingClientRect().bottom),
        backdropFilter: getComputedStyle(card).backdropFilter,
        footerInsideCard: card.contains(footer),
        footerGap: footerBox.top - cardBox.bottom,
        footerHeight: footerBox.height,
        footerClientWidth: footer.clientWidth,
        footerScrollWidth: footer.scrollWidth,
      };
    });

    expect(
      geometry.cardHeight,
      `${viewport.name} composer should stay within the 48–52px parity band`,
    ).toBeGreaterThanOrEqual(48);
    expect(geometry.cardHeight).toBeLessThanOrEqual(52);
    expect(geometry.rowHeight).toBeLessThanOrEqual(38);
    expect(geometry.rowScrollWidth).toBeLessThanOrEqual(geometry.rowClientWidth + 1);
    expect(Math.max(...geometry.bottoms) - Math.min(...geometry.bottoms)).toBeLessThanOrEqual(1);
    expect(geometry.backdropFilter).toBe('none');
    // Design revision 2, D-1: one footer row of controls under the card.
    expect(geometry.footerInsideCard).toBe(false);
    expect(geometry.footerGap).toBeGreaterThanOrEqual(0);
    expect(geometry.footerHeight, `${viewport.name} footer should be one row`).toBeLessThanOrEqual(
      44,
    );
    expect(geometry.footerScrollWidth).toBeLessThanOrEqual(geometry.footerClientWidth + 1);
  }
});

test('composer options expose labelled groups without nested menus', async ({ page }) => {
  await signIn(page);
  await page.goto('/chat', { waitUntil: 'domcontentloaded' });

  await page.getByRole('button', { name: /^Add attachments and tools/ }).click();
  const dialog = page.getByRole('dialog', { name: 'More composer options' });
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: 'Skills', exact: true }).click();
  await dialog.getByRole('button', { name: 'Connectors', exact: true }).click();
  await dialog.getByRole('button', { name: 'Plugins', exact: true }).click();

  await expect(dialog.getByRole('group', { name: 'Skills' })).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Connectors' })).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Plugins' })).toBeVisible();
  await expect(dialog.locator('[role="menu"]')).toHaveCount(0);
});

test('the footer row is inset to the card content and never wraps', async ({ page }) => {
  await signIn(page);
  for (const viewport of VIEWPORTS) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/chat', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const edges = await page.evaluate(() => {
      const left = (node: Element | null) => node?.getBoundingClientRect().left ?? NaN;
      const right = (node: Element | null) => node?.getBoundingClientRect().right ?? NaN;
      const iconOf = (node: Element | null) => node?.querySelector('svg') ?? null;
      const footer = document.querySelector('.chat-composer-footer');
      const plus = document.querySelector('#chat-composer .chat-composer-card-controls button');
      const project = footer?.querySelector(
        '[data-testid="composer-work-bar"] button, [data-testid="composer-project-tab"] button',
      );
      const approvals = footer?.querySelector('[data-testid="composer-approval-mode"]');
      const send = document.querySelector('#chat-composer .chat-composer-send button:last-child');
      const chevrons = approvals?.querySelectorAll('svg');
      return {
        plusIconLeft: left(iconOf(plus ?? null)),
        projectIconLeft: left(iconOf(project ?? null)),
        chevronRight: right(chevrons ? (chevrons[chevrons.length - 1] ?? null) : null),
        sendRight: right(send ?? null),
        footerHeight: footer?.getBoundingClientRect().height ?? NaN,
        footerScrollWidth: footer?.scrollWidth ?? NaN,
        footerClientWidth: footer?.clientWidth ?? NaN,
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });

    expect(Math.abs(edges.projectIconLeft - edges.plusIconLeft), viewport.name).toBeLessThanOrEqual(
      1,
    );
    expect(Math.abs(edges.chevronRight - edges.sendRight), viewport.name).toBeLessThanOrEqual(1);
    expect(edges.footerHeight, `${viewport.name} footer stays one row`).toBeLessThanOrEqual(44);
    expect(edges.pageOverflow).toBeLessThanOrEqual(0);
  }
});
