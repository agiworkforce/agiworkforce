import previewUrl from '@agiworkforce/design-tokens/chrome-side-panel.webp';
import { Check, ChevronDown, Copy, renderIcon, Settings } from '../../assets/icons';
import { t } from '../../i18n';
import { agiWebUrl } from '../../lib/webOrigin';
import { DATA_HANDLING_DISCLOSURES } from '../privacy/dataHandling';
import { el } from '../side-panel/dom';

export interface WelcomeDependencies {
  isSignedIn(): Promise<boolean>;
  signIn(): Promise<void>;
  isPinned(): Promise<boolean | null>;
  openSidePanel(): Promise<void>;
  openSettings(): Promise<void>;
  copyText(text: string): Promise<void>;
  acknowledge(): void;
}

export interface WelcomePage {
  element: HTMLElement;
  loaded: Promise<void>;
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
): void {
  button.addEventListener('click', () => {
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = '';
    void (async () => {
      try {
        await action();
        status.textContent = successMessage;
      } catch {
        status.textContent = failureMessage;
      } finally {
        button.disabled = false;
      }
    })();
  });
}

export function buildWelcomePage(dependencies: WelcomeDependencies): WelcomePage {
  const settingsStatus = el('p', { class: 'wl-status wl-settings-status', role: 'status' });
  const settingsButton = el(
    'button',
    { class: 'wl-settings', type: 'button' },
    renderIcon(Settings, 16),
    t('welcomeSettings'),
  );
  bindAction(settingsButton, settingsStatus, dependencies.openSettings, t('welcomeSettingsFailed'));
  const bar = el(
    'div',
    { class: 'wl-bar' },
    el('img', { src: '../icons/agi-symbol.png', width: '32', height: '32', alt: '' }),
    settingsButton,
  );

  const signInStatus = el('p', { class: 'wl-status', role: 'status' });
  const signInButton = el(
    'button',
    { class: 'wl-action wl-action-secondary', type: 'button', id: 'wl-login' },
    t('welcomeSignInAction'),
  );
  signInButton.hidden = true;
  bindAction(
    signInButton,
    signInStatus,
    dependencies.signIn,
    t('welcomeSignInFailed'),
    t('welcomeSignInOpened'),
  );
  const startStatus = el('p', { class: 'wl-status', role: 'status' });
  const startButton = el(
    'button',
    { class: 'wl-action wl-action-primary', type: 'button', id: 'wl-open' },
    t('welcomeTryAction'),
  );
  bindAction(
    startButton,
    startStatus,
    () => {
      dependencies.acknowledge();
      return dependencies.openSidePanel();
    },
    t('welcomeTryFailed'),
    t('welcomeReady'),
  );
  const examplePrompt = t('welcomeExamplePrompt');
  const exampleStatus = el('p', { class: 'wl-status', role: 'status' });
  const copyButton = el(
    'button',
    { class: 'wl-copy', type: 'button' },
    renderIcon(Copy, 16),
    t('welcomeCopyPrompt'),
  );
  bindAction(
    copyButton,
    exampleStatus,
    () => dependencies.copyText(examplePrompt),
    t('welcomeCopyFailed'),
    t('welcomeCopied'),
  );
  const example = el(
    'section',
    { class: 'wl-example', 'aria-labelledby': 'wl-example-title' },
    el('h2', { id: 'wl-example-title' }, t('welcomeExampleTitle')),
    el('p', { class: 'wl-guide-copy' }, t('welcomeExampleInstruction')),
    el('div', { class: 'wl-example-prompt' }, el('p', {}, examplePrompt), copyButton),
    exampleStatus,
  );
  const header = el(
    'header',
    { class: 'wl-header' },
    el('h1', { class: 'wl-title' }, t('welcomeTitle')),
    el('p', { class: 'wl-lead' }, t('welcomeLead')),
    el('div', { class: 'wl-actions' }, startButton, signInButton),
    startStatus,
    signInStatus,
  );
  const preview = el(
    'figure',
    { class: 'wl-preview' },
    el('img', { src: previewUrl, width: '2560', height: '1600', alt: t('welcomePreviewAlt') }),
    el('figcaption', {}, t('welcomePreviewCaption')),
  );

  const pinInstructions = list('ol', [t('welcomePinStepExtensions'), t('welcomePinStepSelect')]);
  const pinStatus = el(
    'p',
    { class: 'wl-pin-status', role: 'status' },
    renderIcon(Check, 16),
    t('welcomePinned'),
  );
  pinStatus.hidden = true;
  const pin = el(
    'section',
    { class: 'wl-pin', 'aria-labelledby': 'wl-pin-title' },
    el('h2', { id: 'wl-pin-title' }, t('welcomePinTitle')),
    pinInstructions,
    pinStatus,
  );

  const scope = disclosure(
    t('welcomeScope'),
    'wl-section',
    el('h2', {}, t('welcomeCanTitle')),
    list('ul', [t('welcomeCan1'), t('welcomeCan2'), t('welcomeCan3')]),
    el('h2', {}, t('welcomeCannotTitle')),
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
    bar,
    settingsStatus,
    el('div', { class: 'wl-setup' }, header, preview),
    el(
      'div',
      { class: 'wl-guide' },
      el('div', { class: 'wl-first-steps' }, example, pin),
      el('div', { class: 'wl-disclosures' }, scope, data),
    ),
  );

  let refreshGeneration = 0;
  let wasSignedIn = false;
  const refresh = async (): Promise<void> => {
    const generation = ++refreshGeneration;
    await Promise.all([
      dependencies
        .isSignedIn()
        .catch(() => false)
        .then((signedIn) => {
          if (generation !== refreshGeneration) return;
          signInButton.hidden = signedIn;
          if (signedIn) signInStatus.textContent = t('welcomeSignedIn');
          else if (wasSignedIn) signInStatus.textContent = '';
          wasSignedIn = signedIn;
        }),
      dependencies
        .isPinned()
        .catch(() => null)
        .then((pinned) => {
          if (generation !== refreshGeneration) return;
          pinInstructions.hidden = pinned === true;
          pinStatus.hidden = pinned !== true;
        }),
    ]);
  };
  window.addEventListener('focus', () => {
    void refresh();
  });

  return { element, loaded: refresh() };
}
