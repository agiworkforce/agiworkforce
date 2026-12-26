/**
 * webviewContent.webview.test.ts, jsdom-based smoke + security tests
 * for the rendered webview HTML produced by getWebviewContent().
 *
 * Catches F-01-class bugs (TS syntax leaking into the webview JS string
 * body causes the entire script to fail at parse time, breaking the
 * sidebar chat panel) and F-02-class bugs (CSP misconfiguration that
 * would allow inline scripts or third-party domains).
 *
 * @vitest-environment jsdom
 */

import { describe, expect, it } from 'vitest';
import { getWebviewContent } from '../features/sidebar-webview/webviewContent';

function makeWebview() {
  return {
    cspSource: 'vscode-webview://mock',
    asWebviewUri: (uri: { toString(): string }) => ({
      toString: () => uri.toString().replace(/^file:/, 'https://mock'),
    }),
  };
}

function makeExtensionUri() {
  return {
    toString: () => 'file:///mock/extension',
    fsPath: '/mock/extension',
  };
}

function render(tier?: string): string {
  return getWebviewContent(
    makeWebview() as unknown as Parameters<typeof getWebviewContent>[0],
    makeExtensionUri() as unknown as Parameters<typeof getWebviewContent>[1],
    'test-nonce-base64url-32-chars-abcdef',
    'auto',
    'medium',
    true,
    false,
    tier,
  );
}

describe('getWebviewContent, F-01 regression: script must parse without SyntaxError', () => {
  it('every <script> tag body is valid JavaScript', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scripts = Array.from(doc.querySelectorAll('script')).filter(
      (s) => s.textContent && s.textContent.trim().length > 0,
    );
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      const body = script.textContent ?? '';
      // llm-guardrail-allow: parser-only use in a test; the constructed function is never invoked
      expect(() => new Function(body)).not.toThrow();
    }
  });

  it('does not contain TypeScript "as" cast syntax in script bodies', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scripts = Array.from(doc.querySelectorAll('script')).filter(
      (s) => s.textContent && s.textContent.trim().length > 0,
    );
    for (const script of scripts) {
      const body = script.textContent ?? '';
      expect(body).not.toMatch(
        /\bas\s+HTML(?:Option|Div|Button|Input|TextArea|Select|Anchor)Element\b/,
      );
      expect(body).not.toMatch(/\bas\s+Record\s*</);
    }
  });
});

describe('getWebviewContent, CSP', () => {
  it('declares default-src none', () => {
    const html = render();
    expect(html).toMatch(/default-src\s+'none'/);
  });

  it('script-src uses nonce', () => {
    const html = render();
    expect(html).toMatch(/script-src[^;]*'nonce-test-nonce-base64url-32-chars-abcdef'/);
  });

  it('does not allow unsafe-inline scripts', () => {
    const html = render();
    expect(html).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(html).not.toMatch(/script-src[^;]*'unsafe-eval'/);
  });

  it('img-src restricts to cspSource so a rendered transcript cannot beacon out', () => {
    const html = render();
    expect(html).toMatch(/img-src[^;]*vscode-webview:\/\/mock/);
    expect(html).not.toMatch(/img-src[^;]*\*/);
    expect(html).not.toMatch(/img-src[^;]*https:/);
    expect(html).not.toMatch(/img-src[^;]*data:/);
    // Attachment thumbnails are local blob: URLs (VSCODE-THUMBNAIL-BLOB-CSP-01); no network scheme.
    expect(html).toMatch(/img-src[^;]*blob:/);
  });
});

