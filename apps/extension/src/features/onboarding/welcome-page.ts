import { PRODUCT_NAMES } from '@agiworkforce/types';
import { ArrowUp, Check, ChevronDown, Copy, Ellipsis, renderIcon } from '../../assets/icons';
import { t } from '../../i18n';
import { agiWebUrl } from '../../lib/webOrigin';
import { DATA_HANDLING_DISCLOSURES } from '../privacy/dataHandling';
import { el } from '../side-panel/dom';
import { ExtensionsGlyph, PinGlyph } from './toolbar-glyphs';

export interface WelcomeDependencies {
  isSignedIn(): Promise<boolean>;
  accountEmail(): Promise<string | null>;
  signIn(): Promise<void>;
  isPinned(): Promise<boolean | null>;
  isSidePanelOpen(): Promise<boolean>;
  isAcknowledged(): Promise<boolean>;
  hasTried(): Promise<boolean>;
  recentWebTab(): Promise<RecentWebTab | null>;
  summarizeTab(tab: RecentWebTab): Promise<void>;
  openSidePanel(): Promise<void>;
  openShortcut(): Promise<string>;
  copyText(text: string): Promise<void>;
  acknowledge(): void;
  markTried(): void;
  watch(onChange: () => void): void;
}

/** The ordinary web page a first prompt can run on: AGI cannot read its own extension pages. */
export interface RecentWebTab {
  id: number;
  windowId: number;
  title: string;
  host: string;
}

export interface WelcomePage {
  element: HTMLElement;
  loaded: Promise<void>;
}

type StepId = 'sign-in' | 'pin' | 'try';
type StepState = 'done' | 'current' | 'todo';

const STEP_IDS: readonly StepId[] = ['sign-in', 'pin', 'try'];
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
  successMessage: () => string = () => '',
  onSuccess: () => void = () => {},
): void {
  button.addEventListener('click', () => {
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = '';
    void (async () => {
      try {
        await action();
        status.textContent = successMessage();
        onSuccess();
      } catch {
        status.textContent = failureMessage;
      } finally {
        button.disabled = false;
      }
    })();
  });
}

function setEmphasis(button: HTMLButtonElement, primary: boolean): void {
  button.classList.toggle('wl-action-primary', primary);
  button.classList.toggle('wl-action-secondary', !primary);
}

function keycaps(keys: readonly string[]): HTMLElement[] {
  return keys.map((key) => el('kbd', {}, key));
}

/** A crop of Chrome's own toolbar and Extensions menu with the two targets marked. */
function toolbarCrop(): HTMLElement {
  return el(
    'div',
    { class: 'wl-toolbar', 'aria-hidden': 'true' },
    el(
      'div',
      { class: 'wl-tb-bar' },
      el('span', { class: 'wl-tb-button is-target' }, renderIcon(ExtensionsGlyph, 18)),
      el('span', { class: 'wl-tb-button' }, renderIcon(Ellipsis, 18)),
    ),
    el(
      'div',
      { class: 'wl-tb-menu' },
      el('p', { class: 'wl-tb-menu-title' }, t('welcomeToolbarExtensions')),
      el(
        'div',
        { class: 'wl-tb-row' },
        el('img', { src: '../icons/agi-symbol.png', width: '16', height: '16', alt: '' }),
        el('span', { class: 'wl-tb-name' }, PRODUCT_NAMES.extension),
        el('span', { class: 'wl-tb-pin is-target' }, renderIcon(PinGlyph, 16)),
      ),
    ),
  );
}

/**
 * The page's one rich moment: the person's own open tab, set as a page, with the AGI panel beside
 * it holding the request the next click sends. Nothing in it is invented: the title and site are
 * the real tab's, and the panel shows the composer before anything is asked.
 */
