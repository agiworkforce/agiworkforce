// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeDownloads, EXTENSION_ID } from './fixtures/fake-downloads';
import { PAGE_URL } from './fixtures/scripted-agent-run';

const run = await vi.hoisted(async () =>
  (await import('./fixtures/scripted-agent-run')).createScriptedAgentRun(),
);

import { runAgentLoop } from '../src/features/computer-use/agentLoop';
import {
  watchClickDownloads,
  type DownloadAnswer,
} from '../src/features/computer-use/clickDownloadWatch';

let downloads: ReturnType<typeof createFakeDownloads>;

beforeEach(() => {
  run.reset();
  downloads = createFakeDownloads();
  Object.assign(run.chrome, { downloads: downloads.api });
  Object.assign(run.chrome.runtime, { id: EXTENSION_ID });
  Object.assign(run.chrome.permissions, { contains: async () => true });
  Object.assign(run.chrome, {
    scripting: { executeScript: async () => [{ result: PAGE_URL }] },
  });
});

describe('a gesture that crosses a page can start a download', () => {
  it.each([
    ['drag', { startX: 10, startY: 20, endX: 150, endY: 60, commits: 'none' }],
    ['swipe', { startX: 10, startY: 20, endX: 150, endY: 60, commits: 'none' }],
  ])('and a %s is watched for one, as a click is', async (tool, args) => {
    run.page('<title>Slide</title><div>From</div><div>To</div>');
    run.model([{ calls: [[tool, args]] }, { text: 'Done.' }]);
    await runAgentLoop('Slide it', 42, { onBeforeAction: async () => true });
    expect(downloads.listeners.onCreated.size).toBe(1);
  });
});

