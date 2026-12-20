/**
 * Loaded as a classic script ahead of the panel's and settings' own module. When that module, or
 * any file it imports, fails to load or throws before the page installs its own error handling
 * (`guardStartup` in features/surface/errorScreen.ts), nothing of the page runs, so this file must
 * not import anything: it draws a plain fallback with system colours and the extension's own
 * strings. The page marks the hand-over with `data-agi-startup-guarded` on the root element.
 */
// A classic script shares the window's global scope, so everything stays inside this function.
(() => {
  const HANDED_OVER_ATTRIBUTE = 'data-agi-startup-guarded';
  const ERROR_SCREEN_ATTRIBUTE = 'data-agi-error-screen';

  function localized(key: string, fallback: string): string {
    try {
      return chrome.i18n.getMessage(key) || fallback;
    } catch {
      return fallback;
    }
  }

  const FALLBACK_STYLES = `
    :host { all: initial; position: fixed; inset: 0; z-index: 2147483647; display: block; color-scheme: light dark; }
    main {
      box-sizing: border-box; height: 100%; display: flex; flex-direction: column; align-items: center;
      justify-content: center; gap: 12px; padding: 24px; background: Canvas; color: CanvasText;
      font: 400 15px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif; text-align: center;
    }
    h1 { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.4; }
    p { margin: 0; max-width: 32ch; opacity: 0.8; }
    button {
      margin-top: 8px; min-height: 40px; padding: 0 18px; border: 1px solid CanvasText; border-radius: 999px;
      background: CanvasText; color: Canvas; font: 600 14px/1 system-ui, -apple-system, 'Segoe UI', sans-serif;
      cursor: pointer;
    }
    button:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
  `;

  function showStartupFallback(): void {
    if (document.querySelector(`[${ERROR_SCREEN_ATTRIBUTE}]`)) return;
    const host = document.createElement('div');
    host.setAttribute(ERROR_SCREEN_ATTRIBUTE, '');
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(FALLBACK_STYLES);
    root.adoptedStyleSheets = [sheet];
    const screen = document.createElement('main');
    screen.setAttribute('role', 'alert');
    const title = document.createElement('h1');
    title.textContent = localized('errorScreenTitle', 'AGI hit a problem');
    const body = document.createElement('p');
    body.textContent = localized(
      'errorScreenBody',
      'Something stopped this page from loading. Try again to continue.',
    );
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = localized('errorScreenRetry', 'Try again');
    retry.addEventListener('click', () => location.reload());
    screen.append(title, body, retry);
    root.appendChild(screen);
    (document.body ?? document.documentElement).appendChild(host);
    retry.focus();
  }

  window.addEventListener(
    'error',
    (event) => {
      if (document.documentElement.hasAttribute(HANDED_OVER_ATTRIBUTE)) return;
      const failedScript = event.target instanceof HTMLScriptElement;
      if (!failedScript && !(event instanceof ErrorEvent)) return;
      if (document.body) showStartupFallback();
      else document.addEventListener('DOMContentLoaded', showStartupFallback, { once: true });
    },
    true,
  );
})();

export {};