describe('getWebviewContent, structural smoke', () => {
  it('presents workspace chat without a blanket cloud-auth gate', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');

    expect(doc.querySelector('#apiKeyBanner')).toBeNull();
    expect(doc.querySelector('#signInBtn')).toBeNull();
    expect(doc.querySelector('#cloudHistoryBtn')).toBeNull();
    expect(doc.querySelector('#userInput')?.hasAttribute('disabled')).toBe(false);
  });

  it('contains the chat input and send button', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    expect(doc.querySelector('#userInput')).not.toBeNull();
    expect(doc.querySelector('#sendBtn')).not.toBeNull();
    expect(doc.querySelector('#sendBtn')?.getAttribute('title')).toBe('Send (Enter)');
  });

  it('keeps runtime and routing identity visible in narrow layouts', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const styles = Array.from(doc.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .join('\n');

    expect(doc.querySelector('#sessionIdentity')?.getAttribute('role')).toBe('status');
    expect(doc.querySelector('#sessionIdentity')?.getAttribute('aria-live')).toBe('polite');
    expect(doc.querySelector('.provider-badge')).toBeNull();
    expect(doc.querySelector('#newChatBtn')).not.toBeNull();
    expect(doc.querySelector('#actionsBtn')?.getAttribute('aria-label')).toBe('More actions');
    expect(doc.querySelector('#accountBtn')).toBeNull();
    expect(doc.querySelector('#historyBtn')).toBeNull();
    expect(styles).toContain(
      '.header-left { gap: 4px; max-width: calc(100% - 92px); overflow: hidden; }',
    );
    expect(styles).toContain('.session-identity { max-width: calc(100vw - 136px); }');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');
    expect(scriptBody).toContain('function renderSessionIdentity()');
    expect(scriptBody).toContain(
      "sessionProviderLabel.textContent = showProviderIdentity ? activeProviderIdentity : ''",
    );
    expect(scriptBody).toContain(
      'function applyAuthoritativeSessionBoundary(trustMode, provider, keyStatus)',
    );
    expect(scriptBody).toContain("updateRuntimePill(trustMode === 'local'");
  });

  it('labels model, mode, effort, and the actual Enter shortcut without ambiguity', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');

    expect(doc.querySelector('#modelPill')?.textContent).toBe('Auto');
    expect(doc.querySelector('#controlsSummary')).not.toBeNull();
    expect(doc.querySelector('#controlsSummary')?.getAttribute('title')).toBe('Mode');
    expect(doc.querySelector('#modeChip')).toBeNull();
    expect(doc.querySelector('#effortChip')).toBeNull();
    expect(scriptBody).toContain('function renderModelPill()');
    expect(scriptBody).toContain('function renderControlsSummary()');
    expect(scriptBody).toContain("currentModelLabel + ', ' + effortShort");
    expect(scriptBody).toContain("'Mode: ' + mode");
    expect(scriptBody).toContain("'Model: ' + modelPill.title");
  });

  it('colours code from the shared host/fallback aliases and exposes Copy to keyboard focus', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const styles = Array.from(doc.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .join('\n');

    expect(styles).toContain('pre code { color: var(--text-primary)');
    expect(styles).toContain('pre { background: var(--bg-elevated)');
    expect(styles).not.toContain('var(--vscode-textPreformat-foreground');
    // Code actions live in an always-visible header row (F42), so Copy is never
    // hidden behind hover and keyboard users reach it like any other button.
    expect(styles).toContain('.code-block-header {');
    const copyRule = /\n\s*\.copy-btn, \.apply-btn \{([^}]*)\}/.exec(styles)?.[1] ?? '';
    expect(copyRule).not.toContain('opacity: 0');
    expect(styles).not.toMatch(/\.code-block-wrapper:hover \.copy-btn/);
  });

  it('keeps account identity available while moving account and history behind More', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');

    expect(doc.querySelector('#accountBtn')).toBeNull();
    expect(doc.querySelector('#accountStatusDot')).toBeNull();
    expect(doc.querySelector('#historyBtn')).toBeNull();
    expect(doc.querySelector('#actionsBtn')?.getAttribute('title')).toBe('More');
    expect(doc.querySelector('#actionsMenu')?.getAttribute('role')).toBe('menu');
    expect(
      Array.from(doc.querySelectorAll('#actionsMenu [data-surface]')).map(
        (item) => (item as HTMLElement).dataset.surface,
      ),
    ).toEqual([
      // Sessions has its own header button, so More does not list it again.
      'projects',
      'artifacts',
      'work',
      'connectors',
      'memory',
      'personalization',
      'skills',
      'plugins',
      'mcp',
      'agents',
      'hooks',
      'instructions',
      'settings',
      'help',
      'account',
    ]);
    expect(scriptBody).toContain("msg.type === 'accountStatus'");
    expect(scriptBody).toContain('activeAccountIdentity.displayName');
    expect(scriptBody).toContain('activeAccountIdentity.email');
    expect(scriptBody).toContain('activeAccountIdentity.planName');
    expect(scriptBody).toContain("', Account: ' + activeAccountIdentity.displayName");
    expect(scriptBody).toContain("' (not used for provider billing)'");
  });

  it('provides an inline first-run recovery path for an unavailable developer runtime', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');

    expect(doc.querySelector('#runtimeStatus')?.getAttribute('role')).toBe('status');
    expect(doc.querySelector('#runtimeSettingsBtn')?.textContent).toContain('Open setup');
    expect(scriptBody).toContain("msg.type === 'runtimeStatus'");
    expect(scriptBody).toContain(
      'AGI starts the AGI CLI in this folder to read files and run commands. Chat is ready once it connects.',
    );
    expect(scriptBody).toContain("runtimeSettingsBtn.addEventListener('click'");
    expect(scriptBody).toContain("runtimeBlock === 'workspace-required'");
    expect(scriptBody).toContain(": 'openSettings'");
  });

  it('keeps async chat updates announced and exposes keyboard-native popup controls', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');

    expect(doc.querySelector('#messages')?.getAttribute('role')).toBe('log');
    expect(doc.querySelector('#messages')?.getAttribute('aria-live')).toBe('polite');
    expect(doc.querySelector('#plusMenuUpload')?.tagName).toBe('BUTTON');
    expect(doc.querySelector('#plusMenuBrowse')?.tagName).toBe('BUTTON');
    expect(doc.querySelector('#plusMenuPicture')?.tagName).toBe('BUTTON');
    expect(doc.querySelector('#plusBtn')?.getAttribute('aria-label')).toBe('Attach or use tools');
    expect(doc.querySelector('#meterDismissBtn')?.getAttribute('aria-label')).toBe(
      'Collapse usage meter',
    );
  });

  it('presents a polished workspace-first empty state and capability-aware add menu', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');

    expect(doc.querySelector('#emptyState .empty-state-headline')?.textContent).toContain(
      'Start a conversation',
    );
    expect(doc.querySelector('#emptyState .empty-state-copy')?.textContent).toContain(
      'Ask about your code or describe a change.',
    );
    expect(doc.querySelector('#plusMenuLabel')?.textContent).toBe('Add context');
    expect(doc.querySelector('#plusMenuUpload')?.textContent).toContain('Attach workspace files');
    expect(doc.querySelector('#plusMenuBrowse')?.textContent).toContain('Browse the web');
    expect(doc.querySelector('#plusMenuBrowse')?.textContent).toContain('off in Local mode');
    // Plan is one of the modes, and the mode button beside this menu holds them all.
    expect(doc.querySelector('#plusMenu')?.textContent).not.toContain('Plan mode');
    expect(doc.querySelector('#controlsSummary')).not.toBeNull();
    expect(doc.querySelector('#plusMenuActions')).toBeNull();
  });

  it('keeps cards that clip their content at full height in a long chat', () => {
    const doc = new DOMParser().parseFromString(render(), 'text/html');
    const styles = Array.from(doc.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .join('\n');

    for (const card of ['plan-card', 'activity-group']) {
      const block = new RegExp(`\\n\\s*\\.${card} \\{([^}]*)\\}`).exec(styles)?.[1] ?? '';
      expect(block, card).toContain('flex-shrink: 0;');
    }
  });

  it('lets a waiting question give way in a low panel, so the message box and Stop stay on screen', () => {
    const doc = new DOMParser().parseFromString(render(), 'text/html');
    const styles = Array.from(doc.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .join('\n');
    const block = (selector: string): string =>
      new RegExp(`\\n\\s*\\.${selector} \\{([^}]*)\\}`).exec(styles)?.[1] ?? '';

    expect(block('approval-card')).toContain('flex-shrink: 1;');
    expect(block('approval-dock')).toContain('min-height: 0;');
    expect(block('approval-card__body')).toMatch(/overflow(-y)?: auto;/);
    expect(styles).toMatch(/\.input-area > :not\(\.approval-dock\) \{ flex-shrink: 0; \}/);
    expect(styles).toMatch(
      /\.approval-card__head, \.approval-card__file, \.approval-card__notes, \.approval-card__actions \{ flex-shrink: 0; \}/,
    );
  });

  it('keeps the primary composer controls on-screen in a narrow VS Code sidebar', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const styles = Array.from(doc.querySelectorAll('style'))
      .map((style) => style.textContent ?? '')
      .join('\n');

    // The mode decides whether AGI asks first, so its name is readable at VS Code's own
    // default width and gives way only below it.
    expect(styles).toMatch(
      /@media \(max-width: 290px\) \{\s*\.controls-summary__label \{ display: none; \}/,
    );
    // The arrows give way before the name of the model does.
    expect(styles).toMatch(
      /@media \(max-width: 340px\) \{[^@]*\.model-pill::after, \.controls-summary::after \{ display: none; \}/,
    );
    // The words on the buttons of a changed-files list never break.
    expect(styles).toMatch(/\.turn-changes__head \{\s*display: flex;\s*flex-wrap: wrap;/);
    expect(styles).toMatch(
      /\.turn-changes__head > :is\(\.turn-changes__undo, \.turn-changes__undone, \.turn-changes__review\) \{ flex-shrink: 0; white-space: nowrap; \}/,
    );
    expect(styles).toMatch(
      /\.error-retry \{\s*min-height: var\(--control-md\);\s*padding: 4px 12px;/,
    );
    // The mode chip stays while a turn runs: Stop is one icon in the send slot.
    expect(styles).not.toContain(
      '.composer-card.is-streaming .controls-summary { display: none; }',
    );
    // Tab order is visual order: Send comes first in the markup and Stop follows it,
    // with no CSS reordering between the two.
    expect(styles).toContain('.composer-card.is-streaming #sendBtn.follow-up { width:');
    expect(styles).toContain('#stopBtn { display: none; background: var(--text-primary)');
    expect(styles).toContain('#stopBtn.visible { display: inline-flex; }');
    expect(styles).not.toMatch(
      /\n\s*(?:\.composer-card[^{]*)?#(?:stop|send)Btn[^{]*\{[^}]*[;{ ]order:/,
    );
    const send = doc.querySelector('#sendBtn');
    const stop = doc.querySelector('#stopBtn');
    expect(
      send !== null &&
        stop !== null &&
        Boolean(send.compareDocumentPosition(stop) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    // Narrow widths shrink the chips; they never remove one of the controls.
    expect(styles).not.toMatch(/(?:^|\n)\s*\.controls-summary \{ display: none; \}/);
    expect(styles).toMatch(
      /@media \(max-width: 280px\) \{\s*\.composer-bottom \{ flex-wrap: wrap; \}/,
    );
    expect(styles).toContain('.model-pill-effort { display: none; }');
    expect(doc.querySelector('#modelPill')?.tagName).toBe('BUTTON');
    expect(doc.querySelector('#sendBtn')?.tagName).toBe('BUTTON');
    expect(doc.querySelector('#controlsSummary')).not.toBeNull();
    expect(doc.querySelector('#plusMenuActions')).toBeNull();
  });

  it('submits an attachment-only turn with a visible trusted prompt', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');

    expect(scriptBody).toContain("'Please analyze the attached file.'");
    expect(scriptBody).toContain("'Please analyze the attached files.'");
    expect(scriptBody).toContain("msg.type === 'attachmentsConsumed'");
  });

  it('renders tool-call disclosure bars as native buttons', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');

    expect(scriptBody).toContain("var bar = document.createElement('button')");
    expect(scriptBody).not.toContain("bar.setAttribute('role', 'button')");
  });

  it('renders structured tool requests and responses in an inline collapsed disclosure', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');

    expect(scriptBody).toContain('requestLabel.textContent = L10N.toolRequest');
    expect(scriptBody).toContain('requestEl.textContent = formatToolPayload(input)');
    expect(scriptBody).toContain('renderToolResponse(tcEnd, msg.payload.output, tcFailed)');
    expect(scriptBody).toContain(
      "tcDenied ? 'tool-call--denied' : tcFailed ? 'tool-call--error' : 'tool-call--done')",
    );
    expect(scriptBody).not.toContain('requestEl.innerHTML');
    expect(scriptBody).not.toContain('responseEl.innerHTML');
  });

  it('renders engine progress inline with collapsed, text-only detail', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');

    expect(scriptBody).toContain("msg.type === 'progressUpdate'");
    expect(scriptBody).toContain('function upsertProgressEl(progressId, summary, detail, status)');
    expect(scriptBody).toContain("bar.setAttribute('aria-expanded', 'false')");
    expect(scriptBody).toContain("existing.bodyEl.textContent = detail || ''");
    expect(scriptBody).not.toContain('existing.bodyEl.innerHTML = detail');
  });

  it('contains a working inline model picker popover contract', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');

    expect(doc.querySelector('#modelPill')).not.toBeNull();
    expect(doc.querySelector('#modelPopover')).not.toBeNull();
    expect(scriptBody).toContain("const modelPopoverEl = document.getElementById('modelPopover')");
    expect(scriptBody).toContain('function closeModelPopover()');
    expect(scriptBody).toContain("msg.type === 'modelPickerData'");
    expect(scriptBody).toContain("vscode.postMessage({ type: 'selectModel'");
    expect(scriptBody).toContain('if (options[i].disabled) continue;');
    expect(scriptBody).toContain('currentModelLabel = msg.payload.model; renderModelPill();');
  });

  it('keeps locked model guidance out of the compact composer label', () => {
    const html = render('local');
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const autoOption = doc.querySelector<HTMLOptionElement>('option[value="auto"]');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');

    expect(autoOption?.disabled).toBe(true);
    expect(autoOption?.dataset.displayLabel).toBe('Auto');
    expect(autoOption?.textContent).toContain('Sign in or add a provider key');
    expect(scriptBody).toContain('opt.dataset.displayLabel || opt.text');
  });

  it('renders host-provided provider routing inside the stable session identity', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const scriptBody = Array.from(doc.querySelectorAll('script'))
      .map((script) => script.textContent ?? '')
      .join('\n');

    expect(doc.querySelector('#sessionBoundaryLabel')).not.toBeNull();
    expect(doc.querySelector('#sessionProviderLabel')).not.toBeNull();
    expect(scriptBody).toContain("activeProviderIdentity = providerLabel || ''");
    expect(scriptBody).toContain(
      "sessionProviderLabel.textContent = showProviderIdentity ? activeProviderIdentity : ''",
    );
    expect(scriptBody).toContain("sessionIdentity.setAttribute('data-boundary', spec.boundary)");
    expect(scriptBody).not.toContain('providerBadgeDotEl');
    expect(scriptBody).not.toContain('providerBadgeEl.style');
  });

  it('nonce is present on style and script tags', () => {
    const html = render();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const styles = Array.from(doc.querySelectorAll('style'));
    const scripts = Array.from(doc.querySelectorAll('script'));
    for (const el of [...styles, ...scripts]) {
      expect(el.getAttribute('nonce')).toBe('test-nonce-base64url-32-chars-abcdef');
    }
  });
});
