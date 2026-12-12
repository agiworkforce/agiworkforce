import { PRODUCT_NAMES } from '@agiworkforce/types';
import { Check, ChevronDown, Copy, renderIcon } from '../../assets/icons';
import { t } from '../../i18n';
import { agiWebUrl } from '../../lib/webOrigin';
import { DATA_HANDLING_DISCLOSURES } from '../privacy/dataHandling';
import { el } from '../side-panel/dom';
import { buildSidePanelPreview } from './side-panel-preview';
import { ExtensionsGlyph, PinGlyph } from './toolbar-glyphs';

export interface WelcomeDependencies {
  isSignedIn(): Promise<boolean>;
  accountEmail(): Promise<string | null>;
  signIn(): Promise<void>;
  isPinned(): Promise<boolean | null>;
  isAcknowledged(): Promise<boolean>;
  openSidePanel(): Promise<void>;
  openShortcut(): Promise<string>;
  copyText(text: string): Promise<void>;
  acknowledge(): void;
}

export interface WelcomePage {
  element: HTMLElement;
  loaded: Promise<void>;
}

type StepState = 'done' | 'current' | 'todo';

interface Step {
  item: HTMLLIElement;
  doneLabel: HTMLElement;
  setState(state: StepState): void;
}

function disclosure(label: string, className: string, ...content: HTMLElement[]): HTMLElement {
  return el(
    'details',
    { class: className },
    el('summary', {}, el('span', {}, label), renderIcon(ChevronDown, 16)),
    el('div', { class: 'wl-disclosure-body' }, ...content),
  );
}

function list(tag: 'ol' | 'ul', items: readonly string[]): HTMLElement {
  return el(tag, { class: 'wl-list' }, ...items.map((item) => el('li', {}, item)));
}

function bindAction(
  button: HTMLButtonElement,
  status: HTMLElement,
  action: () => Promise<void>,
  failureMessage: string,
  successMessage = '',
  onSuccess: () => void = () => {},
): void {
  button.addEventListener('click', () => {
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = '';
    void (async () => {
      try {
        await action();
        status.textContent = successMessage;
        onSuccess();
      } catch {
        status.textContent = failureMessage;
      } finally {
        button.disabled = false;
      }
    })();
  });
}

function step(
  id: string,
  index: number,
  title: string,
  doneText: string,
  ...body: HTMLElement[]
): Step {
  const marker = el(
    'span',
    { class: 'wl-step-marker', 'aria-hidden': 'true' },
    el('span', { class: 'wl-step-number' }, String(index)),
    el('span', { class: 'wl-step-check' }, renderIcon(Check, 16)),
  );
  const doneLabel = el('p', { class: 'wl-step-done' }, doneText);
  const item = el(
    'li',
    { class: 'wl-step', id: `wl-step-${id}`, 'data-state': 'todo' },
    marker,
    el(
      'div',
      { class: 'wl-step-body' },
      el('h3', { class: 'wl-step-title' }, title),
      doneLabel,
      ...body,
    ),
  );
  return {
    item,
    doneLabel,
    setState(state) {
      item.dataset['state'] = state;
      if (state === 'current') item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    },
  };
}

const MAC_MODIFIERS = new Set(['⌃', '⌥', '⇧', '⌘']);

export function shortcutKeys(shortcut: string): string[] {
  const trimmed = shortcut.trim();
  if (!trimmed) return [];
  if (trimmed.includes('+')) return trimmed.split('+').filter(Boolean);
  const keys = Array.from(trimmed);
  const firstKey = keys.findIndex((key) => !MAC_MODIFIERS.has(key));
  if (firstKey < 0) return keys;
  return [...keys.slice(0, firstKey), keys.slice(firstKey).join('')];
}

function setEmphasis(button: HTMLButtonElement, primary: boolean): void {
  button.classList.toggle('wl-action-primary', primary);
  button.classList.toggle('wl-action-secondary', !primary);
}

