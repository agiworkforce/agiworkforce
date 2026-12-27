#!/usr/bin/env node
/* global chrome, document, btoa, window */
import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { URL, fileURLToPath, pathToFileURL } from 'node:url';
import { launchExtension, resolveExtensionDirectory } from '../e2e/extension-harness.mjs';
import { readPngSize } from '../store-assets/png-size.mjs';
import { SAMPLE_SITE_PATHS, renderSamplePage } from '../store-assets/src/sample-site.mjs';

const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assets = JSON.parse(
  fs.readFileSync(path.join(extensionRoot, 'store-assets', 'assets.json'), 'utf8'),
).assets;
const bundle = resolveExtensionDirectory(extensionRoot, undefined);
const manifest = JSON.parse(fs.readFileSync(path.join(bundle.directory, 'manifest.json'), 'utf8'));

const SITE_HOST = 'stays.example.com';
const SITE_ORIGIN = `https://${SITE_HOST}`;
const APPROVED_SITE_ORIGINS = [
  SITE_ORIGIN,
  'https://mail.example.com',
  'https://calendar.example.com',
  'https://shop.example.com',
  'https://news.example.com',
  'https://bank.example.com',
];
const GATEWAY_ORIGINS = new Set(['https://agiworkforce.com', 'https://api.agiworkforce.com']);
const FRAME = { width: 1280, height: 800 };
const PANEL_WIDTH = 400;
const PAGE_WIDTH = FRAME.width - PANEL_WIDTH;
/** What the browser window in a store picture shows, so the message box is never cut off. */
const VIEW = { width: FRAME.width, height: 664 };
const OWNER = { accountId: 'sample-account', authIncarnation: 'sample-session' };
const AUTH_TOKEN_MESSAGE = 'GET_CLOUD_AUTH_TOKEN';
const CONVERSATIONS_KEY = 'agi_browser_conversations_v2';
const CONVERSATION_OWNERS_SESSION_KEY = 'agi_browser_conversation_owners_v1';
const SITE_ALLOWLIST_KEY = 'agi_site_allowlist';
const BROWSER_CONTROL_CONSENT_KEY = 'agi_cu_browser_control_consent';
const ASK_BEFORE_ACTING_KEY = 'agi_cu_ask_before_acting';
const CAPTURED_TURN_KEY = '__agiCapturedTurn';
const TASK_REQUEST = 'Fill in the guest details for our Lisbon trip';
const TASK_GOAL = 'Type the names, email, arrival time and wishes into the booking form';
const TASK_REPLY = 'I can fill in this form for you. I will ask before I start.';
const BROWSER_TASK_TOOL = 'browser_task';
const LOOPBACK_OR_PORT_TEXT =
  /\blocalhost\b|\b127\.0\.0\.1\b|\[::1\]|\b(?:[a-z0-9-]+\.)+[a-z]{2,}:\d{2,5}\b|:\d{4,5}\b/i;
const UNFINISHED_TEXT = /\bLoading\b|Try again|went wrong|could not|unavailable|Unable to|failed/i;
const SAMPLE_QUESTION = 'Which one is best for two, with breakfast, under $180?';

const PAGE_TITLE = 'Stays in Lisbon, March 12 to 16';

const failures = [];
const observed = { consoleErrors: [], pageErrors: [], failedRequests: [], blockedRequests: [] };

function buildSignInHosts() {
  return (manifest.host_permissions ?? [])
    .filter(
      (pattern) =>
        !/^https?:\/\/(localhost|127\.0\.0\.1|(api\.)?agiworkforce\.com)\//.test(pattern),
    )
    .map((pattern) => new URL(pattern.replace(/\*$/, '')).hostname);
}

const ACCEPTED_CONSOLE_ERRORS = [
  {
    matches: (entry) => {
      try {
        return buildSignInHosts().includes(new URL(entry.url).hostname);
      } catch {
        return false;
      }
    },
    reason:
      "the build's own sign-in host (a placeholder that does not resolve); the capture blocks it on purpose and signs the panel in itself",
  },
];

function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