function buildMoment(): {
  element: HTMLElement;
  show(tab: RecentWebTab | null): void;
} {
  const host = el('p', { class: 'wl-page-host' });
  const title = el('p', { class: 'wl-page-title' });
  const chipTitle = el('span', { class: 'wl-chip-title' });
  const page = el(
    'div',
    { class: 'wl-page-sheet' },
    host,
    title,
    el('div', { class: 'wl-page-rule' }),
    el('p', { class: 'wl-page-caption' }, t('welcomeMomentPageCaption')),
  );
  const panel = el(
    'div',
    { class: 'wl-panel' },
    el(
      'div',
      { class: 'wl-panel-head' },
      el('img', { src: '../icons/agi-symbol.png', width: '16', height: '16', alt: '' }),
      el('span', { class: 'wl-panel-name' }, PRODUCT_NAMES.extension),
      el('span', { class: 'wl-panel-model' }, t('welcomeMomentModel')),
    ),
    el(
      'div',
      { class: 'wl-panel-body' },
      el('p', { class: 'wl-panel-hint' }, t('welcomeMomentPanelHint')),
    ),
    el(
      'div',
      { class: 'wl-composer' },
      el('span', { class: 'wl-chip' }, el('span', { class: 'wl-chip-dot' }), chipTitle),
      el(
        'div',
        { class: 'wl-composer-row' },
        el('span', { class: 'wl-composer-text' }, t('welcomeMomentRequest')),
        el('span', { class: 'wl-composer-send' }, renderIcon(ArrowUp, 14)),
      ),
    ),
  );
  const element = el(
    'figure',
    { class: 'wl-moment', 'aria-labelledby': 'wl-moment-caption' },
    el('div', { class: 'wl-moment-stage' }, page, panel),
    el('figcaption', { class: 'wl-moment-caption', id: 'wl-moment-caption' }),
  );
  const caption = element.querySelector<HTMLElement>('figcaption')!;
  const show = (tab: RecentWebTab | null): void => {
    host.textContent = tab ? tab.host : t('welcomeMomentAnyHost');
    title.textContent = tab ? tab.title || tab.host : t('welcomeMomentAnyTitle');
    chipTitle.textContent = tab ? tab.title || tab.host : t('welcomeMomentAnyTitle');
    caption.textContent = tab
      ? t('welcomeMomentCaption', [tab.host])
      : t('welcomeMomentCaptionAny');
  };
  show(null);
  return { element, show };
}