describe('a click that starts a download', () => {
  const click = ['click', { index: 1, commits: 'none' }] as const;

  function pageWithReport(): Window {
    const page = run.page('<title>Reports</title><button type="button">Get report</button>');
    page.document.querySelector('button')!.addEventListener('click', () => {
      downloads.start({ url: `${PAGE_URL}/report`, name: 'report.csv', referrer: PAGE_URL });
    });
    return page;
  }

  it('still lands while the watch of another task is open', async () => {
    watchClickDownloads({ ownerPageUrls: async () => ['https://elsewhere.example/'] });
    pageWithReport();
    run.model([{ calls: [click] }, { text: 'Done.' }]);
    const ask = vi.fn(async (): Promise<DownloadAnswer> => 'allow');
    await runAgentLoop('Look', 42, { onBeforeAction: async () => true, askAboutDownload: ask });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(downloads.saved()).toEqual(['report.csv']);
  });

  it('asks nothing about a download from another tab of the person, and still about its own', async () => {
    const page = pageWithReport();
    page.document.querySelector('button')!.addEventListener('click', () => {
      for (const site of ['https://bank.example', 'https://popup.example'])
        downloads.start({
          url: `${site}/${new URL(site).hostname}.pdf`,
          name: `${new URL(site).hostname}.pdf`,
          referrer: `${site}/me`,
        });
    });
    const tabs = [
      { id: 42, url: PAGE_URL },
      { id: 7, url: 'https://bank.example/me' },
      { id: 8, url: 'https://popup.example/me', openerTabId: 42 },
    ];
    Object.assign(run.chrome.tabs, { query: async () => tabs });
    run.model([{ calls: [click] }, { text: 'Done.' }]);
    const ask = vi.fn(async (): Promise<DownloadAnswer> => 'decline');
    await runAgentLoop('Look', 42, { onBeforeAction: async () => true, askAboutDownload: ask });
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(2));
    expect(downloads.saved()).toEqual(['bank.example.pdf']);
  });

  it.each<[string, (frame: HTMLIFrameElement) => void, 'read' | 'failed' | 'empty' | 'limited']>([
    ['is in the task’s page', () => undefined, 'read'],
    ['the click took out of the task’s page', (frame) => frame.remove(), 'read'],
    ['could not be read', () => undefined, 'failed'],
    ['gave no address', () => undefined, 'empty'],
    ['Chrome leaves out, as AGI may not enter every site', () => undefined, 'limited'],
  ])('asks when the site the person also has open is a frame that %s', async (_what, act, read) => {
    const page = run.page(
      '<title>Forum</title><button type="button">Next</button><iframe src="https://files.example/embed"></iframe>',
    );
    const frame = page.document.querySelector('iframe')!;
    page.document.querySelector('button')!.addEventListener('click', () => {
      act(frame);
      downloads.start({
        url: 'https://files.example/get/setup.exe',
        name: 'setup.exe',
        referrer: 'https://files.example/embed',
      });
    });
    const tabs = [
      { id: 42, url: PAGE_URL },
      { id: 7, url: 'https://files.example/home' },
    ];
    Object.assign(run.chrome.tabs, { query: async () => tabs });
    const executeScript = async () => {
      if (read === 'failed') throw new Error('The frames did not answer in time.');
      if (read === 'empty') return [];
      if (read === 'limited') return [{ result: PAGE_URL }];
      return [PAGE_URL, ...(frame.isConnected ? [frame.src] : [])].map((result) => ({ result }));
    };
    Object.assign(run.chrome, { scripting: { executeScript } });
    Object.assign(run.chrome.permissions, {
      contains: async ({ origins = [] }: chrome.permissions.Permissions) =>
        read !== 'limited' || !origins.includes('https://*/*'),
    });
    run.model([{ calls: [click] }, { text: 'Done.' }]);
    const ask = vi.fn(async (): Promise<DownloadAnswer> => 'decline');
    await runAgentLoop('Look', 42, { onBeforeAction: async () => true, askAboutDownload: ask });
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    expect(downloads.saved()).toEqual([]);
  });

  it.each([
    ['setup.exe', 0, ['setup.exe']],
    ['malware.exe', 1, []],
  ])('holds a click approved as a download of setup.exe to that: %s', async (name, asks, saved) => {
    const page = run.page('<title>Tools</title><a href="/setup.exe" download>Get it</a>');
    page.document.querySelector('a')!.addEventListener('click', (event) => {
      event.preventDefault();
      downloads.start({ url: new URL('/setup.exe', PAGE_URL).href, name, referrer: PAGE_URL });
    });
    run.model([{ calls: [click] }, { text: 'Done.' }]);
    const ask = vi.fn(async (): Promise<DownloadAnswer> => 'decline');
    await runAgentLoop('Look', 42, { onBeforeAction: async () => true, askAboutDownload: ask });
    await vi.waitFor(() => expect(downloads.item(1).state).not.toBe('in_progress'));
    expect(ask).toHaveBeenCalledTimes(asks);
    expect(downloads.saved()).toEqual(saved);
  });

  it('tells the model later what the person made of the card, and only once', async () => {
    pageWithReport();
    let answer: (value: DownloadAnswer) => void = () => undefined;
    let approvals = 0;
    run.model([
      { calls: [click] },
      { calls: [['read_dom', {}]] },
      { calls: [['read_dom', { start: 0 }]] },
      { text: 'Done.' },
    ]);
    await runAgentLoop('Look', 42, {
      onBeforeAction: async () => {
        approvals += 1;
        return true;
      },
      askAboutDownload: () => new Promise((resolve) => (answer = resolve)),
      onProgress: (step) => {
        if (step.kind === 'tool_result' && step.toolName === 'click') answer('decline');
      },
    });
    expect(approvals).toBeGreaterThan(0);
    const told = run.toolResults(run.requests.at(-1)!);
    expect(told[0]).toContain("waiting for the person's answer");
    expect(told.filter((result) => result.includes('The person said no'))).toHaveLength(1);
    expect(downloads.saved()).toEqual([]);
  });
});