function installSampleAuth({ owner, messageType, capturedTurnKey }) {
  const runtime = globalThis.chrome?.runtime;
  if (!runtime?.sendMessage) {
    console.error('store-assets: the extension runtime is missing, so sign-in was not installed');
    return;
  }
  const original = runtime.sendMessage.bind(runtime);
  const encode = (value) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  runtime.sendMessage = (...args) => {
    const message = args[0];
    if (message?.type === 'CHAT_MESSAGE') {
      globalThis[capturedTurnKey] = {
        id: message.id,
        clientInstanceId: message.clientInstanceId,
        owner: message.owner,
      };
      const callback = args.find((argument) => typeof argument === 'function');
      if (callback) {
        callback({ success: true });
        return undefined;
      }
      return Promise.resolve({ success: true });
    }
    if (message?.type !== messageType) return original(...args);
    const token = [
      encode({ alg: 'none', typ: 'JWT' }),
      encode({
        sub: owner.accountId,
        sid: owner.authIncarnation,
        azp: runtime.getURL('').replace(/\/$/, ''),
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
      'sample',
    ].join('.');
    return Promise.resolve({ success: true, token, owner });
  };
}

function sampleRun(index, { title, surface, state, minutes }) {
  const id = `00000000-0000-4000-8000-00000000000${index}`;
  const done = state === 'completed';
  return {
    id,
    userId: OWNER.accountId,
    requestId: `sample-request-${index}`,
    conversationId: `sample-conversation-${index}`,
    conversationTitle: title,
    conversationPreview: null,
    originSurface: surface,
    workMode: 'chat',
    state,
    provider: 'cloud',
    model: 'auto',
    lastEventSequence: 6,
    cancellationRequestedAt: null,
    completedAt: done ? minutesAgo(minutes) : null,
    createdAt: minutesAgo(minutes + 3),
    updatedAt: minutesAgo(minutes),
  };
}

const APPROVAL_SAMPLES = [
  ['click', 'approved', 6],
  ['type', 'approved', 7],
  ['navigate', 'rejected', 55],
];
function gatewayResponse(url) {
  switch (url.pathname) {
    case '/api/llm/v1/models':
      return {
        object: 'list',
        data: [{ id: 'auto' }],
        x_agi_workforce: { user_tier: 'premium', allowed_auto_modes: [] },
      };
    case '/api/usage':
      return {
        plan_tier: 'premium',
        usage_percentage: 12,
        usage_reset_at: minutesAgo(-600),
        has_usage_remaining: true,
        period_start: null,
        period_end: null,
        subscription_status: 'active',
        session_usage_percentage: 4,
        session_reset_at: minutesAgo(-180),
        weekly_usage_percentage: 12,
        weekly_reset_at: minutesAgo(-5000),
        flagship_weekly_usage_percentage: 0,
        flagship_weekly_reset_at: null,
      };
    case '/api/me':
      return {
        id: OWNER.accountId,
        email: 'sample.user@example.com',
        name: 'Sample User',
        profile: { display_name: 'Sample User', preferred_name: 'Sample', work_description: null },
        avatar_url: null,
        created_at: null,
        updated_at: 0,
        plan: {
          tier: 'premium',
          display_name: '',
          status: 'active',
          current_period_end: null,
          effective_tier: 'premium',
        },
        feature_flags: { advanced_model_access: true },
        routing_preferences: {},
      };
    case '/api/llm/v1/chat/completions/runs':
      return {
        runs: [
          sampleRun(1, {
            title: 'Compare flights to Lisbon in March',
            surface: 'chrome',
            state: 'running',
            minutes: 1,
          }),
          sampleRun(2, {
            title: 'Book a table for Friday evening',
            surface: 'web',
            state: 'completed',
            minutes: 42,
          }),
          sampleRun(3, {
            title: 'Summarize the meeting notes',
            surface: 'desktop',
            state: 'completed',
            minutes: 190,
          }),
          sampleRun(4, {
            title: 'Draft a reply to the landlord',
            surface: 'mobile',
            state: 'completed',
            minutes: 1500,
          }),
        ],
        nextCursor: null,
      };
    case '/api/settings/preferences':
      return url.searchParams.has('namespace')
        ? { settings: {}, version: 'sample' }
        : {
            settings: { general: { preferredName: 'Sample' } },
            version: 'sample',
            organizationMemoryAllowed: true,
            autonomousToolApprovalsAllowed: true,
          };
    case '/api/settings/workspaces':
      return {
        accountId: OWNER.accountId,
        workspaces: [
          {
            id: 'personal',
            kind: 'personal',
            organizationId: null,
            name: 'Personal',
            slug: 'personal',
            isPrimary: true,
            role: null,
          },
        ],
        activeWorkspaceId: 'personal',
        activeOrganizationId: null,
        scope: 'personal',
      };
    case '/api/chat/conversations':
      return { conversations: [], hasMore: false, nextOffset: 0, nextCursor: null };
    case '/api/settings/approvals':
      return {
        approvals: APPROVAL_SAMPLES.map(([toolName, decision, minutes], index) => ({
          id: `sample-approval-${index}`,
          toolName,
          decision,
          conversationId: null,
          createdAt: minutesAgo(minutes),
        })),
        hasMore: false,
        nextCursor: null,
      };
    default:
      return null;
  }
}

async function routeNetwork(route) {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin === SITE_ORIGIN) {
    const page = renderSamplePage(url.pathname);
    await route.fulfill(
      page === null
        ? { status: ['/', '/favicon.ico'].includes(url.pathname) ? 204 : 404 }
        : { status: 200, contentType: 'text/html; charset=utf-8', body: page },
    );
    return;
  }
  if (!GATEWAY_ORIGINS.has(url.origin)) {
    observed.blockedRequests.push(`${request.method()} ${request.url()}`);
    await route.abort();
    return;
  }
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
  };
  if (request.method() === 'OPTIONS') {
    await route.fulfill({ status: 204, headers });
    return;
  }
  const body = request.method() === 'GET' ? gatewayResponse(url) : null;
  await route.fulfill({
    status: body ? 200 : 404,
    headers,
    contentType: 'application/json',
    body: JSON.stringify(body ?? { error: 'not available in the capture' }),
  });
}

