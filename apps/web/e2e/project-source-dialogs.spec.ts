import { expect, test } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import {
  MANAGED_CLOUD_PROJECTS_PATH,
  ManagedCloudProjectKnowledgeListResponseSchema,
  ManagedCloudProjectSchema,
  managedCloudProjectKnowledgeFilePath,
  managedCloudProjectKnowledgePath,
} from '@agiworkforce/cloud-contracts';
import { isLocalDatabaseUrl } from '../scripts/dev-accounts/environment';
import { settleConsent } from './lib/settle-consent';
import { signInAsDevAccount } from './qa-capability-harness';

const NOTE_TITLE = 'Source dialog keyboard check';
const NOTE_CONTENT = 'The checklist starts on Tuesday.';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });

test('project source dialogs return focus and preserve the text draft', async ({
  page,
  baseURL,
}, testInfo) => {
  const application = new URL(baseURL ?? '');
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(application.hostname);
  expect(process.env['CLERK_SECRET_KEY']?.startsWith('sk_test_')).toBe(true);
  expect(process.env['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY']?.startsWith('pk_test_')).toBe(true);
  expect(
    isLocalDatabaseUrl(process.env['AGI_DATABASE_URL'] || process.env['DATABASE_URL'] || ''),
  ).toBe(true);
  const userId = await signInAsDevAccount(page, 'premium');
  await expect(page).toHaveURL(/\/chat(?:\?.*)?$/);
  await expect(page.getByRole('textbox', { name: 'Message input', exact: true })).toBeVisible();
  await settleConsent(page);
  await page.goto('/chat/projects', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'New project', exact: true }).click({ timeout: 20_000 });
  const create = page.getByTestId('project-create-form');
  await create
    .getByPlaceholder('Project name', { exact: true })
    .fill(`Source dialogs ${Date.now()}`);
  const projectsUrl = new URL(MANAGED_CLOUD_PROJECTS_PATH, application).href;
  const projectResponse = page.waitForResponse(
    (response) => response.url() === projectsUrl && response.request().method() === 'POST',
  );
  await create.getByRole('button', { name: 'Create project', exact: true }).click();
  const created = await projectResponse;
  expect(created.status(), 'Project creation through the web session').toBe(201);
  const project = ManagedCloudProjectSchema.parse((await created.json()).project);
  expect(project.ownerUserId).toBe(userId);

  // The dialogs need one readable file. Serve its bytes within this page so the
  // browser run needs no upload, production storage credentials, or index job.
  const fileId = randomUUID();
  const filename = `${NOTE_TITLE}.txt`;
  const storageUri = managedCloudProjectKnowledgeFilePath(project.id, fileId);
  const knowledge = ManagedCloudProjectKnowledgeListResponseSchema.parse({
    files: [
      {
        id: fileId,
        projectId: project.id,
        fileName: filename,
        mimeType: 'text/plain',
        byteCount: Buffer.byteLength(NOTE_CONTENT),
        checksumSha256: createHash('sha256').update(NOTE_CONTENT).digest('hex'),
        sourceSurface: 'web',
        addedByUserId: userId,
        addedAt: new Date().toISOString(),
        storageUri,
      },
    ],
  });
  await page.route(
    new URL(managedCloudProjectKnowledgePath(project.id), application).href,
    (route) =>
      route.request().method() === 'GET' ? route.fulfill({ json: knowledge }) : route.abort(),
  );
  await page.route(new URL(storageUri, application).href, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ contentType: 'text/plain', body: NOTE_CONTENT })
      : route.abort(),
  );

  await expect(page).toHaveURL(
    new URL(`/chat/projects/${encodeURIComponent(project.id)}`, application).href,
  );
  await page.getByRole('tab', { name: 'Sources', exact: true }).click();
  const add = page.getByRole('button', { name: /Add sources$/i });
  const sources = page.getByRole('dialog', { name: 'Add sources', exact: true });
  const paste = page.getByRole('dialog', { name: 'Add text', exact: true });
  await add.press('Enter');
  const textAction = sources.getByRole('button', { name: /text input/i });
  await textAction.press('Enter');
  const input = paste.getByRole('textbox', { name: 'Content', exact: true });
  await expect(input).toBeFocused();
  await input.fill(NOTE_CONTENT);
  await page.keyboard.press('Escape');
  await expect(textAction).toBeFocused();
  await textAction.press('Enter');
  await expect(input).toHaveValue(NOTE_CONTENT);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(sources).toBeHidden();
  await expect(add).toBeFocused();

  const preview = page.getByRole('button', { name: `Preview ${filename}`, exact: true });
  await expect(preview).toBeVisible({ timeout: 30_000 });
  await preview.press('Enter');
  const viewer = page.getByRole('dialog', { name: `Preview: ${filename}`, exact: true });
  await expect(viewer).toBeVisible();
  await expect(viewer.getByText(NOTE_CONTENT, { exact: true })).toBeVisible();
  await testInfo.attach('project-source-preview', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
  await expect(preview).toBeFocused();
});
