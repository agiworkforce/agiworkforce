import { PRODUCT_NAMES } from '@agiworkforce/types';
import {
  Check,
  ChevronDown,
  CircleAlert,
  Copy,
  Ellipsis,
  Globe,
  MessageSquare,
  renderIcon,
  Shield,
  Sparkles,
} from '../../assets/icons';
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

function toolbarCrop(): HTMLElement {
  return el(
    'div',
    { class: 'wl-toolbar', 'aria-hidden': 'true' },
    el(
      'div',
      { class: 'wl-tb-bar' },
      el('span', { class: 'wl-tb-button is-target' }, renderIcon(ExtensionsGlyph, 20)),
      el('span', { class: 'wl-tb-button' }, renderIcon(Ellipsis, 20)),
    ),
    el(
      'div',
      { class: 'wl-tb-menu' },
      el('p', { class: 'wl-tb-menu-title' }, t('welcomeToolbarExtensions')),
      el(
        'div',
        { class: 'wl-tb-row' },
        el('img', { src: '../icons/agi-symbol.png', width: '20', height: '20', alt: '' }),
        el('span', { class: 'wl-tb-name' }, PRODUCT_NAMES.extension),
        el('span', { class: 'wl-tb-pin is-target' }, renderIcon(PinGlyph, 18)),
        el('span', { class: 'wl-tb-more' }, renderIcon(Ellipsis, 18)),
      ),
    ),
  );
}

