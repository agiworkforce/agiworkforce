import { expect, test, type Page } from '@playwright/test';

import { signIn } from './qa-capability-harness';
import { CHAT_COMPLETIONS_PATH } from './lib/sse-chat-mock';

const RUN_ID = '55555555-5555-4555-8555-555555555555';
const RUN_HEADERS = {
  'content-type': 'text/event-stream',
  'X-AGI-Agent-Run-Id': RUN_ID,
  'X-AGI-Agent-Run-URL': `${CHAT_COMPLETIONS_PATH}/runs/${RUN_ID}`,
};
const LONG_BODY = Array.from(
  { length: 60 },
  (_, index) => `${index + 1}. Invoice ${1040 + index} changes by one cent.`,
).join('\n');

const frame = (delta: Record<string, unknown>) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta }] })}\n\n`;

function ask(id: string, to: string) {
  return frame({
    x_tool_approval_request: {
      tool_call_id: id,
      name: 'mcp__gmail__send_email',
      args: { to, subject: 'Invoice prices', body: LONG_BODY },
      risk_tier: 'medium',
      destructive: false,
      approval_scopes: ['once'],
      reason: 'approval_level',
    },
  });
}

async function askTwice(page: Page): Promise<string[]> {
  const answered: string[] = [];
  await page.route(`**${CHAT_COMPLETIONS_PATH}`, (route) =>
    route.fulfill({
      status: 200,
      headers: RUN_HEADERS,
      body: `${frame({ content: 'I would like to tell them first.' })}${ask('call_1', 'lena@example.com')}${ask('call_2', 'omar@example.com')}data: [DONE]\n\n`,
    }),
  );
  await page.route(`**${CHAT_COMPLETIONS_PATH}/runs/**`, (route) => route.fulfill({ status: 503 }));
  await page.route(`**${CHAT_COMPLETIONS_PATH}/approve`, async (route) => {
    answered.push(route.request().postData() ?? '');
    await route.fulfill({
      status: 200,
      headers: RUN_HEADERS,
      body: `${frame({ content: ' Both know.' })}data: [DONE]\n\n`,
    });
  });
  return answered;
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 720 },
  { width: 844, height: 390 },
]) {
  test.describe(`a permission question at ${viewport.width} by ${viewport.height}`, () => {
    test.use({ viewport });

    test('shows both answers where the message box is and takes them without scrolling', async ({
      page,
    }) => {
      const answered = await askTwice(page);
      await signIn(page);
      await page.goto('/chat', { waitUntil: 'domcontentloaded' });
      const box = page.locator('#chat-composer');
      const field = page.locator('[data-composer-textarea]').first();
      await field.fill('Round the prices and tell them.');
      await field.press('Enter');

      for (const [position, person] of [
        ['Question 1 of 2', 'lena@example.com'],
        ['Question 2 of 2', 'omar@example.com'],
      ] as const) {
        await expect(page.getByText(position)).toBeVisible();
        await expect(page.getByText(person, { exact: true })).toBeVisible();
        await expect(box).toBeHidden();
        for (const answer of ['Deny', 'Allow']) {
          await expect(page.getByRole('button', { name: answer, exact: true })).toBeInViewport({
            ratio: 1,
          });
        }
        await page.waitForTimeout(500);
        await page.getByRole('button', { name: 'Allow', exact: true }).click({ timeout: 2_000 });
      }

      await expect(page.getByText('I would like to tell them first. Both know.')).toBeVisible();
      await expect(box).toBeVisible();
      expect(answered).toHaveLength(1);
      expect(answered[0]).toContain('call_1');
      expect(answered[0]).toContain('call_2');
    });
  });
}
