import { expect, test, type Locator, type Page } from '@playwright/test';

import { signIn } from './qa-capability-harness';

const PRIVACY_PATH = '/settings/privacy';
const TIME_FOCUS_PATH = '/settings/time-focus';
const HAND_BACK_SETTLE_MS = 100;

interface OpenSettings {
  dialog: Locator;
  pane: Locator;
}

async function openSettings(page: Page, path: string): Promise<OpenSettings> {
  await page.goto(path, { waitUntil: 'domcontentloaded' });
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/chat/);
  return { dialog, pane: dialog.locator('#settings-pane') };
}

async function searchFor(
  dialog: Locator,
  query: string,
  section: string,
  ...further: string[]
): Promise<Locator> {
  await dialog.getByRole('searchbox', { name: 'Search settings' }).fill(query);
  const results = dialog
    .getByRole('navigation', { name: 'Settings navigation' })
    .locator('button[aria-controls="settings-pane"]');
  await expect(results).toHaveText([section, ...further]);
  return results.first();
}

async function expectRevealed(control: Locator): Promise<void> {
  await expect(control).toBeFocused();
  await expect(control).toBeInViewport({ ratio: 1 });
}

/**
 * A closing prompt hands focus back a task after it leaves the page, so a
 * focus read taken the moment the prompt is gone can still be the state the
 * hand-back is about to replace.
 */
async function afterPromptHandsFocusBack(page: Page): Promise<void> {
  await page.evaluate(
    (settle) => new Promise<void>((resolve) => window.setTimeout(resolve, settle)),
    HAND_BACK_SETTLE_MS,
  );
}

test.describe('settings search', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('"font" finds General, which holds Appearance, and a click lands on the Chat font control', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const { dialog, pane } = await openSettings(page, PRIVACY_PATH);
    const generalEntry = await searchFor(dialog, 'font', 'General');

    await generalEntry.click();

    await expect(generalEntry).toHaveAttribute('aria-current', 'page');
    await expectRevealed(pane.getByRole('combobox', { name: 'Chat font', exact: true }));
  });

  test('"delete account" finds Account, and a click lands on that row', async ({ page }) => {
    test.setTimeout(120_000);

    const { dialog, pane } = await openSettings(page, PRIVACY_PATH);
    const accountEntry = await searchFor(dialog, 'delete account', 'Account');

    await accountEntry.click();

    await expect(accountEntry).toHaveAttribute('aria-current', 'page');
    await expect(pane.getByText('Delete account', { exact: true })).toBeInViewport({ ratio: 1 });
  });

  test('"security" finds Account, which holds Security, and a click lands on its heading in view', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const { dialog, pane } = await openSettings(page, PRIVACY_PATH);
    const accountEntry = await searchFor(dialog, 'security', 'Account', 'Notifications');

    await accountEntry.click();

    // Account loads above Security for a moment longer, and the pane must keep the
    // heading in view as it grows rather than send the person back to the top.
    await expectRevealed(pane.getByRole('heading', { name: 'Security', level: 2 }));
    await page.waitForTimeout(3_000);
    await expect(pane.getByRole('heading', { name: 'Security', level: 2 })).toBeInViewport({
      ratio: 1,
    });
  });

  test('"text size" finds General and the keyboard lands on the Chat text size control', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const { dialog, pane } = await openSettings(page, PRIVACY_PATH);
    const generalEntry = await searchFor(dialog, 'text size', 'General');

    await page.keyboard.press('Tab');
    await expect(generalEntry).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(generalEntry).toHaveAttribute('aria-current', 'page');
    await expectRevealed(pane.getByRole('combobox', { name: 'Chat text size', exact: true }));
  });

  test('a section-level query opens General without moving focus to a control', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const { dialog, pane } = await openSettings(page, PRIVACY_PATH);
    const general = await searchFor(dialog, 'profile', 'General');

    await general.click();

    await expect(general).toHaveAttribute('aria-current', 'page');
    await expect(
      pane.getByRole('combobox', { name: 'Reasoning effort', exact: true }),
    ).toBeAttached();
    await expect(general).toBeFocused();
  });

  test('the unsaved-changes prompt still guards the jump, and Discard lands on the control', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const { dialog, pane } = await openSettings(page, TIME_FOCUS_PATH);
    const quietHours = pane.getByRole('switch', { name: 'Quiet hours' });
    await expect(quietHours).toBeEnabled({ timeout: 20_000 });
    const stored = await quietHours.isChecked();

    await quietHours.click();
    await expect(quietHours).toBeChecked({ checked: !stored });

    const generalEntry = await searchFor(dialog, 'font', 'General');
    const prompt = page.getByRole('alertdialog');
    const chatFont = pane.getByRole('combobox', { name: 'Chat font', exact: true });

    await generalEntry.click();
    await expect(prompt).toBeVisible();
    await prompt.getByRole('button', { name: 'Keep editing' }).click();
    await expect(prompt).toBeHidden();
    await afterPromptHandsFocusBack(page);

    await expect(quietHours).toBeChecked({ checked: !stored });
    await expect(chatFont).toHaveCount(0);
    await expect(generalEntry).toBeFocused();

    await generalEntry.click();
    await expect(prompt).toBeVisible();
    await prompt.getByRole('button', { name: 'Discard' }).click();
    await expect(prompt).toBeHidden();
    await afterPromptHandsFocusBack(page);

    await expect(generalEntry).toHaveAttribute('aria-current', 'page');
    await expectRevealed(chatFont);

    await dialog.getByRole('searchbox', { name: 'Search settings' }).fill('');
    await dialog.getByRole('button', { name: 'Wellbeing', exact: true }).click();
    await expect(quietHours).toBeEnabled({ timeout: 20_000 });
    await expect(quietHours).toBeChecked({ checked: stored });
  });
});

test.describe('an old address that names a stacked section', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('/settings/security opens Account with the Security heading in view once Account has loaded', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const { pane } = await openSettings(page, '/settings/security');
    const heading = pane.getByRole('heading', { name: 'Security', level: 2 });
    await expect(heading).toBeInViewport({ ratio: 1 });
    await page.waitForLoadState('networkidle');
    await expect(heading).toBeInViewport({ ratio: 1 });
  });
});