function savedConversation(siteOrigin, { id, title, question, answer }) {
  const now = Date.now();
  return {
    id,
    owner: OWNER,
    title,
    savedAt: now,
    routing: { selectedModel: 'auto' },
    messages: [
      {
        role: 'user',
        content: question,
        timestamp: now - 90_000,
        runtime: 'managed-cloud',
        pages: [
          {
            url: `${siteOrigin}${SAMPLE_SITE_PATHS.results}`,
            title: PAGE_TITLE,
          },
        ],
      },
      {
        role: 'assistant',
        content: answer,
        timestamp: now - 80_000,
        runtime: 'managed-cloud',
        durationMs: 4200,
      },
    ],
  };
}

const chatAnswer = (siteOrigin) =>
  savedConversation(siteOrigin, {
    id: 'sample-chat-answer',
    title: 'A stay in Lisbon for two',
    question: SAMPLE_QUESTION,
    answer: [
      '**Casa do Rio**, at $164 a night. It is the only one under $180 with breakfast included, and the balcony looks over the river.',
      '',
      '| Stay | Night | Breakfast |',
      '| --- | --- | --- |',
      '| **Casa do Rio** | $164 | Included |',
      '| Loft Belém | $142 | Kitchen |',
      '| Alfama Terrace | $128 | Not listed |',
      '',
      'Jardim House is over your limit: $189, and breakfast is $14 more.',
    ].join('\n'),
  });

const pageSummary = (siteOrigin) =>
  savedConversation(siteOrigin, {
    id: 'sample-page-summary',
    title: 'Stays in Lisbon',
    question: 'Summarize this page',
    answer: [
      'Four places in Lisbon for two adults, March 12 to 16:',
      '',
      '- **Casa do Rio**, $164: on the river, with a balcony and breakfast.',
      '- **Jardim House**, $189: a pool by the park. Breakfast costs $14.',
      '- **Alfama Terrace**, $128: the cheapest, on the hill and without a lift.',
      '- **Loft Belém**, $142: by the sea with a kitchen, 12 minutes by tram.',
    ].join('\n'),
  });

async function seedStorage(serviceWorker, items, removedKeys = []) {
  await serviceWorker.evaluate(
    async ({ items, removedKeys, ownersKey }) => {
      await chrome.storage.session.remove(ownersKey);
      await chrome.storage.local.remove(removedKeys);
      await chrome.storage.local.set({
        agi_onboarding_completed: true,
        agi_side_panel_tour_done: true,
        agi_pin_prompt_dismissed: true,
        ...items,
      });
    },
    { items, removedKeys, ownersKey: CONVERSATION_OWNERS_SESSION_KEY },
  );
}

function conversationStore(conversation) {
  return {
    version: 2,
    activeConversationId: conversation.id,
    activeOwner: OWNER,
    conversations: [conversation],
  };
}

