import fs from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { launchExtension, resolveExtensionDirectory } from './extension-harness.mjs';

const extensionRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const smokeArguments = process.argv.slice(2);
const firstDraftPackage = smokeArguments.includes('--first-draft');
const requestedPackage = smokeArguments.find((argument) => !argument.startsWith('--'));
const requestedScreenshotDirectory = process.env.AGI_E2E_SCREENSHOT_DIR?.trim();

if (requestedScreenshotDirectory && !requestedPackage) {
  throw new Error(
    'AGI_E2E_SCREENSHOT_DIR requires an exact packaged extension path (for example ./extension.zip)',
  );
}

const screenshotDirectory = requestedScreenshotDirectory
  ? resolve(process.cwd(), requestedScreenshotDirectory)
  : undefined;

if (screenshotDirectory) {
  fs.mkdirSync(screenshotDirectory, { recursive: true });
  console.log(`screenshot capture enabled: ${screenshotDirectory}`);
}

async function captureScreenshot(page, filename, options = {}) {
  if (!screenshotDirectory) return;
  const outputPath = join(screenshotDirectory, filename);
  await page.screenshot({
    path: outputPath,
    type: 'png',
    animations: 'disabled',
    caret: 'hide',
    ...options,
  });
  console.log(`[screenshot] ${outputPath}`);
}

async function measureComposerContrast(page, signedOut = false) {
  const targets = signedOut
    ? [
        ['#sp-cloud-gate-message', 'Cloud access message', undefined, 4.5],
        ['#sp-cloud-gate-action', 'Cloud access action', undefined, 4.5],
      ]
    : [
        ['#sp-input', 'placeholder', '::placeholder', 4.5],
        ['.sp-attach-btn', 'attachment icon', undefined, 3],
      ];
  await Promise.all(
    targets.map(([selector]) => page.locator(selector).waitFor({ state: 'visible' })),
  );
  return page.evaluate(async (targets) => {
    const elements = targets.map(([selector]) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`Contrast target disappeared: ${selector}`);
      return element;
    });
    await Promise.allSettled(
      elements.flatMap((element) =>
        element
          .getAnimations()
          .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
          .map((animation) => animation.finished),
      ),
    );
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Could not normalize colors for the contrast check');
    const color = (value) => {
      if (!CSS.supports('color', value)) throw new Error(`Unsupported CSS color ${value}`);
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;
      return [r, g, b, alpha / 255];
    };
    const blend = (foreground, background, alpha = foreground[3]) =>
      foreground.slice(0, 3).map((channel, i) => channel * alpha + background[i] * (1 - alpha));
    const luminance = (rgb) =>
      rgb.reduce((sum, channel, i) => {
        const c = channel / 255;
        const linear = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        return sum + linear * [0.2126, 0.7152, 0.0722][i];
      }, 0);
    return targets.map(([, label, pseudo, minimum], index) => {
      const element = elements[index];
      const chain = [];
      for (let node = element; node; node = node.parentElement) chain.unshift(node);
      const background = chain.reduce(
        (rgb, node) => blend(color(getComputedStyle(node).backgroundColor), rgb),
        [255, 255, 255],
      );
      const style = getComputedStyle(element, pseudo);
      const opacity =
        chain.reduce((alpha, node) => alpha * Number(getComputedStyle(node).opacity), 1) *
        (pseudo ? Number(style.opacity) : 1);
      const foreground = color(style.color);
      const a = luminance(blend(foreground, background, foreground[3] * opacity));
      const b = luminance(background);
      return { label, minimum, contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
    });
  }, targets);
}

