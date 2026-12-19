import { t } from '../../i18n';
import { getExtensionTokensCssAuto } from '../../tokens';

/**
 * A panel or page that cannot start draws a lone, uncontrolled screen; this replaces it with one
 * branded screen and a way out. It renders in its own shadow root with its own token sheet, so it
 * still shows when the page's own styles never loaded.
 */
export interface ErrorScreenOptions {
  title?: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}

const ILLUSTRATION = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" width="160" height="120" aria-hidden="true" focusable="false">
  <rect x="34" y="18" width="92" height="76" rx="12" fill="var(--agi-ext-surface)" stroke="var(--agi-ext-border-strong)" stroke-width="2"/>
  <path d="M34 38h92" stroke="var(--agi-ext-border-strong)" stroke-width="2"/>
  <circle cx="46" cy="28" r="3" fill="var(--agi-ext-border-strong)"/>
  <circle cx="56" cy="28" r="3" fill="var(--agi-ext-border-strong)"/>
  <path d="M52 58h40M52 70h28" stroke="var(--agi-ext-text-muted)" stroke-width="3" stroke-linecap="round" opacity=".5"/>
  <path d="M8 102c18 0 24-14 40-14h14" fill="none" stroke="var(--agi-ext-text-muted)" stroke-width="2.5" stroke-linecap="round"/>
  <rect x="62" y="82" width="14" height="12" rx="3" fill="var(--agi-ext-surface)" stroke="var(--agi-ext-text-muted)" stroke-width="2.5"/>
  <path d="M152 102c-18 0-24-14-40-14h-10" fill="none" stroke="var(--agi-ext-accent)" stroke-width="2.5" stroke-linecap="round"/>
  <rect x="88" y="82" width="14" height="12" rx="3" fill="var(--agi-ext-surface)" stroke="var(--agi-ext-accent)" stroke-width="2.5"/>
  <path d="M80 80l-2-6M84 80l2-6M82 82v-7" stroke="var(--agi-ext-accent)" stroke-width="2" stroke-linecap="round"/>
</svg>`;

const STYLES = `
  ${getExtensionTokensCssAuto(':host')}
  :host { all: initial; position: fixed; inset: 0; z-index: 2147483647; display: block; }
  .screen {
    box-sizing: border-box;
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 24px;
    background: var(--agi-ext-bg);
    color: var(--agi-ext-text);
    font: 400 15px/1.5 system-ui, -apple-system, 'Segoe UI', sans-serif;
    text-align: center;
  }
  h1 { margin: 8px 0 0; font-size: 18px; font-weight: 600; line-height: 1.4; }
  p { margin: 0; max-width: 32ch; color: var(--agi-ext-text-muted); text-wrap: pretty; }
  button {
    margin-top: 8px;
    min-height: 40px;
    padding: 0 18px;
    border: 1px solid transparent;
    border-radius: 999px;
    background: var(--agi-ext-primary);
    color: var(--agi-ext-on-primary);
    font: 600 14px/1 system-ui, -apple-system, 'Segoe UI', sans-serif;
    cursor: pointer;
  }
  button:focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }
  @media (forced-colors: active) { button { border-color: ButtonText; } }
`;

let shown: HTMLElement | null = null;

export function showErrorScreen(options: ErrorScreenOptions = {}): HTMLElement {
  if (shown?.isConnected) return shown;
  const host = document.createElement('div');
  host.dataset['agiErrorScreen'] = '';
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(STYLES);
  root.adoptedStyleSheets = [sheet];
  const screen = document.createElement('main');
  screen.className = 'screen';
  screen.setAttribute('role', 'alert');
  const art = document.createElement('div');
  const parsed = new DOMParser().parseFromString(
    ILLUSTRATION.trim(),
    'image/svg+xml',
  ).documentElement;
  if (parsed.nodeName.toLowerCase() === 'svg') art.appendChild(document.importNode(parsed, true));
  const title = document.createElement('h1');
  title.textContent = options.title ?? t('errorScreenTitle');
  const body = document.createElement('p');
  body.textContent = options.body ?? t('errorScreenBody');
  const action = document.createElement('button');
  action.type = 'button';
  action.textContent = options.actionLabel ?? t('errorScreenRetry');
  action.addEventListener('click', options.onAction ?? (() => location.reload()));
  screen.append(art, title, body, action);
  root.appendChild(screen);
  (document.body ?? document.documentElement).appendChild(host);
  action.focus();
  shown = host;
  return host;
}

/**
 * Shows the error screen for an error thrown while the page's script is still being evaluated, the
 * case no handler of the page's own can catch. `loaded()` turns true on the script's last line;
 * errors after that belong to the page's own handling and are left alone.
 */
export function guardStartup(loaded: () => boolean): void {
  window.addEventListener('error', () => {
    if (!loaded()) showErrorScreen();
  });
}