let windowEnlarged = false;

async function ensureRoomyWindow(page) {
  if (windowEnlarged) return;
  const session = await page.context().newCDPSession(page);
  try {
    const { windowId } = await session.send('Browser.getWindowForTarget');
    await session.send('Browser.setWindowBounds', {
      windowId,
      bounds: { width: 1600, height: 1200 },
    });
    windowEnlarged = true;
  } catch (error) {
    console.log(
      `[store-assets] could not enlarge the browser window: ${error instanceof Error ? error.message : error}`,
    );
  } finally {
    await session.detach().catch(() => undefined);
  }
}

async function assertViewport(label, page, size) {
  const metrics = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    outerHeight: window.outerHeight,
  }));
  console.log(`[store-assets] viewport ${label}: ${JSON.stringify(metrics)}`);
  if (metrics.width !== size.width || metrics.height !== size.height) {
    throw new Error(
      `${label} viewport is ${metrics.width}x${metrics.height}, expected ${size.width}x${size.height}`,
    );
  }
}

function watchPage(page, label) {
  page.on('console', (message) => {
    if (message.type() === 'error')
      observed.consoleErrors.push({
        page: label,
        text: message.text(),
        url: message.location().url ?? '',
      });
  });
  page.on('pageerror', (error) => observed.pageErrors.push({ page: label, text: error.message }));
  page.on('requestfailed', (request) =>
    observed.failedRequests.push({
      page: label,
      url: request.url(),
      failure: request.failure()?.errorText ?? '',
    }),
  );
}

const SHARPNESS = 2;

async function drawSharp(page, size) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setDeviceMetricsOverride', {
    ...size,
    deviceScaleFactor: SHARPNESS,
    mobile: false,
  });
}

async function newExtensionPage(context, size, label) {
  const page = await context.newPage();
  await ensureRoomyWindow(page);
  await page.setViewportSize(size);
  await drawSharp(page, size);
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  watchPage(page, label);
  await page.addInitScript(installSampleAuth, {
    owner: OWNER,
    messageType: AUTH_TOKEN_MESSAGE,
    capturedTurnKey: CAPTURED_TURN_KEY,
  });
  return page;
}

async function assertFrameText(label, page, { unfinished = true } = {}) {
  const text = await page.evaluate(() => document.body.innerText);
  const address = LOOPBACK_OR_PORT_TEXT.exec(text);
  if (address) throw new Error(`${label} shows a loopback address or port: "${address[0]}"`);
  const pending = unfinished ? UNFINISHED_TEXT.exec(text) : null;
  if (pending) {
    const around = text.slice(Math.max(0, pending.index - 40), pending.index + 60);
    throw new Error(`${label} shows unfinished or error text: "${around.replace(/\s+/g, ' ')}"`);
  }
}

async function waitForPanelReady(panel) {
  await panel.waitForFunction(
    () => {
      const gate = document.getElementById('sp-cloud-gate');
      const input = document.getElementById('sp-input');
      return Boolean(gate && !gate.classList.contains('visible') && input && !input.disabled);
    },
    undefined,
    { timeout: 30_000 },
  );
}

async function waitForText(page, text) {
  await page.waitForFunction((expected) => document.body.innerText.includes(expected), text, {
    timeout: 30_000,
  });
}

async function openSamplePage(context, pathname, size) {
  const site = await context.newPage();
  await ensureRoomyWindow(site);
  await site.setViewportSize(size);
  await drawSharp(site, size);
  await site.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  watchPage(site, 'site');
  await site.goto(`${SITE_ORIGIN}${pathname}`, { waitUntil: 'load' });
  return site;
}

const FONT = `data:font/woff2;base64,${fs
  .readFileSync(path.join(bundle.directory, 'assets', 'mona-sans', 'MonaSans.woff2'))
  .toString('base64')}`;
const MARK = `data:image/png;base64,${fs
  .readFileSync(path.join(bundle.directory, 'icons', 'icon128.png'))
  .toString('base64')}`;
const WEBSITE_PICTURE_QUALITY = 86;
const WEBSITE_PICTURES = path.resolve(extensionRoot, '../web/app/chrome-extension/assets');

const chromeIcon = (inner) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

