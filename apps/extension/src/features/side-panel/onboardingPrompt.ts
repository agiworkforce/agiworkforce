import {
  AppWindow,
  CloudUpload,
  Cookie,
  GraduationCap,
  Hourglass,
  MousePointerClick,
  ShieldCheck,
  renderIcon,
} from '../../assets/icons';
import { t } from '../../i18n';
import { el } from './dom';
import { DATA_HANDLING_DISCLOSURES } from '../privacy/dataHandling';
import {
  boundShortcuts,
  dismissPinPrompt,
  finishSidePanelTour,
  markOnboardingComplete,
  onboardingPromptKind,
  type OnboardingPromptKind,
  type TourShortcuts,
} from './onboarding';
import { OPTIONS_DESTINATION, openOptionsDestination } from './optionsLinks';

export interface OnboardingPrompt {
  element: HTMLElement;
  shown: Promise<OnboardingPromptKind | null>;
  /** Takes the pin hint off a chat that has started. It is not recorded as dismissed. */
  closePin(): void;
}

export interface OnboardingPromptDependencies {
  kind(): Promise<OnboardingPromptKind | null>;
  acknowledge(): void;
  openDataHandling(): void;
  dismissPin(): void;
  finishTour?(): void;
  shortcuts?(): Promise<TourShortcuts>;
}

function browserDependencies(): OnboardingPromptDependencies {
  return {
    kind: () => onboardingPromptKind(),
    acknowledge: () => markOnboardingComplete(),
    openDataHandling: () => void openOptionsDestination(OPTIONS_DESTINATION.privacy),
    dismissPin: dismissPinPrompt,
    finishTour: finishSidePanelTour,
    shortcuts: boundShortcuts,
  };
}

const DISCLOSURE_ICONS: Readonly<Record<string, string>> = {
  'page-injection': AppWindow,
  debugger: MousePointerClick,
  cookies: Cookie,
  'cloud-mirroring': CloudUpload,
  training: GraduationCap,
  retention: Hourglass,
};

export function mountOnboardingPrompt(
  parent: HTMLElement,
  dependencies: OnboardingPromptDependencies = browserDependencies(),
): OnboardingPrompt {
  const element = el('div', {
    id: 'sp-onboarding-prompt',
    class: 'sp-composer-notice',
    role: 'note',
  });
  const text = el('span', { 'aria-live': 'polite' });
  const disclosures = el(
    'ul',
    { class: 'sp-onboarding-disclosures' },
    ...DATA_HANDLING_DISCLOSURES.map(({ id, label }) =>
      el(
        'li',
        {},
        el('span', { class: 'sp-tile' }, renderIcon(DISCLOSURE_ICONS[id] ?? ShieldCheck, 17)),
        el('span', {}, label),
      ),
    ),
  );
  disclosures.hidden = true;
  const action = el('button', { class: 'sp-composer-notice-action', type: 'button' });
  const details = el(
    'button',
    { class: 'sp-composer-notice-action', type: 'button' },
    t('obReviewDetails'),
  );
  details.hidden = true;
  details.addEventListener('click', () => dependencies.openDataHandling());
  const dismiss = el(
    'button',
    { class: 'sp-composer-notice-action', type: 'button' },
    t('obPinDismiss'),
  );
  element.append(text, disclosures, action, details, dismiss);
  parent.prepend(element);

  const close = (): void => {
    element.classList.remove('visible');
  };
  let pinClosed = false;
  const closePin = (): void => {
    pinClosed = true;
    if (element.dataset['kind'] === 'pin') close();
  };
  dismiss.addEventListener('click', () => {
    const kind = element.dataset['kind'];
    if (kind === 'pin') dependencies.dismissPin();
    else if (kind === 'tour') dependencies.finishTour?.();
    close();
  });
  let tourStep: 'intro' | 'reading-shortcuts' | 'shortcuts' = 'intro';
  const showTourShortcuts = async (): Promise<void> => {
    tourStep = 'reading-shortcuts';
    action.setAttribute('aria-disabled', 'true');
    const keys = await dependencies.shortcuts?.().catch(() => undefined);
    if (keys?.open && keys.capture) {
      text.textContent = t('obTourShortcutsText', [keys.open, keys.capture]);
    } else if (keys?.open) {
      text.textContent = t('obTourOpenShortcut', [keys.open]);
    } else if (keys?.capture) {
      text.textContent = t('obTourCaptureShortcut', [keys.capture]);
    } else {
      text.textContent = t('obTourShortcutsUnset');
    }
    tourStep = 'shortcuts';
    action.textContent = t('obTourFinish');
    action.removeAttribute('aria-disabled');
  };
  action.addEventListener('click', () => {
    const kind = element.dataset['kind'];
    if (kind === 'tour') {
      if (tourStep === 'reading-shortcuts') return;
      if (tourStep === 'intro') {
        void showTourShortcuts();
        return;
      }
      dependencies.finishTour?.();
    } else if (kind === 'review') dependencies.acknowledge();
    else dependencies.dismissPin();
    close();
  });
  element.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || dismiss.hidden) return;
    event.preventDefault();
    dismiss.click();
  });

  const shown = dependencies
    .kind()
    .catch(() => null)
    .then((kind) => {
      if (!kind || (kind === 'pin' && pinClosed)) return null;
      element.dataset['kind'] = kind;
      if (kind === 'tour') {
        dismiss.textContent = t('obTourSkip');
        element.setAttribute('aria-label', t('obTourLabel'));
        text.textContent = t('obTourTabsText');
        action.textContent = t('obTourNext');
      } else if (kind === 'review') {
        text.textContent = t('obReviewText');
        action.textContent = t('obReviewAction');
        disclosures.hidden = false;
        details.hidden = false;
        dismiss.hidden = true;
        element.setAttribute('aria-label', t('obReviewLabel'));
      } else {
        text.textContent = `${t('obPinTitle')}. ${t('obPinHint')}`;
        action.textContent = t('obPinDone');
        dismiss.hidden = false;
        element.setAttribute('aria-label', t('obPinTitle'));
      }
      element.classList.add('visible');
      return kind;
    });

  return { element, shown, closePin };
}
