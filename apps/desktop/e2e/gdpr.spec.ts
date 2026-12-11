import { test, expect, type Locator, type Page, type Request } from '@playwright/test';
import { injectMockCloudAuth } from './utils/mock-cloud-auth';
import { expectCloudShellReady, mockCloudApi } from './utils/mock-cloud-api';

// The device analytics client and its consent panel were removed with the legacy harness
// (6fe0bc12f8), so a signed-in Cloud user's Privacy settings carry the Cloud account's
// access, portability and erasure controls. These tests drive those controls end to end.

interface NativeCall {
  cmd: string;
  args: unknown;
  headers?: Record<string, string>;
}

async function gotoShell(page: Page): Promise<void> {
  await injectMockCloudAuth(page);
  await mockCloudApi(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expectCloudShellReady(page);
}

const SECTION_LOAD_TIMEOUT = 30000;

async function openPrivacySettings(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog').filter({ hasText: 'Settings' });
  await expect(dialog).toBeVisible();
  await expect(async () => {
    await dialog.getByRole('button', { name: 'Privacy', exact: true }).click();
    await expect(dialog.getByRole('heading', { name: 'Cloud data & privacy' })).toBeVisible({
      timeout: 10000,
    });
  }).toPass({ timeout: SECTION_LOAD_TIMEOUT });
  await expect(dialog.getByRole('heading', { name: 'Export Cloud account data' })).toBeVisible({
    timeout: SECTION_LOAD_TIMEOUT,
  });
  return dialog;
}

/**
 * Answers the native dialog, file and window commands these controls make. It is installed
 * after the shell has booted: the app reads its runtime once at start-up, so it stays in
 * browser mode and only the commands under test reach this host.
 */
async function stubNativeHost(page: Page, savePath: string | null): Promise<void> {
  await page.evaluate((chosenPath) => {
    const calls: NativeCall[] = [];
    const host = window as unknown as Record<string, unknown>;
    host['__gdprNativeCalls'] = calls;
    host['__TAURI_INTERNALS__'] = {
      transformCallback: () => 0,
      invoke: async (
        cmd: string,
        args: unknown,
        options?: { headers?: Record<string, string> },
      ): Promise<unknown> => {
        if (cmd === 'plugin:fs|write_text_file') {
          calls.push({
            cmd,
            args: new TextDecoder().decode(args as Uint8Array),
            headers: options?.headers,
          });
          return null;
        }
        calls.push({ cmd, args });
        if (cmd === 'plugin:dialog|save') return chosenPath;
        if (cmd === 'plugin:window|get_all_windows') return [];
        if (cmd === 'plugin:webview|create_webview_window') return null;
        throw new Error(`Unexpected native command in the GDPR e2e: ${cmd}`);
      },
    };
  }, savePath);
}

async function nativeCalls(page: Page): Promise<NativeCall[]> {
  return page.evaluate(
    () => (window as unknown as Record<string, NativeCall[]>)['__gdprNativeCalls'] ?? [],
  );
}

test.describe('GDPR privacy controls', () => {
  test.setTimeout(90000);

  test.beforeEach(async ({ page }) => {
    await gotoShell(page);
  });

  test('Privacy settings expose the Cloud access, portability and erasure controls', async ({
    page,
  }) => {
    const dialog = await openPrivacySettings(page);

    await expect(
      dialog.getByRole('heading', { name: 'Cloud account data', exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByText('They never export or delete Local chats, device files, or provider keys.', {
        exact: false,
      }),
    ).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Export Cloud data' })).toBeEnabled();
    await expect(dialog.getByRole('heading', { name: 'Account and deletion' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Manage Cloud privacy' })).toBeEnabled();

    // The retired device analytics consent store must not come back without its controls.
    const retiredStores = await page.evaluate(() => [
      window.localStorage.getItem('privacy_consent'),
      window.localStorage.getItem('analytics_config'),
    ]);
    expect(retiredStores).toEqual([null, null]);
  });

  test('Articles 15 and 20: Export Cloud data saves the authenticated account export', async ({
    page,
  }) => {
    const exportBody = JSON.stringify({
      export_date: '2026-12-10T00:00:00.000Z',
      profile: { email: 'e2e@example.test' },
      subscription: { plan: 'max' },
    });
    let exportRequest: Request | null = null;
    await page.route('**/api/user/export**', (route) => {
      exportRequest = route.request();
      return route.fulfill({
        status: 200,
        headers: { 'content-type': 'application/octet-stream' },
        body: exportBody,
      });
    });

    const dialog = await openPrivacySettings(page);
    await stubNativeHost(page, '/tmp/agi-cloud-export.json');
    await dialog.getByRole('button', { name: 'Export Cloud data' }).click();

    await expect(dialog.getByText('Cloud data exported successfully.')).toBeVisible();

    expect(exportRequest).not.toBeNull();
    const request = exportRequest as unknown as Request;
    expect(request.method()).toBe('GET');
    expect(new URL(request.url()).searchParams.get('download')).toBe('true');
    expect(await request.headerValue('authorization')).toMatch(/^Bearer \S+/);

    const calls = await nativeCalls(page);
    const saveCall = calls.find((call) => call.cmd === 'plugin:dialog|save');
    expect(saveCall?.args).toMatchObject({
      options: {
        defaultPath: expect.stringMatching(/^agi-cloud-export-\d{4}-\d{2}-\d{2}\.json$/),
      },
    });
    const writeCall = calls.find((call) => call.cmd === 'plugin:fs|write_text_file');
    expect(writeCall?.args).toBe(exportBody);
    expect(decodeURIComponent(writeCall?.headers?.['path'] ?? '')).toBe(
      '/tmp/agi-cloud-export.json',
    );
  });

  test('a failed Cloud export is reported and nothing is saved', async ({ page }) => {
    await page.route('**/api/user/export**', (route) =>
      route.fulfill({
        status: 503,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ error: 'Cloud export is temporarily unavailable.' }),
      }),
    );

    const dialog = await openPrivacySettings(page);
    await stubNativeHost(page, '/tmp/agi-cloud-export.json');
    await dialog.getByRole('button', { name: 'Export Cloud data' }).click();

    await expect(dialog.getByText('Cloud export is temporarily unavailable.')).toBeVisible();
    await expect(dialog.getByText('Cloud data exported successfully.')).toBeHidden();
    const commands = (await nativeCalls(page)).map((call) => call.cmd);
    expect(commands).not.toContain('plugin:dialog|save');
    expect(commands).not.toContain('plugin:fs|write_text_file');
  });

  test('Article 17: Manage Cloud privacy opens the account privacy page for deletion', async ({
    page,
  }) => {
    const dialog = await openPrivacySettings(page);
    await stubNativeHost(page, null);
    await dialog.getByRole('button', { name: 'Manage Cloud privacy' }).click();

    await expect
      .poll(async () =>
        (await nativeCalls(page)).some(
          (call) => call.cmd === 'plugin:webview|create_webview_window',
        ),
      )
      .toBe(true);
    const createCall = (await nativeCalls(page)).find(
      (call) => call.cmd === 'plugin:webview|create_webview_window',
    );
    const options = (createCall?.args as { options?: Record<string, unknown> } | undefined)
      ?.options;
    expect(options).toMatchObject({ label: 'cloud-account', title: 'Manage AGI Cloud privacy' });
    expect(new URL(String(options?.['url'])).pathname).toBe('/settings/privacy');
    await expect(dialog.getByRole('button', { name: 'Manage Cloud privacy' })).toBeEnabled();
  });
});