/** The store shows one picture at a time, so each says in a headline what it is about. */
function storePicture({ headline, address, tab, tabIcon, dark = false, shots }) {
  const encode = (shot) => `data:image/png;base64,${shot.toString('base64')}`;
  return `<!doctype html><html><head><style>
    @font-face { font-family: 'Mona Sans'; src: url('${FONT}') format('woff2'); font-weight: 200 900; }
    * { box-sizing: border-box; margin: 0; }
    body { width: ${FRAME.width}px; height: ${FRAME.height}px; overflow: hidden; background: ${dark ? '#0f0f0f' : '#2563eb'}; color: #fff; font-family: 'Mona Sans', system-ui, sans-serif; }
    h1 { position: absolute; top: 34px; left: 0; width: 100%; font-size: 47px; font-weight: 640; letter-spacing: -0.025em; line-height: 1.05; text-align: center; }
    .window { position: absolute; top: 116px; left: 60px; width: 1160px; height: 760px; overflow: hidden; border-radius: 16px; background: #dfe4ec; box-shadow: 0 24px 48px -16px rgb(5 15 45 / 0.5); }
    .tabs { display: flex; align-items: flex-end; height: 40px; padding-left: 18px; }
    .tabs i { align-self: center; width: 12px; height: 12px; margin-right: 8px; border-radius: 50%; }
    .tabs span { display: flex; align-items: center; gap: 8px; height: 33px; margin-left: 14px; padding: 0 16px; border-radius: 10px 10px 0 0; background: #fff; color: #111827; font-size: 13px; }
    .tabs img { width: 15px; height: 15px; border-radius: 4px; }
    .tabs b { width: 14px; height: 14px; border-radius: 50% 50% 50% 3px; background: linear-gradient(135deg, #f8a66a, #e4573d); }
    .bar { display: flex; align-items: center; gap: 15px; height: 42px; padding: 0 16px; border-bottom: 1px solid #e5e7eb; background: #fff; color: #5d6675; }
    .bar svg { width: 17px; height: 17px; }
    .bar span { flex: 1; display: flex; align-items: center; gap: 8px; height: 29px; padding: 0 14px; border-radius: 99px; background: #f1f2f4; color: #374151; font-size: 13.5px; }
    .bar span svg { width: 13px; height: 13px; }
    .bar em { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: #e4e9f5; }
    .bar em img { width: 18px; height: 18px; border-radius: 4px; }
    .view { display: flex; }
    .view img { display: block; height: ${(VIEW.height * 1160) / VIEW.width}px; }
    .view img + img { border-left: 1px solid #e5e7eb; }
  </style></head><body><h1>${headline}</h1><div class="window">
    <div class="tabs"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i><span>${tabIcon ? `<img src="${tabIcon}" alt="">` : '<b></b>'}${tab}</span></div>
    <div class="bar">${chromeIcon('<path d="m12 19-7-7 7-7M19 12H5"/>')}${chromeIcon('<path d="M5 12h14M12 5l7 7-7 7"/>')}${chromeIcon('<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8M21 3v5h-5"/>')}<span>${chromeIcon('<rect width="16" height="11" x="4" y="11" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>')}${address}</span><em><img src="${MARK}" alt=""></em></div>
    <div class="view">${shots.map((shot) => `<img src="${encode(shot)}" alt="">`).join('')}</div>
  </div></body></html>`;
}

async function writePictures(context, outputPath, picture) {
  const frame = await context.newPage();
  await frame.setViewportSize(FRAME);
  await frame.setContent(storePicture(picture));
  await frame.evaluate(() => document.fonts.ready);
  await frame.screenshot({ path: outputPath, type: 'png' });
  // The website says the headline in its own text, so it gets the plain screens, sharp enough to enlarge.
  await frame.setViewportSize(VIEW);
  await frame.setContent(
    `<!doctype html><html><body style="margin:0;display:flex">${picture.shots
      .map(
        (shot) =>
          `<img src="data:image/png;base64,${shot.toString('base64')}" height="${VIEW.height}" style="display:block">`,
      )
      .join('')}</body></html>`,
  );
  const session = await context.newCDPSession(frame);
  const { data } = await session.send('Page.captureScreenshot', {
    format: 'jpeg',
    quality: WEBSITE_PICTURE_QUALITY,
    clip: { x: 0, y: 0, ...VIEW, scale: SHARPNESS },
  });
  const name = path.basename(outputPath, '.png').replace(/^screenshot-\d-/, '');
  fs.writeFileSync(path.join(WEBSITE_PICTURES, `${name}.jpg`), Buffer.from(data, 'base64'));
  await frame.close();
}