export function buildWelcomePage(dependencies: WelcomeDependencies): WelcomePage {
  const heads = new Map<StepId, HTMLButtonElement>();
  const bodies = new Map<StepId, HTMLElement>();
  const items = new Map<StepId, HTMLElement>();
  const doneLabels = new Map<StepId, HTMLElement>();
  const titles: Record<StepId, string> = {
    'sign-in': t('welcomeSignInTitle'),
    pin: t('welcomePinTitle'),
    try: t('welcomeTryTitle'),
  };

  const signInStatus = el('p', { class: 'wl-status', role: 'status' });
  const signInButton = el(
    'button',
    { class: 'wl-action wl-action-primary', type: 'button', id: 'wl-login' },
    t('welcomeSignInAction'),
  );
  const signInHint = el('p', { class: 'wl-step-copy' }, t('welcomeSignInHint'));
  const benefits = list('ul', [
    t('welcomeBenefitSync'),
    t('welcomeBenefitModels'),
    t('welcomeBenefitPages'),
  ]);
  benefits.classList.add('wl-benefits');
  benefits.setAttribute('aria-label', t('welcomeBenefitsLabel'));
  bodies.set(
    'sign-in',
    el(
      'div',
      { class: 'wl-step-body' },
      signInHint,
      benefits,
      el('div', { class: 'wl-step-actions' }, signInButton),
      signInStatus,
    ),
  );

  const openStatus = el('p', { class: 'wl-status', role: 'status' });
  const openButton = el(
    'button',
    { class: 'wl-action wl-action-secondary', type: 'button', id: 'wl-open' },
    t('welcomeTryAction'),
  );
  const pinKeys = el('span', { class: 'wl-keys' });
  const shortcut = el('p', { class: 'wl-shortcut' }, el('span', {}, t('welcomeShortcut')), pinKeys);
  shortcut.hidden = true;
  bodies.set(
    'pin',
    el(
      'div',
      { class: 'wl-step-body' },
      el('p', { class: 'wl-step-copy' }, t('welcomePinHint')),
      toolbarCrop(),
      el('div', { class: 'wl-step-actions' }, openButton, shortcut),
      openStatus,
    ),
  );

  const tryStatus = el('p', { class: 'wl-status', role: 'status' });
  const copyStatus = el('p', { class: 'wl-status', role: 'status' });
  let tried = false;
  let webTab: RecentWebTab | null = null;
  const summarizeButton = el(
    'button',
    { class: 'wl-action wl-action-primary', type: 'button', id: 'wl-summarize' },
    t('welcomeSummarizeTab'),
  );
  const noTab = el('p', { class: 'wl-step-copy wl-no-tab' }, t('welcomeNoWebTab'));
  const tryHint = el('p', { class: 'wl-step-copy' }, t('welcomeTryHint'));
  const morePrompts = [t('welcomeMore1'), t('welcomeMore2'), t('welcomeMore3'), t('welcomeMore4')];
  const moreList = el(
    'ul',
    { class: 'wl-more', 'aria-labelledby': 'wl-more-title' },
    ...morePrompts.map((prompt) => {
      const copy = el('button', {
        class: 'wl-copy',
        type: 'button',
        'aria-label': t('welcomeCopyPromptNamed', [prompt]),
        title: t('welcomeCopyPrompt'),
      });
      copy.appendChild(renderIcon(Copy, 16));
      copy.addEventListener('click', () => {
        copyStatus.textContent = '';
        void dependencies.copyText(prompt).then(
          () => {
            copyStatus.textContent = t('welcomePromptCopied');
          },
          () => {
            copyStatus.textContent = t('welcomeCopyFailed');
          },
        );
      });
      return el(
        'li',
        { class: 'wl-more-row' },
        el('span', { class: 'wl-more-text' }, prompt),
        copy,
      );
    }),
  );
  bodies.set(
    'try',
    el(
      'div',
      { class: 'wl-step-body' },
      tryHint,
      noTab,
      el('div', { class: 'wl-step-actions' }, summarizeButton),
      tryStatus,
      el('p', { class: 'wl-more-title', id: 'wl-more-title' }, t('welcomeMoreTitle')),
      moreList,
      copyStatus,
    ),
  );

  const steps = el('ol', { class: 'wl-steps', 'aria-labelledby': 'wl-setup-title' });
  STEP_IDS.forEach((id, index) => {
    const doneLabel = el('span', { class: 'wl-step-done' });
    doneLabels.set(id, doneLabel);
    const body = bodies.get(id)!;
    body.id = `wl-step-${id}-body`;
    body.setAttribute('role', 'region');
    body.setAttribute('aria-labelledby', `wl-step-${id}-head`);
    const head = el(
      'button',
      {
        class: 'wl-step-head',
        type: 'button',
        id: `wl-step-${id}-head`,
        'aria-expanded': 'false',
        'aria-controls': body.id,
      },
      el(
        'span',
        { class: 'wl-step-marker', 'aria-hidden': 'true' },
        el('span', { class: 'wl-step-number' }, String(index + 1)),
        el('span', { class: 'wl-step-check' }, renderIcon(Check, 12)),
      ),
      el(
        'span',
        { class: 'wl-step-text' },
        el('span', { class: 'wl-step-title' }, titles[id]),
        doneLabel,
      ),
      el('span', { class: 'wl-step-chevron', 'aria-hidden': 'true' }, renderIcon(ChevronDown, 16)),
    );
    heads.set(id, head);
    const item = el(
      'li',
      { class: 'wl-step', id: `wl-step-${id}`, 'data-state': 'todo' },
      el('h3', {}, head),
      body,
    );
    items.set(id, item);
    steps.append(item);
  });

  const progress = el('p', { class: 'wl-progress', role: 'status' });
  const openWithKeys = el('span', { class: 'wl-keys' });
  const openWith = el(
    'p',
    { class: 'wl-open-with' },
    el('span', {}, t('welcomeOpenWith')),
    openWithKeys,
  );
  openWith.hidden = true;
  const moment = buildMoment();

  const intro = el(
    'div',
    { class: 'wl-intro' },
    el(
      'div',
      { class: 'wl-brand' },
      el('img', { src: '../icons/agi-symbol.png', width: '24', height: '24', alt: '' }),
      el('span', { class: 'wl-wordmark' }, PRODUCT_NAMES.extension),
    ),
    el('h1', { class: 'wl-title' }, t('welcomeTitle')),
    el('p', { class: 'wl-lead' }, t('welcomeLead')),
    openWith,
    el(
      'div',
      { class: 'wl-setup' },
      el(
        'div',
        { class: 'wl-setup-head' },
        el('h2', { class: 'wl-setup-title', id: 'wl-setup-title' }, t('welcomeStepsTitle')),
        progress,
      ),
      steps,
    ),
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
      { href: agiWebUrl('/security'), target: '_blank', rel: 'noreferrer noopener' },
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
  const habits: Array<[string, string]> = [
    [t('welcomeSafetyReadTitle'), t('welcomeSafetyReadBody')],
    [t('welcomeSafetyInjectionTitle'), t('welcomeSafetyInjectionBody')],
    [t('welcomeSafetyTrustedTitle'), t('welcomeSafetyTrustedBody')],
    [t('welcomeSafetyApproveTitle'), t('welcomeSafetyApproveBody')],
  ];
  const safety = el(
    'section',
    { class: 'wl-safety', 'aria-labelledby': 'wl-safety-title' },
    el(
      'div',
      { class: 'wl-safety-intro' },
      el('h2', { class: 'wl-safety-title', id: 'wl-safety-title' }, t('welcomeSafetyTitle')),
      el('p', { class: 'wl-safety-lead' }, t('welcomeSafetyLead')),
    ),
    el(
      'div',
      { class: 'wl-safety-body' },
      el(
        'ol',
        { class: 'wl-habits' },
        ...habits.map(([title, body]) =>
          el(
            'li',
            { class: 'wl-habit' },
            el('p', { class: 'wl-habit-title' }, title),
            el('p', { class: 'wl-habit-body' }, body),
          ),
        ),
      ),
      el('div', { class: 'wl-disclosures' }, scope, data),
      el(
        'p',
        { class: 'wl-privacy-link' },
        el(
          'a',
          { href: agiWebUrl('/privacy'), target: '_blank', rel: 'noreferrer noopener' },
          t('welcomePrivacyLink'),
        ),
      ),
    ),
  );

  const element = el(
    'main',
    { class: 'wl-page' },
    el('div', { class: 'wl-hero' }, intro, moment.element),
    safety,
  );

  let signedIn = false;
  let email: string | null = null;
  let pinned: boolean | null = null;
  let panelOpen = false;
  let panelOpenedHere = false;
  let acknowledged = false;
  let expanded: StepId | null = null;
  let followed: StepId | null = null;

  const expand = (id: StepId | null): void => {
    expanded = id;
    for (const stepId of STEP_IDS) {
      const open = stepId === id;
      heads.get(stepId)!.setAttribute('aria-expanded', String(open));
      bodies.get(stepId)!.hidden = !open;
    }
  };
  for (const id of STEP_IDS)
    heads.get(id)!.addEventListener('click', () => expand(expanded === id ? null : id));

  const render = (): void => {
    const done: Record<StepId, boolean> = {
      'sign-in': signedIn,
      pin: pinned === true || panelOpen || panelOpenedHere || acknowledged,
      try: tried,
    };
    const current = STEP_IDS.find((id) => !done[id]) ?? null;
    for (const id of STEP_IDS) {
      const state: StepState = done[id] ? 'done' : id === current ? 'current' : 'todo';
      items.get(id)!.dataset['state'] = state;
      if (state === 'current') items.get(id)!.setAttribute('aria-current', 'step');
      else items.get(id)!.removeAttribute('aria-current');
    }

    const signedInText = email ? t('welcomeSignedInAs', [email]) : t('welcomeSignedIn');
    const pinText = pinned === true ? t('welcomePinned') : t('welcomeTryOpened');
    doneLabels.get('sign-in')!.textContent = done['sign-in'] ? signedInText : '';
    doneLabels.get('pin')!.textContent = done.pin ? pinText : '';
    doneLabels.get('try')!.textContent = done.try ? t('welcomeTried') : '';
    signInButton.hidden = signedIn;
    signInHint.hidden = signedIn;
    benefits.hidden = signedIn;
    setEmphasis(openButton, signedIn && !done.pin);
    noTab.hidden = webTab !== null;
    tryHint.hidden = webTab === null;
    summarizeButton.hidden = webTab === null;
    summarizeButton.disabled = !signedIn;
    summarizeButton.title = signedIn ? '' : t('welcomeSignInFirst');
    moment.show(webTab);

    const count = STEP_IDS.filter((id) => done[id]).length;
    const summary =
      count === STEP_IDS.length
        ? t('welcomeAllDone')
        : t('welcomeProgress', [String(count), String(STEP_IDS.length)]);
    if (progress.textContent !== summary) progress.textContent = summary;

    const follow = current ?? 'try';
    if (followed !== follow) {
      followed = follow;
      expand(follow);
    }
  };

  const openPanel = async (): Promise<void> => {
    dependencies.acknowledge();
    await dependencies.openSidePanel();
  };
  bindAction(signInButton, signInStatus, dependencies.signIn, t('welcomeSignInFailed'), () =>
    t('welcomeSignInOpened'),
  );
  bindAction(openButton, openStatus, openPanel, t('welcomeTryFailed'), undefined, () => {
    panelOpenedHere = true;
    render();
  });
  bindAction(
    summarizeButton,
    tryStatus,
    async () => {
      if (!webTab) throw new Error(t('welcomeNoWebTab'));
      dependencies.acknowledge();
      await dependencies.summarizeTab(webTab);
    },
    t('welcomeSummarizeFailed'),
    () => t('welcomeSummarizeStarted', [webTab?.title || webTab?.host || '']),
    () => {
      panelOpenedHere = true;
      tried = true;
      dependencies.markTried();
      render();
    },
  );

  render();

  let refreshGeneration = 0;
  let toolbarGeneration = 0;
  let emailRequested = false;
  const readToolbar = (isCurrent: () => boolean): Promise<unknown> =>
    Promise.all([
      dependencies
        .isPinned()
        .catch(() => null)
        .then((value) => {
          if (!isCurrent()) return;
          pinned = value;
          render();
        }),
      dependencies
        .isSidePanelOpen()
        .catch(() => false)
        .then((value) => {
          if (!isCurrent()) return;
          panelOpen = value;
          render();
        }),
    ]);
  const refreshToolbar = async (): Promise<void> => {
    const generation = ++toolbarGeneration;
    await readToolbar(() => generation === toolbarGeneration);
  };
  const refresh = async (): Promise<void> => {
    const generation = ++refreshGeneration;
    const current = (): boolean => generation === refreshGeneration;
    const toolbar = ++toolbarGeneration;
    await Promise.all([
      dependencies
        .isSignedIn()
        .catch(() => false)
        .then(async (value) => {
          if (!current()) return;
          if (value && !signedIn) signInStatus.textContent = '';
          signedIn = value;
          if (!value) {
            email = null;
            emailRequested = false;
          }
          render();
          if (!value || emailRequested) return;
          emailRequested = true;
          const address = await dependencies.accountEmail().catch(() => null);
          if (!current()) {
            emailRequested = false;
            return;
          }
          email = address;
          render();
        }),
      readToolbar(() => toolbar === toolbarGeneration),
      dependencies
        .isAcknowledged()
        .catch(() => false)
        .then((value) => {
          if (!current()) return;
          acknowledged = value;
          render();
        }),
      dependencies
        .hasTried()
        .catch(() => false)
        .then((value) => {
          if (!current()) return;
          tried = tried || value;
          render();
        }),
      dependencies
        .recentWebTab()
        .catch(() => null)
        .then((value) => {
          if (!current()) return;
          webTab = value;
          render();
        }),
    ]);
  };
  window.addEventListener('focus', () => {
    void refresh();
  });
  dependencies.watch(() => {
    void refreshToolbar();
  });
  void dependencies
    .openShortcut()
    .catch(() => '')
    .then((value) => {
      const keys = shortcutKeys(value);
      pinKeys.replaceChildren(...keycaps(keys));
      openWithKeys.replaceChildren(...keycaps(keys));
      shortcut.hidden = keys.length === 0;
      openWith.hidden = keys.length === 0;
    });

  return { element, loaded: refresh() };
}