export function buildWelcomePage(dependencies: WelcomeDependencies): WelcomePage {
  const tabs = new Map<StepId, HTMLButtonElement>();
  const panels = new Map<StepId, HTMLElement>();
  const doneLabels = new Map<StepId, HTMLElement>();
  const titles: Record<StepId, string> = {
    'sign-in': t('welcomeSignInTitle'),
    pin: t('welcomePinTitle'),
    try: t('welcomeTryTitle'),
  };

  const tabList = el('div', {
    class: 'wl-step-tabs',
    role: 'tablist',
    'aria-orientation': 'vertical',
    'aria-labelledby': 'wl-setup-title',
  });
  STEP_IDS.forEach((id, index) => {
    const doneLabel = el('span', { class: 'wl-tab-done' });
    doneLabels.set(id, doneLabel);
    const tab = el(
      'button',
      {
        class: 'wl-step-tab',
        type: 'button',
        role: 'tab',
        id: `wl-tab-${id}`,
        'aria-controls': `wl-step-${id}`,
        'aria-selected': 'false',
        tabindex: '-1',
        'data-state': 'todo',
      },
      el(
        'span',
        { class: 'wl-step-marker', 'aria-hidden': 'true' },
        el('span', { class: 'wl-step-number' }, String(index + 1)),
        el('span', { class: 'wl-step-check' }, renderIcon(Check, 14)),
      ),
      el(
        'span',
        { class: 'wl-tab-text' },
        el('span', { class: 'wl-tab-title' }, titles[id]),
        doneLabel,
      ),
    );
    tabs.set(id, tab);
    tabList.append(tab);
  });

  const signInStatus = el('p', { class: 'wl-status', role: 'status' });
  const signInButton = el(
    'button',
    { class: 'wl-action wl-action-primary', type: 'button', id: 'wl-login' },
    t('welcomeSignInAction'),
  );
  const signInHint = el('p', { class: 'wl-stage-copy' }, t('welcomeSignInHint'));
  const signInDone = el('p', { class: 'wl-stage-done' });
  panels.set(
    'sign-in',
    el(
      'section',
      {
        class: 'wl-stage-panel',
        id: 'wl-step-sign-in',
        role: 'tabpanel',
        'aria-labelledby': 'wl-tab-sign-in',
      },
      el('h2', { class: 'wl-stage-title' }, titles['sign-in']),
      signInHint,
      signInDone,
      el('div', { class: 'wl-stage-actions' }, signInButton),
      signInStatus,
      el(
        'ul',
        { class: 'wl-benefits', 'aria-label': t('welcomeBenefitsLabel') },
        ...(
          [
            [MessageSquare, t('welcomeBenefitSync')],
            [Sparkles, t('welcomeBenefitModels')],
            [Globe, t('welcomeBenefitPages')],
          ] as const
        ).map(([icon, text]) =>
          el('li', { class: 'wl-benefit' }, renderIcon(icon, 18), el('span', {}, text)),
        ),
      ),
    ),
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
  const pinDone = el('p', { class: 'wl-stage-done' });
  panels.set(
    'pin',
    el(
      'section',
      {
        class: 'wl-stage-panel',
        id: 'wl-step-pin',
        role: 'tabpanel',
        'aria-labelledby': 'wl-tab-pin',
      },
      toolbarCrop(),
      el('h2', { class: 'wl-stage-title' }, titles.pin),
      el('p', { class: 'wl-stage-copy' }, t('welcomePinHint')),
      pinDone,
      el('div', { class: 'wl-stage-actions' }, openButton, shortcut),
      openStatus,
    ),
  );

  const tryStatus = el('p', { class: 'wl-status', role: 'status' });
  const tryDone = el('p', { class: 'wl-stage-done' });
  let tried = false;
  let webTab: RecentWebTab | null = null;
  const tabTitle = el('p', { class: 'wl-tab-card-title' });
  const tabHost = el('p', { class: 'wl-tab-card-host' });
  const summarizeButton = el(
    'button',
    { class: 'wl-action wl-action-primary', type: 'button', id: 'wl-summarize' },
    t('welcomeSummarizeTab'),
  );
  const tabCard = el(
    'div',
    { class: 'wl-tab-card' },
    el('span', { class: 'wl-tab-card-icon' }, renderIcon(Globe, 20)),
    el(
      'div',
      { class: 'wl-tab-card-text' },
      el('p', { class: 'wl-tab-card-label' }, t('welcomeYourTab')),
      tabTitle,
      tabHost,
    ),
    summarizeButton,
  );
  const noTab = el('p', { class: 'wl-tab-card-empty' }, t('welcomeNoWebTab'));
  const copyStatus = el('p', { class: 'wl-status', role: 'status' });
  const morePrompts = [t('welcomeMore1'), t('welcomeMore2'), t('welcomeMore3'), t('welcomeMore4')];
  const moreList = el(
    'ul',
    { class: 'wl-more' },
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
  panels.set(
    'try',
    el(
      'section',
      {
        class: 'wl-stage-panel wl-stage-try',
        id: 'wl-step-try',
        role: 'tabpanel',
        'aria-labelledby': 'wl-tab-try',
      },
      el('h2', { class: 'wl-stage-title' }, titles.try),
      el('p', { class: 'wl-stage-copy' }, t('welcomeTryHint')),
      tryDone,
      tabCard,
      noTab,
      tryStatus,
      el('h3', { class: 'wl-more-title' }, t('welcomeMoreTitle')),
      moreList,
      copyStatus,
    ),
  );

  const progressValue = el('span', { class: 'wl-progress-value' });
  const progress = el('p', { class: 'wl-progress', role: 'status' });
  const setup = el(
    'nav',
    { class: 'wl-setup', 'aria-labelledby': 'wl-setup-title' },
    el('h2', { class: 'wl-setup-title', id: 'wl-setup-title' }, t('welcomeStepsTitle')),
    el('div', { class: 'wl-progress-track', 'aria-hidden': 'true' }, progressValue),
    progress,
    tabList,
  );
  const stage = el('div', { class: 'wl-stage' }, ...panels.values());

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

  const habits: Array<[string, string, string]> = [
    [Globe, t('welcomeSafetyReadTitle'), t('welcomeSafetyReadBody')],
    [CircleAlert, t('welcomeSafetyInjectionTitle'), t('welcomeSafetyInjectionBody')],
    [Shield, t('welcomeSafetyTrustedTitle'), t('welcomeSafetyTrustedBody')],
    [Check, t('welcomeSafetyApproveTitle'), t('welcomeSafetyApproveBody')],
  ];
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
  const safety = el(
    'section',
    { class: 'wl-safety', 'aria-labelledby': 'wl-safety-title' },
    el('h2', { class: 'wl-safety-title', id: 'wl-safety-title' }, t('welcomeSafetyTitle')),
    el('p', { class: 'wl-safety-lead' }, t('welcomeSafetyLead')),
    el(
      'ul',
      { class: 'wl-habits' },
      ...habits.map(([icon, title, body]) =>
        el(
          'li',
          { class: 'wl-habit' },
          renderIcon(icon, 20),
          el('h3', { class: 'wl-habit-title' }, title),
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
  );

  const element = el(
    'main',
    { class: 'wl-page' },
    brand,
    header,
    el('div', { class: 'wl-flow' }, setup, stage),
    safety,
  );

  let signedIn = false;
  let email: string | null = null;
  let pinned: boolean | null = null;
  let panelOpen = false;
  let panelOpenedHere = false;
  let acknowledged = false;
  let selected: StepId | null = null;
  let followed: StepId | null = null;

  const select = (id: StepId, focus = false): void => {
    selected = id;
    for (const stepId of STEP_IDS) {
      const isSelected = stepId === id;
      const tab = tabs.get(stepId)!;
      tab.setAttribute('aria-selected', String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      panels.get(stepId)!.hidden = !isSelected;
    }
    if (focus) tabs.get(id)!.focus();
  };

  tabList.addEventListener('keydown', (event) => {
    if (!selected) return;
    const index = STEP_IDS.indexOf(selected);
    const next: Record<string, number> = {
      ArrowDown: (index + 1) % STEP_IDS.length,
      ArrowRight: (index + 1) % STEP_IDS.length,
      ArrowUp: (index + STEP_IDS.length - 1) % STEP_IDS.length,
      ArrowLeft: (index + STEP_IDS.length - 1) % STEP_IDS.length,
      Home: 0,
      End: STEP_IDS.length - 1,
    };
    const target = next[event.key];
    if (target === undefined) return;
    event.preventDefault();
    select(STEP_IDS[target]!, true);
  });
  for (const id of STEP_IDS) tabs.get(id)!.addEventListener('click', () => select(id));

  const render = (): void => {
    const done: Record<StepId, boolean> = {
      'sign-in': signedIn,
      pin: pinned === true || panelOpen || panelOpenedHere || acknowledged,
      try: tried,
    };
    const current = STEP_IDS.find((id) => !done[id]) ?? null;
    for (const id of STEP_IDS) {
      const state: StepState = done[id] ? 'done' : id === current ? 'current' : 'todo';
      const tab = tabs.get(id)!;
      tab.dataset['state'] = state;
      panels.get(id)!.dataset['state'] = state;
      if (state === 'current') tab.setAttribute('aria-current', 'step');
      else tab.removeAttribute('aria-current');
    }

    const signedInText = email ? t('welcomeSignedInAs', [email]) : t('welcomeSignedIn');
    const pinText = pinned === true ? t('welcomePinned') : t('welcomeTryOpened');
    doneLabels.get('sign-in')!.textContent = done['sign-in'] ? signedInText : '';
    doneLabels.get('pin')!.textContent = done.pin ? pinText : '';
    doneLabels.get('try')!.textContent = done.try ? t('welcomeTried') : '';
    signInDone.textContent = signedIn ? signedInText : '';
    pinDone.textContent = done.pin ? pinText : '';
    tryDone.textContent = done.try ? t('welcomeTriedDetail') : '';
    signInButton.hidden = signedIn;
    signInHint.hidden = signedIn;
    setEmphasis(openButton, signedIn && !done.pin);
    tabCard.hidden = webTab === null;
    noTab.hidden = webTab !== null;
    if (webTab) {
      tabTitle.textContent = webTab.title || webTab.host;
      tabHost.textContent = webTab.host;
    }
    summarizeButton.disabled = !signedIn;
    summarizeButton.title = signedIn ? '' : t('welcomeSignInFirst');

    const count = STEP_IDS.filter((id) => done[id]).length;
    progressValue.style.transform = `scaleX(${count / STEP_IDS.length})`;
    const summary =
      count === STEP_IDS.length
        ? t('welcomeAllDone')
        : t('welcomeProgress', [String(count), String(STEP_IDS.length)]);
    if (progress.textContent !== summary) progress.textContent = summary;

    const follow = current ?? 'try';
    if (followed !== follow) {
      followed = follow;
      select(follow);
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
      shortcutKeysElement.replaceChildren(...keys.map((key) => el('kbd', {}, key)));
      shortcut.hidden = keys.length === 0;
    });

  return { element, loaded: refresh() };
}