async function openCloudComposerFixture(
  context,
  extensionId,
  { unavailable = false, signedOut = false, allowedAutoModes = [] } = {},
) {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.setViewportSize({ width: 400, height: 800 });
  const origin = `chrome-extension://${extensionId}`;
  const owner = { accountId: 'composer-smoke-account', authIncarnation: 'composer-smoke-session' };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = [
    encode({ alg: 'none', typ: 'JWT' }),
    encode({
      sub: owner.accountId,
      sid: owner.authIncarnation,
      azp: origin,
      exp: Date.now() / 1000 + 600,
    }),
    'fixture',
  ].join('.');

  // Authenticate this panel only. Never send the fixture token or a test chat to the gateway.
  await page.route(/^https?:\/\//u, async (route) => {
    const request = route.request();
    const { authorization } = await request.allHeaders();
    if (authorization !== `Bearer ${token}`) return route.continue();
    if (request.method() !== 'GET') return route.abort();
    const pathname = new URL(request.url()).pathname;
    if (pathname === '/api/llm/v1/models') {
      return unavailable
        ? route.fulfill({ status: 503, json: { error: { code: 'service_unavailable' } } })
        : route.fulfill({
            json: {
              data: [{ id: 'auto' }],
              x_agi_workforce: { user_tier: 'premium', allowed_auto_modes: allowedAutoModes },
            },
          });
    }
    if (pathname === '/api/usage') {
      return route.fulfill({
        json: {
          plan_tier: 'premium',
          subscription_status: 'active',
          has_usage_remaining: true,
          usage_percentage: 0,
          usage_reset_at: null,
          period_start: null,
          period_end: null,
          session_usage_percentage: 0,
          session_reset_at: null,
          weekly_usage_percentage: 0,
          weekly_reset_at: null,
          flagship_weekly_usage_percentage: 0,
          flagship_weekly_reset_at: null,
        },
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.addInitScript(
    ({ origin, token, owner, signedOut }) => {
      if (location.origin !== origin || location.pathname !== '/src/side_panel.html') return;
      const runtime = chrome.runtime;
      const original = runtime.sendMessage.bind(runtime);
      runtime.sendMessage = (message, ...rest) => {
        // The worker answers success with no token when nobody is signed in, and success false
        // when the sign-in could not be read at all.
        if (message?.type === 'GET_CLOUD_AUTH_TOKEN')
          return Promise.resolve(signedOut ? { success: true } : { success: true, token, owner });
        if (message?.type === 'CHAT_MESSAGE') {
          globalThis.__agiSmokeUnexpectedChat = true;
          const callback = rest.find((argument) => typeof argument === 'function');
          const response = { success: false, error: 'Unexpected chat in the composer UI fixture' };
          if (callback) return callback(response);
          return Promise.resolve(response);
        }
        return original(message, ...rest);
      };
    },
    { origin, token, owner, signedOut },
  );
  await page.goto(`${origin}/src/side_panel.html`, { waitUntil: 'domcontentloaded' });
  return page;
}

async function checkCompactCloudGate(page, actionLabel) {
  const gate = page.getByRole('region', { name: 'AGI Cloud access', exact: true });
  const action = gate.getByRole('button', { name: actionLabel, exact: true });
  await action.waitFor({ state: 'visible' });
  const layout = await gate.evaluate((region) => {
    const box = region.getBoundingClientRect();
    const action = region.querySelector('#sp-cloud-gate-action');
    const actionBox = action.getBoundingClientRect();
    const messageBox = region.querySelector('#sp-cloud-gate-message').getBoundingClientRect();
    const title = region.querySelector('#sp-cloud-gate-title');
    const signIn = region.hasAttribute('data-sign-in');
    const actionStyle = getComputedStyle(action);
    const composer = document.getElementById('sp-composer-shell');
    return {
      compact: region.hasAttribute('data-inline-recovery') && box.height <= (signIn ? 184 : 92),
      signIn,
      titleVisible: title.getBoundingClientRect().height > 0,
      upperPanel:
        box.top < innerHeight / 2 &&
        document.getElementById('sp-empty-icon').getBoundingClientRect().height === 0,
      composerHidden: composer.hidden && composer.getBoundingClientRect().height === 0,
      inputDisabled: document.getElementById('sp-input').disabled,
      inBounds: box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight + 1,
      actionFits:
        actionBox.width >= 80 &&
        actionBox.height >= 44 &&
        parseFloat(actionStyle.paddingInlineStart) >= 12 &&
        parseFloat(actionStyle.paddingInlineEnd) >= 12 &&
        (signIn ? actionBox.top >= messageBox.bottom : actionBox.left >= messageBox.right) &&
        actionBox.right <= box.right + 1 &&
        actionBox.top >= box.top &&
        actionBox.bottom <= box.bottom + 1,
      actionCount: region.querySelectorAll('button:not([hidden])').length,
      scrollWidth: document.documentElement.scrollWidth,
      width: innerWidth,
    };
  });
  const signIn = actionLabel === 'Sign in';
  if (signIn) await gate.getByRole('heading', { name: 'Sign in to chat', exact: true }).waitFor();
  if (
    !layout.compact ||
    layout.signIn !== signIn ||
    layout.titleVisible !== signIn ||
    (signIn && !layout.upperPanel) ||
    !layout.composerHidden ||
    !layout.inputDisabled ||
    !layout.inBounds ||
    !layout.actionFits ||
    layout.actionCount !== 1 ||
    layout.scrollWidth > layout.width + 1
  )
    fail(`${actionLabel} gate is not compact at ${layout.width}px: ${JSON.stringify(layout)}`);

  await gate.locator('#sp-cloud-gate-message').click();
  let focusReached = false;
  for (let step = 0; step < 16 && !focusReached; step += 1) {
    await page.keyboard.press('Tab');
    const focus = await action.evaluate((button) => ({
      reached: document.activeElement === button && button.matches(':focus-visible'),
      hiddenComposerFocused: Boolean(document.activeElement?.closest('#sp-composer-shell')),
    }));
    if (focus.hiddenComposerFocused) fail(`${actionLabel} gate let Tab into the hidden composer`);
    focusReached = focus.reached;
  }
  if (!focusReached) fail(`${actionLabel} gate did not receive visible keyboard focus`);
  console.log(
    `[Cloud gate] ${actionLabel} ${layout.width}px compact=${layout.compact} focus=${focusReached}`,
  );
}

const extensionBundle = resolveExtensionDirectory(extensionRoot, requestedPackage, {
  firstDraft: firstDraftPackage,
});
const DIST = extensionBundle.directory;
const extensionManifest = JSON.parse(fs.readFileSync(resolve(DIST, 'manifest.json'), 'utf8'));
const usesNonRoutableAuthFixture = (extensionManifest.host_permissions ?? []).some((permission) => {
  try {
    return new URL(permission.replace(/\*$/u, '')).hostname.endsWith('.invalid');
  } catch {
    return false;
  }
});

// Quick is Auto's economy routing profile. Read its id from the registry the bundle was built from,
// the way getAutoRoutingProfileTiers resolves it, so the fixture can admit or withhold it.
const autoRoutingPolicy = JSON.parse(
  fs.readFileSync(
    resolve(extensionRoot, '../../packages/ai/model-registry/generated/registry.json'),
    'utf8',
  ),
).policies.auto;
const quickRoutingProfileId = Object.entries(autoRoutingPolicy.aliases).find(
  ([id, alias]) => alias.profile === 'economy' && id !== autoRoutingPolicy.defaultAlias,
)?.[0];
if (!quickRoutingProfileId) throw new Error('The model registry names no Quick routing profile');

// The model sheet keeps Quick under its collapsed Filters row. Open that row (a DOM click, so it also
// works while the signed-out panel hides the sheet) and report what the Filters choices offer.
async function readQuickPickerState(page) {
  return page.evaluate(async () => {
    const dropdown = document.getElementById('sp-model-dropdown');
    const filtersRow = () =>
      dropdown?.querySelector('.sp-picker-option-row[data-option="filters"]') ?? null;
    if (filtersRow()?.getAttribute('aria-expanded') === 'false') filtersRow().click();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const choices = document.getElementById('sp-picker-filters-choices');
    const quick = choices?.querySelector('.sp-picker-chip[data-quick]');
    return {
      legacyToggle: Boolean(document.getElementById('sp-quick-mode-toggle')),
      filtersExpanded: filtersRow()?.getAttribute('aria-expanded') === 'true',
      filtersValue: filtersRow()?.querySelector('.sp-picker-option-value')?.textContent ?? null,
      filterChips: choices?.querySelectorAll('.sp-picker-chip:not([data-quick])').length ?? 0,
      quickChips: document.querySelectorAll('[data-quick]').length,
      quickPressed: quick?.getAttribute('aria-pressed') ?? null,
      quickLabel: quick?.textContent?.trim() ?? null,
    };
  });
}

function fail(msg) {
  console.error('SMOKE FAIL:', msg);
  process.exitCode = 1;
}

const FORM_HTML =
  '<!doctype html><html><head><title>Apply</title></head><body>' +
  '<form id="application_form" tool-name="submit_application" tool-description="Submit this synthetic application">' +
  '<input id="first_name" name="job_application[first_name]" />' +
  '<input id="last_name" name="job_application[last_name]" />' +
  '<input id="email" name="job_application[email]" type="email" />' +
  '<input id="phone" name="job_application[phone]" />' +
  '</form></body></html>';
const server = createServer((req, res) => {
  if (req.url === '/in-page-focus') {
    res.writeHead(200, {
      'content-type': 'text/html',
      'content-security-policy': "default-src 'none'",
    });
    res.end('<!doctype html><html><head><title>Local fixture</title></head><body></body></html>');
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(FORM_HTML);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const formPort = server.address().port;
const hostResolverRules = [
  `MAP boards.greenhouse.io 127.0.0.1:${formPort}`,
  process.env.AGI_EXTENSION_E2E_HOST_RESOLVER_RULES?.trim(),
]
  .filter(Boolean)
  .join(',');

let context;

try {
  let sw;
  ({ context, serviceWorker: sw } = await launchExtension({
    directory: DIST,
    hostResolverRules,
  }));
  sw.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      console.log(
        `[service-worker ${message.type()}]`,
        message.text(),
        JSON.stringify(message.location()),
      );
    }
  });
  const extId = new URL(sw.url()).host;
  console.log('extension id:', extId);
  console.log('service worker booted:', sw.url());

  const commands = await sw.evaluate(() => chrome.commands.getAll());
  const actionShortcut = commands.find((command) => command.name === '_execute_action')?.shortcut;
  if (!actionShortcut)
    fail('action shortcut: Chrome did not assign the suggested keyboard binding');
  console.log('action shortcut:', actionShortcut ?? 'unassigned');

  if (screenshotDirectory) {
    await sw.evaluate(() => chrome.storage.local.set({ agi_onboarding_completed: true }));
  }

  for (const [name, path, markers] of [
    ['side_panel', 'src/side_panel.html', ['sp-messages', 'sp-composer', 'sp-input', 'sp-send']],
    ['options', 'src/options.html', ['opt-']],
  ]) {
    const page = await context.newPage();
    if (screenshotDirectory && name === 'side_panel') {
      await page.setViewportSize({ width: 400, height: 800 });
    }
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.goto(`chrome-extension://${extId}/${path}`, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    await page.waitForTimeout(1500);
    const bodyLen = await page.evaluate(() => document.body.innerHTML.length);
    const found = await page.evaluate(
      (ms) => ms.filter((m) => document.body.innerHTML.includes(m)),
      markers,
    );
    console.log(`\n[${name}] bodyLen=${bodyLen} markersFound=${JSON.stringify(found)}`);
    if (errors.length) console.log(`[${name}] console/page errors:`, errors.slice(0, 10));
    if (bodyLen < 200) fail(`${name}: body did not render (len ${bodyLen})`);
    if (found.length === 0) fail(`${name}: none of the expected UI markers rendered`);
    const pageExceptions = errors.filter((e) => e.startsWith('pageerror:'));
    if (pageExceptions.length)
      fail(`${name}: uncaught page exception(s): ${pageExceptions.join(' | ')}`);
    const csp = errors.filter((e) => /Content Security Policy/i.test(e));
    if (csp.length)
      fail(`${name}: CSP violation(s): ${csp.map((e) => e.slice(0, 120)).join(' | ')}`);
    if (name === 'side_panel') {
      const runGeneration = Date.now() * 1000;
      const initialStopState = await page.evaluate(() => ({
        stopExists: Boolean(document.querySelector('.sp-cu-stop-btn')),
        stopVisible: document.querySelector('.sp-cu-stop-btn')?.classList.contains('visible'),
      }));
      if (!initialStopState.stopExists || initialStopState.stopVisible) {
        fail(`side_panel: invalid initial Stop state ${JSON.stringify(initialStopState)}`);
      }
      await sw.evaluate(
        ({ runGeneration }) =>
          chrome.runtime.sendMessage({
            type: 'AGI_CU_STATE',
            status: 'running',
            runId: 'e2e-computer-use-run',
            runGeneration,
            tabId: 1,
          }),
        { runGeneration },
      );
      await page.waitForFunction(() =>
        document.querySelector('.sp-cu-stop-btn')?.classList.contains('visible'),
      );
      const runningState = await page.evaluate(() => ({
        stopText: document.querySelector('.sp-cu-stop-btn')?.textContent,
        runDisabled: document.querySelector('.sp-cu-run-btn')?.disabled,
      }));
      if (runningState.stopText !== 'Stop' || runningState.runDisabled !== true) {
        fail(
          `side_panel: computer-use running controls are dishonest ${JSON.stringify(runningState)}`,
        );
      }
      await captureScreenshot(page, 'agi-chrome-exact-computer-use-stop-running.png');
      const typingFixture = 'synthetic-typing-secret-482913';
      await sw.evaluate(
        ({ runGeneration, typingFixture }) =>
          chrome.runtime.sendMessage({
            type: 'AGI_CU_STEP',
            runId: 'e2e-computer-use-run',
            runGeneration,
            step: {
              kind: 'tool_call',
              stepNumber: 1,
              toolName: 'type',
              toolArgs: { index: 1, text: typingFixture },
            },
          }),
        { runGeneration, typingFixture },
      );
      const typingStep = page.locator('.sp-cu-step.kind-tool_call').filter({ hasText: 'Typing' });
      await typingStep.waitFor({ state: 'attached' });
      if ((await typingStep.textContent()).includes(typingFixture))
        fail('side_panel: typing activity exposed private text');
      console.log('[side_panel] typing activity hides private text');
      await sw.evaluate(
        ({ runGeneration }) =>
          chrome.runtime.sendMessage({
            type: 'AGI_CU_STATE',
            status: 'stopped',
            runId: 'e2e-computer-use-run',
            runGeneration,
            tabId: 1,
          }),
        { runGeneration },
      );
      await page.waitForFunction(
        () => !document.querySelector('.sp-cu-stop-btn')?.classList.contains('visible'),
      );
      console.log('[side_panel] computer-use Stop lifecycle rendered');
    }
    await page.close();
  }

  {
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 400, height: 800 });
    await page.goto(`chrome-extension://${extId}/src/side_panel.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    const now = Date.now();
    await page.evaluate(
      async ({ now }) => {
        const storedOwner = {
          accountId: 'history-smoke-account-a',
          authIncarnation: 'history-smoke-session-a',
        };
        await chrome.storage.session.remove('agi_browser_conversation_owners_v1');
        await chrome.storage.local.set({
          agi_onboarding_completed: true,
          agi_browser_conversations_v2: {
            version: 2,
            activeConversationId: 'history-chrome-review',
            activeOwner: storedOwner,
            conversations: [
              {
                id: 'history-chrome-review',
                owner: storedOwner,
                title: 'Chrome launch review',
                savedAt: now,
                routing: { selectedModel: 'auto', effort: 'high' },
                messages: [
                  {
                    role: 'user',
                    content: 'Review Chrome permission notes before launch',
                    timestamp: now,
                  },
                ],
              },
              {
                id: 'history-dinner',
                owner: storedOwner,
                title: 'Dinner ideas',
                savedAt: now - 1000,
                routing: { selectedModel: 'auto' },
                messages: [
                  {
                    role: 'user',
                    content: 'Suggest a vegetarian pasta',
                    timestamp: now - 1000,
                  },
                ],
              },
            ],
          },
        });
      },
      { now },
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // Until the panel settles as signed out the button may still show; once it settles the button is
    // hidden. Either way, no stored chat of another account may appear.
    if (await page.locator('#sp-history-btn').isVisible()) {
      await page.click('#sp-history-btn');
      await page.waitForSelector('#sp-recents:not([hidden])');
      await page.waitForTimeout(200);
    }
    const ownerBoundary = await page.evaluate(async () => {
      const stored = await chrome.storage.local.get('agi_browser_conversations_v2');
      const ownerStore = await chrome.storage.session.get('agi_browser_conversation_owners_v1');
      return {
        storedCount: stored.agi_browser_conversations_v2?.conversations?.length ?? 0,
        visibleItems: document.querySelectorAll('.sp-drawer-history-item').length,
        leakedTitle: document.body.textContent?.includes('Chrome launch review') === true,
        panelOwnerCount: Object.keys(ownerStore.agi_browser_conversation_owners_v1?.owners ?? {})
          .length,
      };
    });
    if (
      ownerBoundary.storedCount !== 2 ||
      ownerBoundary.visibleItems !== 0 ||
      ownerBoundary.leakedTitle ||
      ownerBoundary.panelOwnerCount !== 0
    ) {
      fail(`signed-out history crossed its account owner: ${JSON.stringify(ownerBoundary)}`);
    }

    const outbound = await page.evaluate(async () => {
      const originalSendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
      globalThis.__agiSignedOutChatMessage = null;
      chrome.runtime.sendMessage = (message, ...args) => {
        if (message?.type === 'CHAT_MESSAGE') {
          globalThis.__agiSignedOutChatMessage = structuredClone(message);
        }
        return originalSendMessage(message, ...args);
      };
      const input = document.getElementById('sp-input');
      const send = document.getElementById('sp-send-btn');
      const messageCountBefore = document.querySelectorAll('#sp-messages > *').length;
      input.disabled = false;
      input.value = 'Do not send without an owner';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      send.disabled = false;
      send.click();
      await new Promise((resolve) => setTimeout(resolve, 200));
      return {
        captured: globalThis.__agiSignedOutChatMessage,
        messageCountBefore,
        messageCountAfter: document.querySelectorAll('#sp-messages > *').length,
        thinkingCount: document.querySelectorAll('.sp-thinking-wrap').length,
      };
    });
    if (
      outbound.captured !== null ||
      outbound.messageCountAfter !== outbound.messageCountBefore ||
      outbound.thinkingCount !== 0
    ) {
      fail(`signed-out composer crossed its account owner: ${JSON.stringify(outbound)}`);
    }
    console.log(
      `\n[history-owner] signedOutHidden=true stored=${ownerBoundary.storedCount} outboundBlocked=true`,
    );
    const recordingBoundary = await page.evaluate(async () => {
      const storageKey = 'agi_saved_shortcuts';
      const recording = {
        id: 'recording-owner-smoke',
        name: 'Owner-only recording',
        ownerAccountId: 'synthetic-recording-owner',
        actions: [{ id: 'step-1', type: 'click', selector: '#fixture-button' }],
        createdAt: 1,
        createdByOrigin: '__extension_page__',
        startUrl: 'https://recorded.example',
      };
      try {
        await chrome.storage.local.set({ [storageKey]: [recording] });
        const listed = await chrome.runtime.sendMessage({ type: 'LIST_SHORTCUTS' });
        const removed = await chrome.runtime.sendMessage({
          type: 'DELETE_SHORTCUT',
          shortcutId: recording.id,
        });
        const stored = (await chrome.storage.local.get(storageKey))[storageKey];
        return {
          visible: listed?.shortcuts?.length,
          removed: removed?.success,
          retained: stored?.[0]?.id === recording.id,
        };
      } finally {
        await chrome.storage.local.remove(storageKey);
      }
    });
    if (
      recordingBoundary.visible !== 0 ||
      recordingBoundary.removed !== false ||
      !recordingBoundary.retained
    ) {
      fail(`signed-out recording access crossed its owner: ${JSON.stringify(recordingBoundary)}`);
    }
    console.log('\n[recording-owner] hidden=true deleteDenied=true retained=true');
    await page.evaluate(() => chrome.storage.local.remove('agi_browser_conversations_v2'));
    await page.close();
  }

  {
    const origin = `http://127.0.0.1:${formPort}`;
    const oldSites = await sw.evaluate(
      async () => (await chrome.storage.local.get('agi_site_allowlist')).agi_site_allowlist,
    );
    await sw.evaluate((value) => chrome.storage.local.set({ agi_site_allowlist: [value] }), origin);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    try {
      await page.goto(`${origin}/in-page-focus`);
      const launcherHost = page.locator('[data-agi-launcher]');
      await launcherHost.waitFor({ state: 'visible' });
      const launcher = await launcherHost.boundingBox();
      if (!launcher) throw new Error('The in-page launcher did not render.');
      await page.mouse.click(launcher.x + launcher.width / 2, launcher.y + launcher.height / 2);

      const tree = (await cdp.send('DOM.getDocument', { depth: -1, pierce: true })).root;
      const nodes = function* walk(node) {
        yield node;
        for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])])
          yield* walk(child);
      };
      const resolved = [];
      for (const node of [...nodes(tree)].filter(({ localName }) =>
        ['canvas', 'textarea'].includes(localName),
      )) {
        const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: node.backendNodeId });
        resolved.push([node.localName, object.objectId]);
      }
      const canvases = resolved.filter(([kind]) => kind === 'canvas');
      const input = resolved.find(([kind]) => kind === 'textarea')?.[1];
      if (canvases.length !== 2 || !input)
        throw new Error('The in-page composer or brand marks are missing.');
      const read = async (objectId, functionDeclaration) =>
        (
          await cdp.send('Runtime.callFunctionOn', {
            objectId,
            functionDeclaration,
            awaitPromise: true,
            returnByValue: true,
          })
        ).result.value;
      const colorPresent = await Promise.all(
        canvases.map(([, id]) =>
          read(
            id,
            `function () {
        const pixels = this.getContext('2d').getImageData(0, 0, this.width, this.height).data;
        return pixels.some((value, i) => i % 4 === 2 && value > pixels[i - 2] + 50 && pixels[i + 1] > 0);
      }`,
          ),
        ),
      );
      if (!colorPresent.every(Boolean))
        fail('in-page assistant: the ribbon did not render under page CSP');

      const focusStyle = () =>
        read(
          input,
          `function () {
        const style = getComputedStyle(this);
        return {
          outline: style.outlineStyle,
          shadow: style.boxShadow,
          border: style.borderColor,
          pointer: this.hasAttribute('data-pointer-focus'),
          focused: this === this.getRootNode().activeElement
        };
      }`,
        );
      const pointer = await focusStyle();
      if (
        !pointer.focused ||
        !pointer.pointer ||
        pointer.outline !== 'none' ||
        pointer.shadow !== 'none'
      )
        fail(
          `in-page assistant: pointer activation changed focus chrome ${JSON.stringify(pointer)}`,
        );
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      const keyboard = await focusStyle();
      if (
        !keyboard.focused ||
        keyboard.pointer ||
        keyboard.outline !== 'solid' ||
        keyboard.shadow !== 'none' ||
        keyboard.border !== pointer.border
      )
        fail(
          `in-page assistant: keyboard focus lacked its single outline ${JSON.stringify(keyboard)}`,
        );
      const center = await read(
        input,
        `async function () {
        await Promise.allSettled(this.closest('.agi-panel').getAnimations().map((animation) => animation.finished));
        const rect = this.getBoundingClientRect();
        return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      }`,
      );
      await page.mouse.click(center.x, center.y);
      const clicked = await focusStyle();
      if (JSON.stringify(clicked) !== JSON.stringify(pointer))
        fail(
          `in-page assistant: clicking the input changed focus chrome ${JSON.stringify(clicked)}`,
        );
      console.log(
        '[in-page assistant] branded launcher and panel, quiet pointer focus, visible keyboard focus',
      );
    } finally {
      await cdp.detach();
      await page.close();
      await sw.evaluate(async (previous) => {
        if (previous === undefined) await chrome.storage.local.remove('agi_site_allowlist');
        else await chrome.storage.local.set({ agi_site_allowlist: previous });
      }, oldSites);
    }
  }

  async function runWebMCPSmoke(control, target, baseUrl) {
    const parsedBaseUrl = new URL(baseUrl);
    const webMCPOrigin = parsedBaseUrl.origin;
    const targetUrlPart = `${parsedBaseUrl.host}${parsedBaseUrl.pathname}`;
    await control.evaluate(
      (origin) => chrome.storage.local.set({ agi_site_allowlist: [origin] }),
      webMCPOrigin,
    );
    const firstUrl = `${baseUrl}?account=one#start`;
    const secondUrl = `${baseUrl}?account=two#details`;
    await target.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await target.waitForTimeout(1500);
    await target.evaluate((url) => history.replaceState({}, '', url), firstUrl);
    await target.waitForTimeout(300);

    async function discoverTools(pageGeneration) {
      return control.evaluate(
        async ({ generation, targetUrlPart }) => {
          const tabs = await chrome.tabs.query({});
          const targetTab = tabs.find((tab) => tab.url?.includes(targetUrlPart));
          if (!targetTab?.id) return { success: false, error: 'Synthetic target tab not found' };
          let response;
          for (let attempt = 0; attempt < 8; attempt += 1) {
            response = await chrome.runtime.sendMessage({
              type: 'WEBMCP_DISCOVER_TOOLS',
              tabId: targetTab.id,
              pageGeneration: generation,
            });
            if (response?.success === true) return response;
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          return response;
        },
        { generation: pageGeneration, targetUrlPart },
      );
    }

    const firstDiscovery = await discoverTools(41);
    await target.evaluate((url) => history.pushState({}, '', url), secondUrl);
    await target.waitForTimeout(300);
    const secondDiscovery = await discoverTools(42);
    const webmcpState = {
      firstSuccess: firstDiscovery?.success,
      firstError: firstDiscovery?.error,
      firstGeneration: firstDiscovery?.pageGeneration,
      firstUrl: firstDiscovery?.url,
      firstTools: firstDiscovery?.tools?.map((tool) => tool.name),
      secondSuccess: secondDiscovery?.success,
      secondError: secondDiscovery?.error,
      secondGeneration: secondDiscovery?.pageGeneration,
      secondUrl: secondDiscovery?.url,
      secondTools: secondDiscovery?.tools?.map((tool) => tool.name),
    };
    if (
      webmcpState.firstSuccess !== true ||
      webmcpState.secondSuccess !== true ||
      webmcpState.firstGeneration !== 41 ||
      webmcpState.secondGeneration !== 42 ||
      webmcpState.firstUrl !== baseUrl ||
      webmcpState.secondUrl !== webmcpState.firstUrl ||
      !webmcpState.firstTools?.includes('submit_application') ||
      !webmcpState.secondTools?.includes('submit_application')
    ) {
      fail(`WebMCP runtime discovery/epoch mismatch ${JSON.stringify(webmcpState)}`);
    }
    console.log(
      `\n[webmcp] realBackground=ok generations=${webmcpState.firstGeneration}->${webmcpState.secondGeneration} redactedUrl=${webmcpState.secondUrl}`,
    );
  }

  {
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 400, height: 800 });
    await page.goto(`chrome-extension://${extId}/src/side_panel.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    await page.evaluate(async () => {
      await chrome.storage.session.remove('agi_browser_conversation_owners_v1');
      await chrome.storage.local.set({
        agi_onboarding_completed: true,
        agi_quick_mode: true,
      });
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () =>
        document.getElementById('sp-cloud-gate-message')?.textContent !==
        'Checking your AGI Cloud account…',
      undefined,
      { timeout: 15000 },
    );
    // Signed out there is no admitted routing, so the stored preference must not surface a Quick
    // control anywhere: not in the composer and not among the model sheet's Filters choices.
    const quickState = {
      preference: await page.evaluate(
        async () => (await chrome.storage.local.get('agi_quick_mode')).agi_quick_mode,
      ),
      ...(await readQuickPickerState(page)),
    };
    if (
      quickState.preference !== true ||
      quickState.legacyToggle ||
      !quickState.filtersExpanded ||
      quickState.filterChips === 0 ||
      quickState.quickChips !== 0 ||
      quickState.filtersValue?.includes('Quick') !== false
    ) {
      fail(`Quick must remain unavailable without admitted routing: ${JSON.stringify(quickState)}`);
    }

    const signedOutQuick = await page.evaluate(async () => {
      const originalSendMessage = chrome.runtime.sendMessage.bind(chrome.runtime);
      globalThis.__agiQuickChatMessage = null;
      chrome.runtime.sendMessage = (message, ...args) => {
        if (message?.type === 'CHAT_MESSAGE') {
          globalThis.__agiQuickChatMessage = structuredClone(message);
        }
        return originalSendMessage(message, ...args);
      };
      const input = document.getElementById('sp-input');
      const send = document.getElementById('sp-send-btn');
      const messageCountBefore = document.querySelectorAll('#sp-messages > *').length;
      input.disabled = false;
      input.value = 'Quick must still require an owner';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      send.disabled = false;
      send.click();
      await new Promise((resolve) => setTimeout(resolve, 200));
      return {
        captured: globalThis.__agiQuickChatMessage,
        preference: (await chrome.storage.local.get('agi_quick_mode')).agi_quick_mode,
        quickControls: document.querySelectorAll('#sp-quick-mode-toggle, [data-quick]').length,
        messageCountBefore,
        messageCountAfter: document.querySelectorAll('#sp-messages > *').length,
        thinkingCount: document.querySelectorAll('.sp-thinking-wrap').length,
      };
    });
    if (
      signedOutQuick.captured !== null ||
      signedOutQuick.preference !== true ||
      signedOutQuick.quickControls !== 0 ||
      signedOutQuick.messageCountAfter !== signedOutQuick.messageCountBefore ||
      signedOutQuick.thinkingCount !== 0
    ) {
      fail(`Quick bypassed the signed-out owner gate: ${JSON.stringify(signedOutQuick)}`);
    }
    console.log('\n[quick-owner] preference=retained signedOutQuick=unavailable outbound=blocked');
    await page.close();
  }

  {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extId}/src/options.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    // The account row renders "Checking your account…" with no controls until
    // the status probe settles, and in CI that probe retries against an
    // unroutable Clerk fixture. Wait for the settled row, not a fixed delay.
    await page.waitForFunction(
      () =>
        Boolean(
          document.getElementById('opt-signin-btn') || document.getElementById('opt-logout-btn'),
        ),
      { timeout: 30000 },
    );
    const accountState = await page.evaluate(() => ({
      signInVisible: Boolean(document.getElementById('opt-signin-btn')),
      logOutVisible: Boolean(document.getElementById('opt-logout-btn')),
    }));
    if (!accountState.signInVisible || accountState.logOutVisible) {
      fail(`signed-out options account: unexpected controls ${JSON.stringify(accountState)}`);
    }
    await captureScreenshot(page, 'agi-chrome-exact-options-local-settings-signed-out.png', {
      fullPage: true,
    });
    await page.close();
  }

  {
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(`chrome-extension://${extId}/src/side_panel.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          chrome.storage.local.set({ agi_onboarding_completed: false }, resolve),
        ),
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(
      () => document.getElementById('sp-onboarding-prompt')?.classList.contains('visible') === true,
    );
    const prompt = await page.evaluate(() => {
      const element = document.getElementById('sp-onboarding-prompt');
      const buttons = [...(element?.querySelectorAll('button') ?? [])].filter((b) => !b.hidden);
      return {
        role: element?.getAttribute('role'),
        kind: element?.dataset['kind'],
        label: element?.getAttribute('aria-label'),
        actions: buttons.map((b) => b.textContent?.trim()),
        disclosures: element?.querySelectorAll('.sp-onboarding-disclosures li').length ?? 0,
        legacyOverlay: Boolean(document.getElementById('sp-onboarding-overlay')),
      };
    });
    if (
      prompt.role !== 'note' ||
      prompt.kind !== 'review' ||
      !prompt.label ||
      prompt.actions.join() !== 'Got it,Read the details' ||
      prompt.disclosures === 0 ||
      prompt.legacyOverlay
    ) {
      fail(`onboarding: review prompt contract failed ${JSON.stringify(prompt)}`);
    }
    await page.getByRole('button', { name: 'Got it', exact: true }).click();
    await page.waitForFunction(
      async () =>
        document.getElementById('sp-onboarding-prompt')?.classList.contains('visible') === false &&
        Boolean(
          (await chrome.storage.local.get('agi_onboarding_disclosures'))[
            'agi_onboarding_disclosures'
          ],
        ),
    );
    const tabs = await context.pages();
    if (tabs.some((tab) => tab.url().includes('/src/welcome.html'))) {
      fail('onboarding: a welcome page opened');
    }
    console.log('\n[onboarding] reviewPrompt=note disclosures=inline acknowledged=panel');
    await page.close();
  }

  {
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 400, height: 800 });
    const errors = [];
    const warnings = [];
    page.on('console', (message) => {
      if (message.type() === 'warning' || message.type() === 'warn') {
        warnings.push(message.text());
      }
    });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    await page.goto(`chrome-extension://${extId}/src/side_panel.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    await page.evaluate(
      () => new Promise((res) => chrome.storage.local.set({ agi_onboarding_completed: true }, res)),
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    const bootPlaceholder = await page.getAttribute('#sp-input', 'placeholder');
    if (bootPlaceholder === 'Type / for commands') {
      fail('chat surface: composer placeholder showed the stale literal on boot');
    }
    await page
      .waitForFunction(
        () =>
          document.getElementById('sp-cloud-gate-message')?.textContent !==
          'Checking your AGI Cloud account…',
        { timeout: 15000 },
      )
      .catch(() => fail('chat surface: account gate never left the checking state'));

    const visibleSecondaryChrome = await page.evaluate(() =>
      ['sp-auth-bar', 'sp-toolbar', 'sp-prompt-chips'].filter((id) => {
        const element = document.getElementById(id);
        if (!element) return false;
        const style = getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden';
      }),
    );
    if (visibleSecondaryChrome.length > 0) {
      fail(
        `chat surface: secondary controls should stay behind menus, but these are visible: ${visibleSecondaryChrome.join(', ')}`,
      );
    }
    // What the unstubbed package shows before anyone signs in depends on whether its sign-in host
    // answers. CI builds against a host that never resolves, so the worker cannot read the sign-in
    // and the panel must say so and offer Retry: a failed read is never shown as signed out. The
    // signed-out screen is then checked on a panel whose worker answers that nobody is signed in.
    let signedOutPage = page;
    if (usesNonRoutableAuthFixture) {
      await checkCompactCloudGate(page, 'Retry');
      const unreadPlaceholder = await page.getAttribute('#sp-input', 'placeholder');
      if (unreadPlaceholder === 'Sign in to chat') {
        fail('chat surface: a sign-in that could not be read was shown as signed out');
      }
      signedOutPage = await openCloudComposerFixture(context, extId, { signedOut: true });
      signedOutPage.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      await signedOutPage
        .waitForFunction(
          () =>
            document.getElementById('sp-cloud-gate-message')?.textContent !==
            'Checking your AGI Cloud account…',
          { timeout: 15000 },
        )
        .catch(() => fail('chat surface: signed-out account gate never left the checking state'));
    }
    const composerPlaceholder = await signedOutPage.getAttribute('#sp-input', 'placeholder');
    if (composerPlaceholder !== 'Sign in to chat') {
      fail(`chat surface: signed-out composer placeholder was "${composerPlaceholder}"`);
    }

    const signedOutGate = await signedOutPage.evaluate(() => {
      const gate = document.getElementById('sp-cloud-gate');
      const input = document.getElementById('sp-input');
      return {
        gateVisible:
          !!gate &&
          getComputedStyle(gate).display !== 'none' &&
          getComputedStyle(gate).visibility !== 'hidden',
        inputDisabled: input instanceof HTMLTextAreaElement && input.disabled,
        modelSelectorHidden: !document
          .getElementById('sp-model-selector-btn')
          ?.getBoundingClientRect().height,
        modelGuide: document.querySelector('#sp-model-dropdown .sp-menu-note')?.textContent,
      };
    });
    if (!signedOutGate.gateVisible || !signedOutGate.inputDisabled) {
      fail(
        `signed-out chat: expected an actionable sign-in gate and disabled composer, got ${JSON.stringify(signedOutGate)}`,
      );
    }
    if (!signedOutGate.modelSelectorHidden || signedOutGate.modelGuide !== 'Sign in for models') {
      fail(
        `model picker: signed-out state advertised unusable controls ${JSON.stringify(signedOutGate)}`,
      );
    }

    for (const colorScheme of ['dark', 'light']) {
      await signedOutPage.emulateMedia({ colorScheme });
      const contrast = await measureComposerContrast(signedOutPage, true);
      for (const item of contrast) {
        if (item.contrast < item.minimum) {
          fail(
            `contrast ${colorScheme}: ${item.label} ${item.contrast.toFixed(2)}:1 < ${item.minimum}:1`,
          );
        }
      }
      console.log(`[contrast ${colorScheme}] ${JSON.stringify(contrast)}`);
      for (const width of [320, 360, 390, 500]) {
        await signedOutPage.setViewportSize({ width, height: 800 });
        await checkCompactCloudGate(signedOutPage, 'Sign in');
        await captureScreenshot(
          signedOutPage,
          `agi-chrome-side-panel-${colorScheme}-${width}-signed-out.png`,
        );
      }
    }
    await signedOutPage.emulateMedia({ colorScheme: 'dark' });
    await signedOutPage.setViewportSize({ width: 400, height: 800 });
    if (screenshotDirectory) {
      await signedOutPage.waitForFunction(
        () => {
          const heading = document.getElementById('sp-cloud-gate-title')?.textContent ?? '';
          const action = document.getElementById('sp-cloud-gate-action');
          return (
            heading === 'Sign in to chat' && action?.textContent === 'Sign in' && !action.hidden
          );
        },
        undefined,
        { timeout: 30_000 },
      );
    }

    const authBridge = await page.evaluate(() =>
      Promise.race([
        chrome.runtime.sendMessage({ type: 'GET_CLOUD_AUTH_TOKEN', refresh: true }),
        new Promise((resolve) =>
          setTimeout(() => resolve({ success: false, error: 'auth probe timed out' }), 10_000),
        ),
      ]),
    );
    if (usesNonRoutableAuthFixture) {
      if (!authBridge || authBridge.success !== false) {
        fail(`auth bridge: CI fixture did not fail closed: ${JSON.stringify(authBridge)}`);
      }
      console.log('[auth-bridge] non-routable CI fixture failed closed as expected');
    } else if (!authBridge || authBridge.success !== true) {
      fail(`auth bridge: background Sync Host probe failed: ${JSON.stringify(authBridge)}`);
    }
    const extensionPageRejections = warnings.filter(
      (warning) =>
        /Rejected (message from non-allowlisted sender|extension-page-only message)/.test(
          warning,
        ) && warning.includes(`chrome-extension://${extId}/src/side_panel.html`),
    );
    if (extensionPageRejections.length > 0) {
      fail(`auth bridge: extension-owned side panel was rejected by policy`);
    }

    await captureScreenshot(signedOutPage, 'agi-chrome-exact-side-panel-signed-out-local.png');
    const unavailablePage = await openCloudComposerFixture(context, extId, { unavailable: true });
    for (const width of [320, 360, 500]) {
      await unavailablePage.setViewportSize({ width, height: 800 });
      await checkCompactCloudGate(unavailablePage, 'Retry');
    }
    await captureScreenshot(unavailablePage, 'agi-chrome-exact-side-panel-cloud-retry.png');
    await unavailablePage.close();

    // A stored Quick preference rides into both signed-in fixtures: this one withholds Quick routing.
    await sw.evaluate(() => chrome.storage.local.set({ agi_quick_mode: true }));
    const composerPage = await openCloudComposerFixture(context, extId);
    composerPage.on('pageerror', (error) => errors.push('pageerror: ' + error.message));
    await composerPage.waitForSelector('#sp-input:enabled');
    for (const colorScheme of ['dark', 'light']) {
      await composerPage.emulateMedia({ colorScheme });
      for (const item of await measureComposerContrast(composerPage)) {
        if (item.contrast < item.minimum) {
          fail(
            `composer contrast ${colorScheme}: ${item.label} ${item.contrast.toFixed(2)}:1 < ${item.minimum}:1`,
          );
        }
      }
      for (const width of [320, 390, 500]) {
        await composerPage.setViewportSize({ width, height: 800 });
        for (const [button, popup, filename] of [
          ['#sp-model-selector-btn', '#sp-model-dropdown', 'model-menu'],
          ['#sp-autonomy-chip', '#sp-autonomy-popover', 'approval-menu'],
        ]) {
          await composerPage.click(button);
          await composerPage.waitForSelector(`${popup}.open`);
          const box = await composerPage.locator(popup).boundingBox();
          if (
            !box ||
            box.x < -1 ||
            box.x + box.width > width + 1 ||
            box.y < -1 ||
            box.y + box.height > 801
          ) {
            fail(
              `responsive ${colorScheme}/${width}: ${popup} escaped viewport ${JSON.stringify(box)}`,
            );
          }
          await captureScreenshot(
            composerPage,
            `agi-chrome-side-panel-${colorScheme}-${width}-${filename}.png`,
          );
          await composerPage.keyboard.press('Escape');
          await composerPage.waitForSelector(`${popup}.open`, { state: 'hidden' });
        }
      }
    }
    await composerPage.emulateMedia({ colorScheme: 'dark' });
    await composerPage.setViewportSize({ width: 400, height: 800 });

    const composerMetrics = await composerPage.evaluate(() => {
      const shell = document.getElementById('sp-composer-shell');
      const history = document.getElementById('sp-history-btn');
      const input = document.getElementById('sp-input');
      const toolbar = document.getElementById('sp-composer-bar');
      const bounds = shell?.getBoundingClientRect();
      const inputBounds = input?.getBoundingClientRect();
      const toolbarBounds = toolbar?.getBoundingClientRect();
      const controls = [...(shell?.querySelectorAll('button') ?? [])].filter((button) => {
        const box = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        return (
          box.width > 0 &&
          box.height > 0 &&
          style.visibility !== 'hidden' &&
          Number(style.opacity) > 0
        );
      });
      const minimumTarget = matchMedia('(pointer: coarse)').matches ? 44 : 24;
      return {
        shellHeight: bounds?.height ?? 0,
        inputReadable: Boolean(
          inputBounds && inputBounds.height >= parseFloat(getComputedStyle(input).lineHeight),
        ),
        rowsOrdered: Boolean(
          inputBounds && toolbarBounds && inputBounds.bottom <= toolbarBounds.top + 1,
        ),
        controlsUsable: Boolean(
          bounds &&
          controls.length >= 3 &&
          controls.every((button) => {
            const box = button.getBoundingClientRect();
            return (
              box.width >= minimumTarget &&
              box.height >= minimumTarget &&
              box.left >= bounds.left - 1 &&
              box.right <= bounds.right + 1 &&
              box.top >= bounds.top - 1 &&
              box.bottom <= bounds.bottom + 1
            );
          }),
        ),
        historyVisible:
          !!history &&
          getComputedStyle(history).display !== 'none' &&
          getComputedStyle(history).visibility !== 'hidden',
      };
    });
    if (
      !composerMetrics.inputReadable ||
      !composerMetrics.rowsOrdered ||
      !composerMetrics.controlsUsable ||
      !composerMetrics.historyVisible
    ) {
      fail(
        `chat surface: expected readable input, contained toolbar controls and visible history, got ${JSON.stringify(composerMetrics)}`,
      );
    }
    const composerFocus = () =>
      composerPage.locator('#sp-composer-shell').evaluate(async (shell) => {
        await Promise.allSettled(shell.getAnimations().map((animation) => animation.finished));
        const card = getComputedStyle(shell);
        const input = getComputedStyle(document.getElementById('sp-input'));
        return {
          border: card.borderColor,
          shadow: card.boxShadow,
          outerOutline: card.outlineStyle,
          innerOutline: input.outlineStyle,
        };
      });
    await composerPage.locator('#sp-input').blur();
    const restingFocusStyles = await composerFocus();
    await composerPage.locator('#sp-input').click();
    const pointerFocusStyles = await composerFocus();
    if (JSON.stringify(pointerFocusStyles) !== JSON.stringify(restingFocusStyles))
      fail(
        `composer: clicking the draft field changed its chrome from ${JSON.stringify(restingFocusStyles)} to ${JSON.stringify(pointerFocusStyles)}`,
      );
    await composerPage.keyboard.press('Shift+Tab');
    await composerPage.keyboard.press('Tab');
    if (!(await composerPage.locator('#sp-input').evaluate((el) => el === document.activeElement)))
      fail('composer: Tab did not return focus to the draft field');
    const keyboardFocusStyles = await composerFocus();
    if (keyboardFocusStyles.outerOutline !== 'solid' || keyboardFocusStyles.innerOutline !== 'none')
      fail('composer: keyboard focus should show one outline around the composer');
    else if (JSON.stringify(pointerFocusStyles) === JSON.stringify(restingFocusStyles))
      console.log('[composer] stable pointer focus and a single keyboard outline');

    const composerHeight = () =>
      composerPage.locator('#sp-composer-shell').evaluate((el) => el.clientHeight);
    const emptyHeight = await composerHeight();
    await composerPage.fill('#sp-input', 'A wrapped draft in the Chrome side panel. '.repeat(20));
    if ((await composerHeight()) <= emptyHeight) fail('composer: wrapped draft did not grow');
    await composerPage.fill('#sp-input', '');
    if ((await composerHeight()) !== emptyHeight)
      fail('composer: clearing did not restore its empty height');
    await composerPage.fill('#sp-input', 'hello from the smoke');
    const typed = await composerPage.inputValue('#sp-input');
    if (typed !== 'hello from the smoke')
      fail(`composer: input did not accept text (got "${typed}")`);

    // Signed out, the header offers only the way in: Recent chats, New chat and the model choice
    // need an account.
    await signedOutPage.waitForSelector('#sp-history-btn[hidden]', {
      state: 'attached',
      timeout: 8000,
    });
    const signedOutHeader = await signedOutPage.evaluate(() => ({
      historyHidden: document.getElementById('sp-history-btn')?.hidden === true,
      newChatHidden: document.getElementById('sp-new-chat-btn')?.hidden === true,
      modelHidden: [...document.querySelectorAll('.sp-model-selector-wrap')].every(
        (node) => node.hidden,
      ),
      recentsClosed: document.getElementById('sp-recents')?.hidden !== false,
      unfinishedActions: [
        document.getElementById('sp-drawer-console-btn'),
        document.getElementById('sp-drawer-open-desktop-btn'),
      ].filter(Boolean).length,
    }));
    if (
      !signedOutHeader.historyHidden ||
      !signedOutHeader.newChatHidden ||
      !signedOutHeader.modelHidden ||
      !signedOutHeader.recentsClosed ||
      signedOutHeader.unfinishedActions !== 0
    ) {
      fail(`signed-out header: unexpected controls ${JSON.stringify(signedOutHeader)}`);
    } else {
      console.log('[signed-out header] recent chats, new chat and model choice hidden');
    }

    await signedOutPage.click('#sp-menu-btn');
    const moreState = await signedOutPage.evaluate(() => {
      const menu = document.getElementById('sp-more-menu');
      return {
        open: menu?.hidden === false,
        role: menu?.getAttribute('role'),
        labels: [...(menu?.querySelectorAll('[role="menuitem"]') ?? [])].map((row) =>
          row.textContent?.trim(),
        ),
        version: menu?.querySelector('.sp-more-footer')?.textContent,
        fullHeightDrawer: Boolean(document.getElementById('sp-drawer')),
        focusOnFirst: document.activeElement === menu?.querySelector('[role="menuitem"]'),
      };
    });
    if (
      !moreState.open ||
      moreState.role !== 'menu' ||
      moreState.labels.length < 3 ||
      moreState.labels.length > 4 ||
      !moreState.labels.includes('Extension settings') ||
      !/v\d/.test(moreState.version ?? '') ||
      moreState.fullHeightDrawer ||
      !moreState.focusOnFirst
    ) {
      fail(`more menu: unexpected popover ${JSON.stringify(moreState)}`);
    }
    await signedOutPage.keyboard.press('ArrowDown');
    const movedFocus = await signedOutPage.evaluate(
      () =>
        document.activeElement === document.querySelectorAll('#sp-more-menu [role="menuitem"]')[1],
    );
    if (!movedFocus) fail('more menu: ArrowDown did not move focus to the second row');
    await signedOutPage.keyboard.press('Escape');
    const moreDismissed = await signedOutPage.evaluate(() => ({
      hidden: document.getElementById('sp-more-menu')?.hidden,
      focusReturned: document.activeElement?.id === 'sp-menu-btn',
    }));
    if (!moreDismissed.hidden || !moreDismissed.focusReturned) {
      fail(`more menu: escape did not dismiss and restore focus ${JSON.stringify(moreDismissed)}`);
    }
    await signedOutPage.click('#sp-menu-btn');
    await signedOutPage.mouse.click(8, 300);
    const moreOutside = await signedOutPage.evaluate(
      () => document.getElementById('sp-more-menu')?.hidden,
    );
    if (!moreOutside) fail('more menu: an outside click did not dismiss it');

    await composerPage.click('#sp-model-selector-btn');
    await composerPage.waitForTimeout(300);
    const modelOpen = await composerPage.evaluate(() => {
      const d = document.getElementById('sp-model-dropdown');
      return !!d && (d.classList.contains('open') || getComputedStyle(d).display !== 'none');
    });
    if (!modelOpen) fail('model picker: selector button did not open the model dropdown');
    if (
      (await composerPage.locator('#sp-model-dropdown').textContent())?.includes(
        'Sign in for models',
      )
    ) {
      fail('model picker: the admitted fixture still asks its owner to sign in');
    }
    const unadmittedQuick = await readQuickPickerState(composerPage);
    if (
      unadmittedQuick.legacyToggle ||
      !unadmittedQuick.filtersExpanded ||
      unadmittedQuick.filterChips === 0 ||
      unadmittedQuick.quickChips !== 0 ||
      unadmittedQuick.filtersValue?.includes('Quick') !== false
    ) {
      fail(
        `model picker: Quick surfaced without admitted routing ${JSON.stringify(unadmittedQuick)}`,
      );
    }
    // The sheet covers the selector while open; its own close button dismisses it.
    await composerPage.getByRole('button', { name: 'Close model picker', exact: true }).click();
    const modelClosed = await composerPage.evaluate(() => ({
      closed: !document.getElementById('sp-model-dropdown')?.classList.contains('open'),
      focusReturned: document.activeElement?.id === 'sp-model-selector-btn',
    }));
    if (!modelClosed.closed || !modelClosed.focusReturned) {
      fail(`model picker: close did not dismiss and restore focus ${JSON.stringify(modelClosed)}`);
    }

    const composerModes = await composerPage.evaluate(() => {
      const input = document.getElementById('sp-input');
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return {
        inertAutonomyControlPresent: Boolean(document.getElementById('sp-action-mode-toggle')),
        // Quick moved from the composer into the model sheet's Filters, shown only when admitted.
        composerQuickPresent: Boolean(
          document.querySelector(
            '#sp-composer-shell #sp-quick-mode-toggle, #sp-composer-shell [data-quick]',
          ),
        ),
        sendHiddenWhenEmpty: document.getElementById('sp-send-btn')?.hidden === true,
      };
    });
    if (!composerModes.sendHiddenWhenEmpty) {
      fail('composer modes: the send button should stay hidden until there is something to send');
    }
    if (composerModes.inertAutonomyControlPresent || composerModes.composerQuickPresent) {
      fail(`composer modes: unexpected controls ${JSON.stringify(composerModes)}`);
    }

    const removedViews = await composerPage.evaluate(() =>
      [
        'sp-tab-workflows',
        'sp-workflows',
        'sp-tab-cloud-runs',
        'sp-tab-page',
        'sp-quota-badge',
      ].filter((id) => document.getElementById(id)),
    );
    if (removedViews.length > 0) {
      fail(`panel chrome: views that moved to Options are still built: ${removedViews.join(', ')}`);
    }

    const slashOpened = await composerPage.evaluate(() => {
      const input = document.getElementById('sp-input');
      if (!input) return null;
      input.value = '/su';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const menu = document.getElementById('sp-slash-menu');
      const items = Array.from(document.querySelectorAll('.sp-slash-item'));
      return {
        visible: menu?.classList.contains('visible') === true,
        names: items.map((i) => i.querySelector('.sp-slash-name')?.textContent ?? ''),
        hasHint: items.some((i) => (i.querySelector('.sp-slash-hint')?.textContent ?? '') !== ''),
        activeDescendant: input.getAttribute('aria-activedescendant'),
      };
    });
    if (
      !slashOpened?.visible ||
      slashOpened.names.length !== 1 ||
      slashOpened.names[0] !== '/summarize' ||
      !slashOpened.hasHint ||
      !slashOpened.activeDescendant
    ) {
      fail(`slash menu: did not open on "/su" ${JSON.stringify(slashOpened)}`);
    }

    const press = (key) => `
      document.getElementById('sp-input').dispatchEvent(
        new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true })
      );`;

    const messagesBefore = await composerPage.evaluate(
      () => document.querySelectorAll('#sp-messages > *').length,
    );
    const slashAfter = await composerPage.evaluate(`(() => {${press('Enter')}
      return {
        value: document.getElementById('sp-input').value,
        menuVisible: document.getElementById('sp-slash-menu').classList.contains('visible'),
        messageCount: document.querySelectorAll('#sp-messages > *').length,
      };
    })()`);
    if (slashAfter.value !== '/summarize ' || slashAfter.menuVisible) {
      fail(`slash menu: Enter did not complete the command ${JSON.stringify(slashAfter)}`);
    }
    if (slashAfter.messageCount !== messagesBefore) {
      fail('slash menu: Enter sent the raw fragment instead of completing the command');
    }

    const slashArrow = await composerPage.evaluate(`(() => {
      const input = document.getElementById('sp-input');
      input.value = '/t';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      const opened = document.querySelectorAll('.sp-slash-item').length;
      ${press('ArrowDown')}
      const items = Array.from(document.querySelectorAll('.sp-slash-item'));
      return { opened, activeIndex: items.findIndex((item) => item.classList.contains('active')) };
    })()`);
    if (slashArrow.opened < 2 || slashArrow.activeIndex !== 1) {
      fail(`slash menu: ArrowDown did not move selection ${JSON.stringify(slashArrow)}`);
    }

    const slashEscape = await composerPage.evaluate(`(() => {${press('Escape')}
      return {
        closed: !document.getElementById('sp-slash-menu').classList.contains('visible'),
        value: document.getElementById('sp-input').value,
      };
    })()`);
    if (!slashEscape.closed || slashEscape.value !== '/t') {
      fail(`slash menu: Escape behaviour wrong ${JSON.stringify(slashEscape)}`);
    }
    await composerPage.evaluate(() => {
      const input = document.getElementById('sp-input');
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    console.log(
      `\n[slash-menu] opened=${slashOpened.names[0]} enterCompleted="${slashAfter.value.trim()}" arrowNav=ok escapeDismissed=${slashEscape.closed} noStrayMessage=true`,
    );

    if (await composerPage.evaluate(() => globalThis.__agiSmokeUnexpectedChat === true)) {
      fail('composer: emitted a cloud chat request during local interaction checks');
    }
    await composerPage.close();

    // The positive control: with Quick routing admitted, the stored preference shows as a pressed
    // Quick chip under Filters, so the absences above are not passing over a renamed control.
    const admittedQuickPage = await openCloudComposerFixture(context, extId, {
      allowedAutoModes: [quickRoutingProfileId],
    });
    admittedQuickPage.on('pageerror', (error) => errors.push('pageerror: ' + error.message));
    await admittedQuickPage.waitForSelector('#sp-input:enabled');
    await admittedQuickPage.click('#sp-model-selector-btn');
    await admittedQuickPage.waitForSelector('#sp-model-dropdown.open');
    const admittedQuick = await readQuickPickerState(admittedQuickPage);
    if (
      admittedQuick.legacyToggle ||
      !admittedQuick.filtersExpanded ||
      admittedQuick.quickChips !== 1 ||
      admittedQuick.quickPressed !== 'true' ||
      admittedQuick.quickLabel !== 'Quick' ||
      admittedQuick.filtersValue?.includes('Quick') !== true
    ) {
      fail(`model picker: admitted Quick routing did not surface ${JSON.stringify(admittedQuick)}`);
    }
    if (await admittedQuickPage.evaluate(() => globalThis.__agiSmokeUnexpectedChat === true)) {
      fail('model picker: the Quick fixture emitted a cloud chat request');
    }
    await admittedQuickPage.close();
    await sw.evaluate(() => chrome.storage.local.remove('agi_quick_mode'));

    const pageExceptions = errors.filter((e) => e.startsWith('pageerror:'));
    if (pageExceptions.length)
      fail(`interactions: uncaught page exception(s): ${pageExceptions.join(' | ')}`);
    const csp = errors.filter((error) => /Content Security Policy/i.test(error));
    if (csp.length) {
      fail(
        `interactions: CSP violation(s): ${csp.map((error) => error.slice(0, 120)).join(' | ')}`,
      );
    }
    console.log(
      `\n[interactions] composer=ok moreMenu=${moreState.open} modelPicker=${modelOpen} quickChip=${admittedQuick.quickPressed === 'true' ? 'admitted-only' : 'wrong'} authBridge=${usesNonRoutableAuthFixture ? 'fixture-failed-closed' : authBridge.success === true}`,
    );
    if (signedOutPage !== page) await signedOutPage.close();
    await page.close();
  }

  {
    const ORIGIN = 'https://persist-smoke.example.com';
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extId}/src/options.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    await page.evaluate(
      (origin) =>
        new Promise((res) => chrome.storage.local.set({ agi_site_allowlist: [origin] }, res)),
      ORIGIN,
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);
    const rendered = await page.evaluate((o) => document.body.innerHTML.includes(o), ORIGIN);
    const stored = await page.evaluate(
      () =>
        new Promise((res) =>
          chrome.storage.local.get('agi_site_allowlist', (r) => res(r.agi_site_allowlist)),
        ),
    );
    console.log(`\n[persistence] stored=${JSON.stringify(stored)} renderedInDom=${rendered}`);
    if (!Array.isArray(stored) || !stored.includes(ORIGIN))
      fail('persistence: allowlist origin did not round-trip through chrome.storage');
    if (!rendered) fail('persistence: persisted allowlist origin did not render after reload');
    await page.close();
  }

  {
    const FORM_URL = 'http://boards.greenhouse.io/smoketestco/jobs/1234567';
    const PROFILE = {
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: 'ada@example.com',
      phone: '555-0100',
    };
    const ext = await context.newPage();
    await ext.goto(`chrome-extension://${extId}/src/options.html`, {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
    await ext.evaluate(
      ({ profile, origin }) =>
        new Promise((res) =>
          chrome.storage.local.set(
            { agi_autofill_profile: profile, agi_site_allowlist: [origin] },
            res,
          ),
        ),
      { profile: PROFILE, origin: new URL(FORM_URL).origin },
    );

    const form = await context.newPage();
    await form.goto(FORM_URL, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await form.waitForTimeout(1500);

    const runResult = await ext.evaluate(async (urlPart) => {
      const tabs = await chrome.tabs.query({});
      const tab = tabs.find((t) => t.url && t.url.includes(urlPart));
      if (!tab || tab.id == null) return { error: 'form tab not found' };
      try {
        return await chrome.tabs.sendMessage(tab.id, { type: 'AGI_RUN_AUTOFILL' });
      } catch (e) {
        return { error: String(e) };
      }
    }, 'boards.greenhouse.io/smoketestco');

    const filledFirst = await form.inputValue('#first_name');
    const filledEmail = await form.inputValue('#email');
    console.log(
      `\n[autofill] success=${runResult && runResult.success} first_name="${filledFirst}" email="${filledEmail}"`,
    );
    if (!runResult || runResult.success !== true)
      fail(
        `autofill: AGI_RUN_AUTOFILL did not succeed: ${JSON.stringify(runResult).slice(0, 200)}`,
      );
    if (filledFirst !== PROFILE.firstName || filledEmail !== PROFILE.email)
      fail(
        `autofill: fields not filled from profile (first_name="${filledFirst}", email="${filledEmail}")`,
      );
    await runWebMCPSmoke(ext, form, FORM_URL);
    await form.close();
    await ext.close();
  }

  console.log('\nSMOKE RESULT:', process.exitCode ? 'FAIL' : 'PASS');
} catch (e) {
  fail('exception: ' + (e && e.stack ? e.stack : String(e)));
} finally {
  await context?.close();
  await new Promise((r) => server.close(r));
  extensionBundle.cleanup?.();
}
