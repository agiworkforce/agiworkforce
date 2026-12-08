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
  await dialog.getByRole('button', { name: 'More', exact: true }).click();
  await dialog.getByRole('button', { name: 'Plugins', exact: true }).click();

  await expect(dialog.getByRole('group', { name: 'Skills' })).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Connectors' })).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Plugins' })).toBeVisible();
  await expect(dialog.locator('[role="menu"]')).toHaveCount(0);
});

const FOOTER_VIEWPORTS = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
] as const;

test('the footer row is inset to the card content, keeps its words down to 320 and never wraps', async ({
  page,
}) => {
  await signIn(page);
  for (const viewport of FOOTER_VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto('/chat', { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle').catch(() => undefined);

    const edges = await page.evaluate(() => {
      const box = (node: Element | null) => node?.getBoundingClientRect() ?? null;
      const iconOf = (node: Element | null) => node?.querySelector('svg') ?? null;
      const shown = (node: Element | null | undefined) =>
        node ? node.getBoundingClientRect().width > 0 : false;
      const card = document.querySelector('#chat-composer');
      const footer = document.querySelector('.chat-composer-footer');
      const plus = card?.querySelector('.chat-composer-card-controls button') ?? null;
      const project = footer?.querySelector('[data-testid="composer-project-tab"] button') ?? null;
      const approvals = footer?.querySelector('[data-testid="composer-approval-mode"]') ?? null;
      const send = card?.querySelector('.chat-composer-send button:last-child') ?? null;
      const model = card?.querySelector('button[aria-label$=", change model"]') ?? null;
      const effort = card?.querySelector('button[aria-label^="Reasoning effort"]') ?? null;
      const cardBox = box(card ?? null);
      const inside = (node: Element | null) => {
        const nodeBox = box(node);
        return (
          !nodeBox ||
          !cardBox ||
          (nodeBox.left >= cardBox.left - 1 &&
            nodeBox.right <= cardBox.right + 1 &&
            nodeBox.top >= cardBox.top - 1 &&
            nodeBox.bottom <= cardBox.bottom + 1)
        );
      };
      const chevrons = approvals?.querySelectorAll('svg');
      return {
        plusIconLeft: box(iconOf(plus))?.left ?? NaN,
        projectIconLeft: box(iconOf(project))?.left ?? NaN,
        chevronRight: box(chevrons ? (chevrons[chevrons.length - 1] ?? null) : null)?.right ?? NaN,
        sendRight: box(send)?.right ?? NaN,
        projectLabelShown: shown(project?.querySelector('span')),
        approvalsLabelShown: shown(approvals?.querySelector('span')),
        modelInside: inside(model),
        effortInside: inside(effort),
        footerHeight: box(footer ?? null)?.height ?? NaN,
        footerOverflow: (footer?.scrollWidth ?? 0) - (footer?.clientWidth ?? 0),
        cardOverflow: (card?.scrollWidth ?? 0) - (card?.clientWidth ?? 0),
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    const at = `${viewport.width}px`;

    expect(Math.abs(edges.projectIconLeft - edges.plusIconLeft), at).toBeLessThanOrEqual(1);
    expect(Math.abs(edges.chevronRight - edges.sendRight), at).toBeLessThanOrEqual(1);
    expect(edges.modelInside, `${at} model picker stays in the composer`).toBe(true);
    expect(edges.effortInside, `${at} effort picker stays in the composer`).toBe(true);
    expect(edges.footerHeight, `${at} footer stays one row`).toBeLessThanOrEqual(44);
    expect(edges.footerOverflow).toBeLessThanOrEqual(1);
    expect(edges.cardOverflow).toBeLessThanOrEqual(1);
    expect(edges.pageOverflow).toBeLessThanOrEqual(0);
    expect(edges.projectLabelShown, `${at} Project keeps its word`).toBe(true);
    if (viewport.width <= 320) {
      expect(edges.approvalsLabelShown, `${at} approvals shows its symbol only`).toBe(false);
    } else {
      expect(edges.approvalsLabelShown, `${at} approvals keeps its word`).toBe(true);
    }
  }
});