async function withSidePanelBesidePage(
  session,
  { sitePath, headline, tab, setup, removed, drive, outputPath },
) {
  const { context, serviceWorker, extensionId } = session;
  await seedStorage(serviceWorker, setup, removed);
  const panel = await newExtensionPage(
    context,
    { width: PANEL_WIDTH, height: VIEW.height },
    'panel',
  );
  let site;
  try {
    await panel.goto(`chrome-extension://${extensionId}/src/side_panel.html`, {
      waitUntil: 'domcontentloaded',
    });
    await waitForPanelReady(panel);
    site = await openSamplePage(context, sitePath, { width: PAGE_WIDTH, height: VIEW.height });
    await serviceWorker.evaluate(async (host) => {
      const tab = (await chrome.tabs.query({})).find((candidate) => candidate.url?.includes(host));
      if (tab?.id !== undefined) await chrome.tabs.update(tab.id, { active: true });
    }, SITE_HOST);
    await panel.waitForTimeout(1500);
    await drive({ panel, site, serviceWorker });
    await panel.evaluate(() => document.activeElement?.blur());
    await panel.waitForTimeout(400);
    await assertFrameText('side panel', panel);
    await assertFrameText('page', site, { unfinished: false });
    await assertViewport('side panel', panel, { width: PANEL_WIDTH, height: VIEW.height });
    await assertViewport('page', site, { width: PAGE_WIDTH, height: VIEW.height });
    const pageShot = await site.screenshot({ type: 'png', animations: 'disabled' });
    const panelShot = await panel.screenshot({
      type: 'png',
      animations: 'disabled',
      caret: 'hide',
    });
    await writePictures(context, outputPath, {
      headline,
      tab: tab ?? PAGE_TITLE,
      address: `${SITE_HOST}${sitePath}`,
      shots: [pageShot, panelShot],
    });
  } catch (error) {
    const diagnostics = await panel
      .evaluate(() => document.body.innerText.slice(0, 400))
      .catch(() => '');
    throw new Error(
      `${error instanceof Error ? error.message : error}\npanel text: ${diagnostics}`,
    );
  } finally {
    await site?.close();
    await panel.close();
  }
}

async function captureChatAnswer(session, outputPath) {
  await withSidePanelBesidePage(session, {
    headline: 'Ask about the page you are on',
    sitePath: SAMPLE_SITE_PATHS.results,
    setup: { [CONVERSATIONS_KEY]: conversationStore(chatAnswer(SITE_ORIGIN)) },
    removed: [SITE_ALLOWLIST_KEY, BROWSER_CONTROL_CONSENT_KEY, ASK_BEFORE_ACTING_KEY],
    drive: async ({ panel }) => waitForText(panel, 'Casa do Rio'),
    outputPath,
  });
}

async function capturePageSummary(session, outputPath) {
  await withSidePanelBesidePage(session, {
    headline: 'Get the main points of a long page',
    sitePath: SAMPLE_SITE_PATHS.results,
    setup: { [CONVERSATIONS_KEY]: conversationStore(pageSummary(SITE_ORIGIN)) },
    removed: [SITE_ALLOWLIST_KEY, BROWSER_CONTROL_CONSENT_KEY, ASK_BEFORE_ACTING_KEY],
    drive: async ({ panel }) => waitForText(panel, 'Loft Belém'),
    outputPath,
  });
}

async function captureApproval(session, outputPath) {
  await withSidePanelBesidePage(session, {
    headline: 'It asks before it fills in a form',
    tab: 'Book Casa do Rio',
    sitePath: SAMPLE_SITE_PATHS.booking,
    setup: { [ASK_BEFORE_ACTING_KEY]: true },
    removed: [CONVERSATIONS_KEY, SITE_ALLOWLIST_KEY, BROWSER_CONTROL_CONSENT_KEY],
    drive: async ({ panel, serviceWorker }) => {
      await panel.fill('#sp-input', TASK_REQUEST);
      await panel.click('#sp-send-btn');
      await panel.waitForFunction((key) => Boolean(globalThis[key]), CAPTURED_TURN_KEY, {
        timeout: 20_000,
      });
      const turn = await panel.evaluate((key) => globalThis[key], CAPTURED_TURN_KEY);
      await serviceWorker.evaluate(
        (message) => chrome.runtime.sendMessage({ type: 'CHAT_CHUNK', done: false, ...message }),
        { ...turn, text: TASK_REPLY },
      );
      await waitForText(panel, 'I will ask before I start.');
      await serviceWorker.evaluate(
        (message) => chrome.runtime.sendMessage({ type: 'CHAT_TOOL_HANDOFF', ...message }),
        {
          ...turn,
          handoffId: 'sample-handoff',
          calls: [
            {
              id: 'sample-call',
              function: { name: BROWSER_TASK_TOOL, arguments: JSON.stringify({ goal: TASK_GOAL }) },
            },
          ],
        },
      );
      await panel.waitForSelector('.sp-browser-grant', { timeout: 20_000 });
      await panel.waitForTimeout(600);
    },
    outputPath,
  });
}