export function buildWelcomePage(dependencies: WelcomeDependencies): WelcomePage {
  const signInStatus = el('p', { class: 'wl-status', role: 'status' });
  const signInButton = el(
    'button',
    { class: 'wl-action wl-action-primary', type: 'button', id: 'wl-login' },
    t('welcomeSignInAction'),
  );
  const signInHint = el('p', { class: 'wl-step-hint' }, t('welcomeSignInHint'));
  const signInActions = el('div', { class: 'wl-step-actions' }, signInButton);
  const signInStep = step(
    'sign-in',
    1,
    t('welcomeSignInTitle'),
    t('welcomeSignedIn'),
    signInHint,
    signInActions,
    signInStatus,
  );

  const pinInstructions = el(
    'ol',
    { class: 'wl-pin-steps' },
    el(
      'li',
      {},
      el('span', { class: 'wl-glyph' }, renderIcon(ExtensionsGlyph, 16)),
      el('span', {}, t('welcomePinStepExtensions')),
    ),
    el(
      'li',
      {},
      el('span', { class: 'wl-glyph' }, renderIcon(PinGlyph, 16)),
      el('span', {}, t('welcomePinStepSelect')),
    ),
  );
  const pinStep = step('pin', 2, t('welcomePinTitle'), t('welcomePinned'), pinInstructions);

  const examplePrompt = t('welcomeExamplePrompt');
  const copyStatus = el('p', { class: 'wl-status wl-copy-status', role: 'status' });
  const copyButton = el(
    'button',
    { class: 'wl-copy', type: 'button' },
    renderIcon(Copy, 16),
    t('welcomeCopyPrompt'),
  );
  bindAction(
    copyButton,
    copyStatus,
    () => dependencies.copyText(examplePrompt),
    t('welcomeCopyFailed'),
    t('welcomeCopied'),
  );
  const openStatus = el('p', { class: 'wl-status', role: 'status' });
  const openButton = el(
    'button',
    { class: 'wl-action wl-action-secondary', type: 'button', id: 'wl-open' },
    t('welcomeTryAction'),
  );
  const shortcutKeysElement = el('span', { class: 'wl-keys' });
  const shortcut = el(
    'p',
    { class: 'wl-shortcut' },
    el('span', {}, t('welcomeShortcut')),
    shortcutKeysElement,
  );
  shortcut.hidden = true;
  const tryDetails = [
    el('p', { class: 'wl-step-hint' }, t('welcomeTryHint')),
    el(
      'div',
      { class: 'wl-prompt' },
      el('p', { class: 'wl-prompt-text' }, examplePrompt),
      copyButton,
    ),
    copyStatus,
    el('div', { class: 'wl-step-actions' }, openButton, shortcut),
    openStatus,
  ];
  const tryStep = step('try', 3, t('welcomeTryTitle'), t('welcomeTryOpened'), ...tryDetails);

  const progress = el('p', { class: 'wl-progress', role: 'status' });
  const brand = el(
    'div',
    { class: 'wl-brand' },
    el('img', { src: '../icons/agi-symbol.png', width: '28', height: '28', alt: '' }),
    el('span', { class: 'wl-wordmark' }, PRODUCT_NAMES.extension),
  );
  const header = el(
    'header',
    { class: 'wl-header' },
    el('h1', { class: 'wl-title' }, t('welcomeTitle')),
    el('p', { class: 'wl-lead' }, t('welcomeLead')),
  );

  const scope = disclosure(
    t('welcomeScope'),
    'wl-section',
    el('h3', {}, t('welcomeCanTitle')),
    list('ul', [t('welcomeCan1'), t('welcomeCan2'), t('welcomeCan3')]),
    el('h3', {}, t('welcomeCannotTitle')),
    list('ul', [t('welcomeCannot1'), t('welcomeCannot2'), t('welcomeCannot3')]),
  );
  const security = el(
    'p',
    { class: 'wl-warning' },
    `${t('welcomeInjection')} `,
    el(
      'a',
      {
        href: agiWebUrl('/security'),
        target: '_blank',
        rel: 'noreferrer noopener',
      },
      t('welcomeLearnMore'),
    ),
  );
  const data = disclosure(
    t('welcomeDataTitle'),
    'wl-section',
    security,
    ...DATA_HANDLING_DISCLOSURES.map(({ label, body }) =>
      disclosure(label, 'wl-details', el('p', {}, body)),
    ),
  );

  const element = el(
    'main',
    { class: 'wl-page' },
    brand,
    el(
      'div',
      { class: 'wl-guide' },
      header,
      el(
        'section',
        { class: 'wl-setup', 'aria-labelledby': 'wl-steps-title' },
        el('h2', { class: 'wl-sr-only', id: 'wl-steps-title' }, t('welcomeStepsTitle')),
        progress,
        el('ol', { class: 'wl-steps' }, signInStep.item, pinStep.item, tryStep.item),
      ),
      el('div', { class: 'wl-disclosures' }, scope, data),
    ),
    buildSidePanelPreview(examplePrompt),
  );

  let signedIn = false;
  let pinned: boolean | null = null;
  let panelOpened = false;
  let email: string | null = null;

  const render = (): void => {
    const done = [signedIn, pinned === true, panelOpened];
    const current = done.indexOf(false);
    [signInStep, pinStep, tryStep].forEach((entry, index) => {
      entry.setState(done[index] ? 'done' : index === current ? 'current' : 'todo');
    });
    signInActions.hidden = signedIn;
    signInButton.hidden = signedIn;
    signInHint.hidden = signedIn;
    pinInstructions.hidden = pinned === true;
    for (const detail of tryDetails) detail.hidden = panelOpened;
    signInStep.doneLabel.textContent = email
      ? t('welcomeSignedInAs', [email])
      : t('welcomeSignedIn');
    setEmphasis(openButton, signedIn);
    const count = done.filter(Boolean).length;
    const summary =
      count === done.length
        ? t('welcomeAllDone')
        : t('welcomeProgress', [String(count), String(done.length)]);
    if (progress.textContent !== summary) progress.textContent = summary;
  };

  bindAction(
    signInButton,
    signInStatus,
    dependencies.signIn,
    t('welcomeSignInFailed'),
    t('welcomeSignInOpened'),
  );
  bindAction(
    openButton,
    openStatus,
    () => {
      dependencies.acknowledge();
      return dependencies.openSidePanel();
    },
    t('welcomeTryFailed'),
    '',
    () => {
      panelOpened = true;
      render();
    },
  );

  render();

  let refreshGeneration = 0;
  const refresh = async (): Promise<void> => {
    const generation = ++refreshGeneration;
    await Promise.all([
      dependencies
        .isSignedIn()
        .catch(() => false)
        .then((value) => {
          if (generation !== refreshGeneration) return;
          if (value && !signedIn) signInStatus.textContent = '';
          signedIn = value;
          render();
          if (!value) {
            email = null;
            return;
          }
          return dependencies
            .accountEmail()
            .catch(() => null)
            .then((address) => {
              if (generation !== refreshGeneration) return;
              email = address;
              render();
            });
        }),
      dependencies
        .isPinned()
        .catch(() => null)
        .then((value) => {
          if (generation !== refreshGeneration) return;
          pinned = value;
          render();
        }),
      dependencies
        .isAcknowledged()
        .catch(() => false)
        .then((value) => {
          if (generation !== refreshGeneration) return;
          panelOpened = panelOpened || value;
          render();
        }),
    ]);
  };
  window.addEventListener('focus', () => {
    void refresh();
  });
  void dependencies
    .openShortcut()
    .catch(() => '')
    .then((value) => {
      const keys = shortcutKeys(value);
      shortcutKeysElement.replaceChildren(...keys.map((key) => el('kbd', {}, key)));
      shortcut.hidden = keys.length === 0;
    });

  return { element, loaded: refresh() };
}
