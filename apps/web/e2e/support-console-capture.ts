import type { Page, TestInfo } from '@playwright/test';

/**
 * Records what the dev overlay would count as issues (console errors, uncaught
 * page errors) and same-origin requests that failed, and attaches them to the
 * test, so a journey's screenshots come with the messages behind them.
 */
export function captureConsoleIssues(page: Page, testInfo: TestInfo): () => string[] {
  const issues: string[] = [];
  const origin = new URL(testInfo.project.use.baseURL ?? 'http://localhost:3200').origin;
  page.on('console', (message) => {
    if (message.type() === 'error') issues.push(`console.error: ${message.text().slice(0, 600)}`);
  });
  page.on('pageerror', (error) => {
    issues.push(`pageerror: ${error.message.slice(0, 600)}`);
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && response.status() >= 400) {
      issues.push(
        `http ${String(response.status())} ${response.request().method()} ${url.pathname}`,
      );
    }
  });
  return () => {
    testInfo.annotations.push({ type: 'console issues', description: JSON.stringify(issues) });
    return issues;
  };
}