async function captureSitePermissions(session, outputPath) {
  const { context, serviceWorker, extensionId } = session;
  const approved = APPROVED_SITE_ORIGINS.slice(0, 4);
  await seedStorage(
    serviceWorker,
    { [SITE_ALLOWLIST_KEY]: approved, [BROWSER_CONTROL_CONSENT_KEY]: approved.slice(0, 2) },
    [ASK_BEFORE_ACTING_KEY],
  );
  const options = await newExtensionPage(context, VIEW, 'options');
  try {
    await options.goto(`chrome-extension://${extensionId}/src/options.html#opt-permissions`, {
      waitUntil: 'domcontentloaded',
    });
    await options.waitForFunction(
      (sites) => document.querySelectorAll('.opt-allowlist-item').length === sites,
      approved.length,
      { timeout: 30_000 },
    );
    await options.waitForTimeout(800);
    await options.evaluate(() => {
      const heading = document.getElementById('opt-current-origin').closest('.opt-allowlist-body');
      document.scrollingElement.scrollTo(0, 0);
      document.scrollingElement.scrollTo(0, heading.getBoundingClientRect().top - 24);
    });
    await options.waitForTimeout(400);
    await assertFrameText('settings page', options);
    await assertViewport('settings page', options, VIEW);
    const shot = await options.screenshot({ type: 'png', animations: 'disabled', caret: 'hide' });
    await writePictures(context, outputPath, {
      headline: 'You decide where it may work',
      tab: `${manifest.name} settings`,
      tabIcon: MARK,
      address: manifest.name,
      shots: [shot],
    });
  } finally {
    await options.close();
  }
}

async function captureTasks(session, outputPath) {
  await withSidePanelBesidePage(session, {
    headline: 'Every task in one list',
    sitePath: SAMPLE_SITE_PATHS.results,
    setup: { [CONVERSATIONS_KEY]: conversationStore(pageSummary(SITE_ORIGIN)) },
    removed: [SITE_ALLOWLIST_KEY, BROWSER_CONTROL_CONSENT_KEY, ASK_BEFORE_ACTING_KEY],
    drive: async ({ panel }) => {
      await panel.click('#sp-menu-btn');
      await panel.getByRole('menuitem', { name: 'Tasks', exact: true }).click();
      await panel.waitForSelector('#sp-tasks:not([hidden])');
      await waitForText(panel, 'Book a table for Friday evening');
    },
    outputPath,
  });
}

async function renderPromoTile(session, kind, outputPath) {
  const entry = assets.find((asset) => asset.path === path.relative(extensionRoot, outputPath));
  const tile = await session.context.newPage();
  try {
    await tile.setViewportSize({ width: entry.width, height: entry.height });
    await tile.emulateMedia({ colorScheme: 'light' });
    await tile.goto(
      pathToFileURL(path.join(extensionRoot, 'store-assets', 'src', `promo-${kind}.html`)).href,
      { waitUntil: 'load' },
    );
    await tile.evaluate((name) => {
      document.querySelector('[data-product-name]').textContent = name;
    }, manifest.name);
    await assertFrameText('promotional tile', tile);
    await tile.screenshot({ path: outputPath, type: 'png' });
  } finally {
    await tile.close();
  }
}

