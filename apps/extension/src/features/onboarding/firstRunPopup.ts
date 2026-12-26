import { agiCornerCssVars, cssVarsToString } from '@agiworkforce/design-tokens';
import { t } from '../../i18n';
import { getExtensionTokensCssAuto } from '../../tokens';
import { el } from '../side-panel/dom';

export interface FirstRunPopupDependencies {
  /** Opens the docked side panel. Called straight from the click, inside its user gesture. */
  openSidePanel(): Promise<void>;
  /** The shortcut bound to opening AGI, or '' when the person has none. */
  openShortcut(): Promise<string>;
  close(): void;
}

export interface FirstRunPopup {
  element: HTMLElement;
  ready: Promise<void>;
}

export function firstRunPopupStyles(): string {
  return `
    ${getExtensionTokensCssAuto()}
    :root { ${cssVarsToString(agiCornerCssVars)} }
    body {
      margin: 0;
      width: 320px;
      font: 0.9375rem/1.5 'Mona Sans', system-ui, -apple-system, 'Segoe UI', sans-serif;
      color: var(--agi-ext-text);
      background: var(--agi-ext-bg);
    }
    .fr-page { display: grid; gap: 0.75rem; padding: 1.25rem; }
    .fr-head { display: flex; align-items: center; gap: 0.5rem; }
    .fr-head h1 { margin: 0; font-size: 1.25rem; font-weight: 600; letter-spacing: -0.025em; line-height: 1.3; }
    .fr-open {
      min-height: 2.5rem;
      padding: 0.5rem 0.875rem;
      border: 1px solid transparent;
      border-radius: var(--corner-menu);
      font: inherit;
      font-weight: 600;
      color: var(--agi-ext-on-primary);
      background: var(--agi-ext-primary);
      cursor: pointer;
    }
    .fr-open:hover { background: var(--agi-ext-primary-hover); }
    .fr-open:focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }
    .fr-open:disabled { cursor: wait; opacity: 0.7; }
    .fr-note { margin: 0; color: var(--agi-ext-text-muted); text-wrap: pretty; }
    .fr-status { margin: 0; color: var(--agi-ext-danger-text); }
    .fr-status:empty { display: none; }
    @media (forced-colors: active) { .fr-open { border-color: ButtonText; } }
  `;
}

export function buildFirstRunPopup(dependencies: FirstRunPopupDependencies): FirstRunPopup {
  const status = el('p', { class: 'fr-status', role: 'status' });
  const open = el(
    'button',
    { class: 'fr-open', type: 'button', id: 'fr-open' },
    t('firstRunOpenPanel'),
  );
  open.addEventListener('click', () => {
    if (open.disabled) return;
    open.disabled = true;
    status.textContent = '';
    dependencies.openSidePanel().then(
      () => dependencies.close(),
      () => {
        open.disabled = false;
        status.textContent = t('firstRunOpenFailed');
      },
    );
  });
  const shortcut = el('p', { class: 'fr-note' });
  const element = el(
    'main',
    { class: 'fr-page', 'aria-labelledby': 'fr-title' },
    el(
      'div',
      { class: 'fr-head' },
      el('img', { src: '../icons/icon32.png', width: '24', height: '24', alt: '' }),
      el('h1', { id: 'fr-title' }, t('firstRunTitle')),
    ),
    open,
    status,
    shortcut,
    el('p', { class: 'fr-note' }, t('obPinHint')),
  );
  const ready = dependencies
    .openShortcut()
    .catch(() => '')
    .then((bound) => {
      shortcut.textContent = bound ? t('obTourOpenShortcut', [bound]) : t('obTourShortcutsUnset');
    });
  return { element, ready };
}
