import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  MANAGED_CLOUD_CHAT_BASE_PATH,
  managedCloudConversationMessagesPath,
  managedCloudConversationPath,
} from '@agiworkforce/cloud-contracts';

import { installSseChatMock, type SseChatMock } from './lib/sse-chat-mock';
import { apiCall, signInAsDevAccount } from './qa-capability-harness';

const LOCAL_HOSTS = ['127.0.0.1', 'localhost', '[::1]'];
const CHAT_PATH = '/chat';
const CONVERSATION_URL = /\/chat\/[a-f0-9-]+$/i;
const COMPOSER_READY_TIMEOUT_MS = 30_000;
const MAX_RETRY_FOCUS_STEPS = 30;
const FIRST_PROMPT = 'Write a short welcome message for my team.';
const RETRY_PROMPT = 'Write a short thank-you note for my teammate.';
const FIRST_ANSWER = 'Welcome to the team. I’m glad you’re here.';
const RETRY_ANSWER = 'Thank you for making time to help the team.';

const composer = (page: Page) => page.getByRole('textbox', { name: 'Message input', exact: true });

const userMessage = (page: Page, prompt: string) =>
  page.locator('[data-role="user"]').filter({ hasText: prompt });

const assistantMessage = (page: Page, answer: string) =>
  page.locator('[data-role="assistant"]').filter({ hasText: answer });

const activeConversationId = (page: Page) => new URL(page.url()).pathname.split('/').at(-1)!;

async function startFirstTurn(page: Page, prompt: string): Promise<void> {
  await page.goto(CHAT_PATH, { waitUntil: 'domcontentloaded' });
  const input = composer(page);
  await expect(input).toBeEditable({ timeout: COMPOSER_READY_TIMEOUT_MS });
  await input.fill(prompt);
  await expect(page.getByRole('button', { name: 'Send message', exact: true })).toBeEnabled();
  await input.press('Enter');
  await expect(userMessage(page, prompt)).toBeVisible();
}

async function finishFirstTurn(
  page: Page,
  stream: SseChatMock,
  prompt: string,
  answer: string,
): Promise<void> {
  expect(await stream.waitForRequest()).toBe(1);
  await expect(page).toHaveURL(CONVERSATION_URL);
  const conversationId = activeConversationId(page);
  const request = (await stream.lastRequestBody()) as {
    conversation_id: string;
    stream: boolean;
    messages: { role: string; content: string }[];
    user_message: { id: string; metadata?: unknown; parent_id?: string | null };
  };
  expect(request).toMatchObject({
    conversation_id: conversationId,
    stream: true,
    user_message: { id: expect.any(String) },
  });
  const userMessages = request.messages.filter((message) => message.role === 'user');
  expect(userMessages).toEqual([{ role: 'user', content: prompt }]);

  await stream.push(answer);
  await expect(assistantMessage(page, answer)).toBeVisible();
  // The mocked completion route normally saves this envelope before returning
  // the answer. Use the authenticated local message API for that write.
  const { id, metadata, parent_id: parentId } = request.user_message;
  const saved = await apiCall(page, managedCloudConversationMessagesPath(conversationId), {
    method: 'POST',
    body: { id, ...userMessages[0], metadata, parentId, skipLlm: true },
  });
  expect(saved.status).toBe(200);
  expect(JSON.parse(saved.body)).toMatchObject({ message: { id } });

  await stream.finish();
  await expect(page.getByRole('button', { name: /stop the current response/i })).toBeHidden();
  expect(await stream.requestCount()).toBe(1);
}

async function expectSavedTurn(page: Page, prompt: string, answer: string): Promise<void> {
  const conversationId = activeConversationId(page);
  await expect
    .poll(
      async () => {
        const result = await apiCall(page, managedCloudConversationPath(conversationId));
        if (result.status !== 200) return null;
        const { messages } = JSON.parse(result.body) as {
          messages?: { role: string; content: string }[];
        };
        return messages?.map(({ role, content }) => ({ role, content }));
      },
      { timeout: COMPOSER_READY_TIMEOUT_MS },
    )
    .toEqual([
      { role: 'user', content: prompt },
      { role: 'assistant', content: answer },
    ]);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(userMessage(page, prompt)).toBeVisible({ timeout: COMPOSER_READY_TIMEOUT_MS });
  await expect(assistantMessage(page, answer)).toBeVisible();
}

async function captureState(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, animations: 'disabled' });
  await testInfo.attach(name, { path, contentType: 'image/png' });
}

test.describe('first chat from the signed-in web entry point', () => {
  test.beforeEach(async ({ page, baseURL }) => {
    expect(LOCAL_HOSTS).toContain(new URL(baseURL ?? '').hostname);
    expect(LOCAL_HOSTS).toContain(new URL(process.env['DATABASE_URL'] ?? '').hostname);
    expect(process.env['CLERK_SECRET_KEY']?.startsWith('sk_test_')).toBe(true);
    await signInAsDevAccount(page, 'premium');
  });

  test('sends the first message with Enter and reopens the saved answer', async ({
    page,
  }, testInfo) => {
    const stream = await installSseChatMock(page);

    await startFirstTurn(page, FIRST_PROMPT);
    await finishFirstTurn(page, stream, FIRST_PROMPT, FIRST_ANSWER);
    await expectSavedTurn(page, FIRST_PROMPT, FIRST_ANSWER);
    await captureState(page, testInfo, 'first-answer-reopened');
  });

  test('keeps the first message visible and retries a failed creation by keyboard', async ({
    page,
  }, testInfo) => {
    const stream = await installSseChatMock(page);
    let creationAttempts = 0;
    await page.route(
      (url) => url.pathname === MANAGED_CLOUD_CHAT_BASE_PATH,
      async (route) => {
        if (route.request().method() !== 'POST' || ++creationAttempts !== 1) {
          await route.continue();
          return;
        }
        await route.fulfill({ status: 503, json: { error: { message: 'Service unavailable' } } });
      },
    );

    await startFirstTurn(page, RETRY_PROMPT);
    const retry = page.getByRole('button', { name: 'Retry this turn', exact: true });
    const notice = page.getByRole('alert').filter({ has: retry });
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(/could not start the conversation|something went wrong/i);
    await expect(userMessage(page, RETRY_PROMPT)).toHaveCount(1);
    expect(creationAttempts).toBe(1);
    expect(await stream.requestCount()).toBe(0);

    await composer(page).focus();
    for (let step = 0; step < MAX_RETRY_FOCUS_STEPS; step += 1) {
      if (await retry.evaluate((button) => button === document.activeElement)) break;
      await page.keyboard.press('Shift+Tab');
    }
    await expect(retry).toBeFocused();
    await captureState(page, testInfo, 'failed-first-chat-keyboard-focus');
    await page.keyboard.press('Enter');

    await finishFirstTurn(page, stream, RETRY_PROMPT, RETRY_ANSWER);
    expect(creationAttempts).toBe(2);
    await expect(notice).toBeHidden();
    await expect(userMessage(page, RETRY_PROMPT)).toHaveCount(1);
    await expectSavedTurn(page, RETRY_PROMPT, RETRY_ANSWER);
    await captureState(page, testInfo, 'first-chat-recovered');
  });
});