const CAPTURES = {
  'store-assets/screenshot-1-chat-answer.png': captureChatAnswer,
  'store-assets/screenshot-2-page-summary.png': capturePageSummary,
  'store-assets/screenshot-3-approval.png': captureApproval,
  'store-assets/screenshot-4-site-permissions.png': captureSitePermissions,
  'store-assets/screenshot-5-tasks.png': captureTasks,
  'store-assets/promo-small-440x280.png': (session, outputPath) =>
    renderPromoTile(session, 'small', outputPath),
  'store-assets/promo-marquee-1400x560.png': (session, outputPath) =>
    renderPromoTile(session, 'marquee', outputPath),
};

function assertClerkConfiguredBuild() {
  if (buildSignInHosts().length === 0) {
    throw new Error(
      'dist/ was built without CLERK_PUBLISHABLE_KEY, CLERK_FRONTEND_API and CLERK_SYNC_HOST, so the side panel can never be signed in. Build with those set (a non-routable placeholder origin is enough) and run again.',
    );
  }
}

function describeObserved() {
  const entries = [
    ...observed.pageErrors.map((entry) => ({ ...entry, kind: 'page error', url: '' })),
    ...observed.consoleErrors.map((entry) => ({ ...entry, kind: 'console error' })),
    ...observed.failedRequests.map((entry) => ({
      page: entry.page,
      kind: 'failed request',
      text: entry.failure,
      url: entry.url,
    })),
  ];
  const unexplained = [];
  const unique = new Set();
  for (const entry of entries) {
    const line = `${entry.page}: ${entry.kind}: ${entry.text.slice(0, 160)}${entry.url ? ` (${entry.url})` : ''}`;
    if (unique.has(line)) continue;
    unique.add(line);
    const accepted = ACCEPTED_CONSOLE_ERRORS.find((candidate) => candidate.matches(entry));
    if (accepted) console.log(`[store-assets] accepted: ${line}\n    reason: ${accepted.reason}`);
    else unexplained.push(line);
  }
  for (const request of new Set(observed.blockedRequests)) {
    console.log(`[store-assets] blocked request: ${request}`);
  }
  return unexplained;
}

async function completeOnboarding(session) {
  const panel = await newExtensionPage(session.context, FRAME, 'onboarding');
  try {
    await panel.goto(`chrome-extension://${session.extensionId}/src/side_panel.html`, {
      waitUntil: 'domcontentloaded',
    });
    await panel.locator('#sp-access-card.visible #sp-access-card-allow').click();
    await panel
      .locator('#sp-onboarding-prompt.visible[data-kind="review"]')
      .getByRole('button', { name: 'Got it', exact: true })
      .click();
    await panel.waitForFunction(
      async () =>
        Boolean(
          (await chrome.storage.local.get('agi_onboarding_disclosures'))[
            'agi_onboarding_disclosures'
          ],
        ),
      undefined,
      { timeout: 15_000 },
    );
  } finally {
    await panel.close();
  }
}

async function main() {
  assertClerkConfiguredBuild();
  const hostResolverRules = ['EXCLUDE 127.0.0.1', 'EXCLUDE localhost', 'MAP * ~NOTFOUND'].join(
    ', ',
  );
  let launched;
  try {
    launched = await launchExtension({ directory: bundle.directory, hostResolverRules });
    await launched.context.route(
      (url) => url.protocol === 'https:' || url.protocol === 'http:',
      routeNetwork,
    );
    await completeOnboarding(launched);
    for (const asset of assets) {
      const capture = CAPTURES[asset.path];
      if (!capture) continue;
      const outputPath = path.join(extensionRoot, asset.path);
      try {
        await capture(launched, outputPath);
        const size = readPngSize(fs.readFileSync(outputPath));
        if (size?.width !== asset.width || size?.height !== asset.height) {
          throw new Error(
            `wrote ${size ? `${size.width}x${size.height}` : 'an unreadable file'}, expected ${asset.width}x${asset.height}`,
          );
        }
        console.log(`[store-assets] ${asset.path} ${asset.width}x${asset.height}`);
      } catch (error) {
        failures.push(`${asset.path}: ${error instanceof Error ? error.message : error}`);
      }
    }
  } finally {
    await launched?.context.close();
    bundle.cleanup?.();
  }
  for (const line of describeObserved()) failures.push(line);
  if (failures.length > 0) {
    console.error(
      `store-assets FAILED:\n${failures.map((failure) => `  - ${failure}`).join('\n')}`,
    );
    process.exitCode = 1;
  }
}

fs.mkdirSync(path.join(extensionRoot, 'store-assets'), { recursive: true });
await main();
