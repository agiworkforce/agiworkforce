import { expect, test, type Page } from '@playwright/test';
import {
  MANAGED_CLOUD_ORGANIZATION_HEADER,
  MANAGED_CLOUD_WORKSPACES_PATH,
  ManagedCloudAccountWorkspacesSchema,
} from '@agiworkforce/cloud-contracts';
import {
  RETENTION_DAYS_MIN,
  WORKSPACE_CODE_POLICY_PATH,
  type WorkspaceCodePolicyResponse,
} from '@agiworkforce/types';
import type { OrganizationPolicyResponse } from '../app/api/settings/organization/policy/route';
import { isLocalDatabaseUrl } from '../scripts/dev-accounts/environment';
import { apiCall, signInAsDevAccount } from './qa-capability-harness';

const WORKSPACE_POLICY_PATH = '/api/settings/organization/policy';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });

async function ensureWorkspacePolicy(page: Page, application: URL, organizationId: string) {
  const url = new URL(WORKSPACE_POLICY_PATH, application).href;
  const [response, current] = await Promise.all([
    page.waitForResponse((reply) => reply.url() === url && reply.request().method() === 'GET'),
    apiCall(page, WORKSPACE_POLICY_PATH),
  ]);
  expect(current.status, 'Read the local team policy before any write').toBe(200);
  const record = JSON.parse(current.body) as OrganizationPolicyResponse;
  expect(record).toMatchObject({ organizationId, currentUserRole: 'owner', canManagePolicy: true });
  if (record.configured) return;
  expect(record.policy.retentionEnforced, 'Seeding must leave retention enforcement off').toBe(
    false,
  );

  const etag = await response.headerValue('etag');
  if (!etag) throw new Error('The local team policy response has no revision tag.');
  await page.route(
    url,
    async (route) => {
      const request = route.request();
      if (request.method() !== 'PATCH') return route.abort('blockedbyclient');
      return route.continue({
        headers: {
          ...(await request.allHeaders()),
          [MANAGED_CLOUD_ORGANIZATION_HEADER]: organizationId,
          'if-match': etag,
        },
      });
    },
    { times: 1 },
  );

  // The first save materializes the default policy returned by GET. The patch
  // echoes its current privacy mode so it changes no policy value.
  const initialized = await apiCall(page, WORKSPACE_POLICY_PATH, {
    method: 'PATCH',
    body: { defaultPrivacyMode: record.policy.defaultPrivacyMode },
  });
  expect(initialized.status, 'Save the default policy for the validated local team fixture').toBe(
    200,
  );
  const saved = JSON.parse(initialized.body) as OrganizationPolicyResponse;
  expect(saved).toMatchObject({ organizationId, configured: true });
  expect(saved.policy).toEqual({
    ...record.policy,
    metadata: saved.policy.metadata,
    revision: saved.policy.revision,
    updatedAt: saved.policy.updatedAt,
  });
}

test('only requests shorter Code retention after the workspace owner confirms', async ({
  page,
  baseURL,
}) => {
  const application = new URL(baseURL ?? '');
  expect(['localhost', '127.0.0.1', '[::1]']).toContain(application.hostname);
  expect(['http:', 'https:']).toContain(application.protocol);
  expect(process.env['CLERK_SECRET_KEY']?.startsWith('sk_test_')).toBe(true);
  expect(process.env['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY']?.startsWith('pk_test_')).toBe(true);
  const database = process.env['AGI_DATABASE_URL'] || process.env['DATABASE_URL'] || '';
  expect(isLocalDatabaseUrl(database), 'Use the local seeded workspace database').toBe(true);

  const userId = await signInAsDevAccount(page, 'team');
  expect(new URL(page.url()).origin).toBe(application.origin);
  const workspaceResponse = await apiCall(page, MANAGED_CLOUD_WORKSPACES_PATH);
  expect(workspaceResponse.status).toBe(200);
  const account = ManagedCloudAccountWorkspacesSchema.parse(JSON.parse(workspaceResponse.body));
  expect(account.accountId).toBe(userId);
  const workspace = account.workspaces.find((entry) => entry.id === account.activeWorkspaceId);
  expect(workspace).toMatchObject({ kind: 'organization', slug: 'agi-dev-team', role: 'owner' });
  if (!workspace?.organizationId) throw new Error('The local team workspace is not active.');
  await ensureWorkspacePolicy(page, application, workspace.organizationId);

  const policyUrl = new URL(WORKSPACE_CODE_POLICY_PATH, application).href;
  const patches: unknown[] = [];
  await page.route(policyUrl, async (route) => {
    const request = route.request();
    if (request.method() === 'GET') return route.continue();
    if (request.method() === 'PATCH') patches.push(request.postDataJSON());
    return route.abort('blockedbyclient');
  });

  const policyResponse = page.waitForResponse(
    (response) => response.url() === policyUrl && response.request().method() === 'GET',
  );
  await page.goto('/workspace/code', { waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(new URL('/workspace/code', application).href);
  const response = await policyResponse;
  expect(response.status(), 'The signed-in console must load its real Code policy').toBe(200);
  const policy = (await response.json()) as WorkspaceCodePolicyResponse;
  expect(policy).toMatchObject({
    organizationId: workspace.organizationId,
    configured: true,
    canManagePolicy: true,
  });

  const saved = policy.controls.sessionRetentionDays;
  expect(
    saved ?? Infinity,
    'The local fixture needs a retention limit that can be shortened',
  ).toBeGreaterThan(RETENTION_DAYS_MIN);
  const shorter = saved === null ? 30 : Math.max(RETENTION_DAYS_MIN, Math.floor(saved / 2));
  const retention = page.getByRole('spinbutton', { name: /Code session retention/ });
  const save = page.getByRole('button', { name: 'Save Code connections' });
  const dialog = page.getByRole('alertdialog', { name: 'Shorten Code session retention?' });

  await expect(retention).toHaveValue(saved === null ? '' : String(saved));
  await retention.fill(String(shorter));
  await retention.press('Tab');
  await expect(save).toBeFocused();
  await save.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription(/nightly sweep may permanently delete/);
  expect(patches).toHaveLength(0);

  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(save).toBeFocused();
  await expect(retention).toHaveValue(String(shorter));
  expect(patches).toHaveLength(0);

  await save.click();
  await dialog.getByRole('button', { name: 'Shorten retention' }).click();
  await expect
    .poll(() => patches)
    .toEqual([expect.objectContaining({ sessionRetentionDays: shorter })]);
  await expect(dialog).toBeHidden();

  const after = await apiCall(page, WORKSPACE_CODE_POLICY_PATH);
  expect(after.status).toBe(200);
  const persisted = JSON.parse(after.body) as WorkspaceCodePolicyResponse;
  expect(persisted.organizationId).toBe(policy.organizationId);
  expect(persisted.controls.sessionRetentionDays).toBe(saved);
});
