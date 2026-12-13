import {
  ASK_BEFORE_ACTING_KEY,
  browserPermissionModeToStored,
  readBrowserPermissionMode,
  type BrowserPermissionMode,
} from '../computer-use/askBeforeActing';
import { t } from '../../i18n';

export type ApprovedSiteDefault = BrowserPermissionMode;

export const UNAPPROVED_SITE_DEFAULT_HINT =
  'Auto is the default: AGI does the whole task on its own and never completes a purchase for you. It asks only before a payment or subscription, deleting or cancelling something of yours, the final Submit or Send, signing in, giving an app access, downloading a program, or a step on a bank, health or similar site. Ordinary websites are covered by the one approval you gave when you started, and sites you blocked are never used.';

/** The full list behind the short hint, shown where "How browser access works" opens. */
export const AUTO_MODE_DISCLOSURE =
  'Auto is the default: AGI navigates, clicks, types, fills and submits forms, sends and posts, uploads files you attached, ticks the terms a form needs, downloads ordinary files and manages its tabs without stopping, and it never completes a purchase or types a password, card number, one-time code or ID number for you. It asks only before a payment or subscription, deleting or cancelling something of yours, the final Submit or Send, signing in, giving an app access or changing a permission, downloading a program, and any step on a bank, health, sign-in, password-manager or private-network site. When your own message already says to do one of these, it does not ask again; a delete needs you to ask for that delete. Ordinary websites are covered by the one approval you gave when you started; sites you blocked are never read, used or listed. The in-page assistant and page tools run only where that approval, or one you gave a site, covers them. Ask first confirms every step. You can stop a task at any time.';

export function readApprovedSiteDefault(stored: unknown): ApprovedSiteDefault {
  return readBrowserPermissionMode(stored);
}

export function approvedSiteDefaultToStored(value: ApprovedSiteDefault): boolean | string {
  return browserPermissionModeToStored(value);
}

export function parseApprovedSiteDefault(value: unknown): ApprovedSiteDefault {
  return value === 'ask' || value === 'yolo' ? value : 'auto';
}

export function describeApprovedSiteDefault(value: ApprovedSiteDefault): string {
  if (value === 'yolo') return t('spAutonomyYoloTooltip');
  if (value === 'ask') return 'AGI asks before each action.';
  return 'AGI acts on its own and asks only when a step looks unsafe.';
}

export interface SitePermissionPolicyStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  onChanged?(listener: (changes: Record<string, { newValue?: unknown }>) => void): void;
}

export interface SitePermissionPolicySection {
  element: HTMLElement;
  select: HTMLSelectElement;
  status: HTMLElement;
  loaded: Promise<void>;
}

export function createSitePermissionPolicySection(
  storage: SitePermissionPolicyStorage,
): SitePermissionPolicySection {
  const element = document.createElement('div');
  element.className = 'opt-row';

  const text = document.createElement('div');
  const label = document.createElement('div');
  label.className = 'opt-row-label';
  label.id = 'opt-site-policy-label';
  label.textContent = 'Browser control';

  const hint = document.createElement('div');
  hint.className = 'opt-row-hint';
  hint.id = 'opt-site-policy-description';
  hint.textContent = UNAPPROVED_SITE_DEFAULT_HINT;

  const status = document.createElement('div');
  status.className = 'opt-row-hint';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');

  text.append(label, hint, status);

  const select = document.createElement('select');
  select.className = 'opt-policy-select';
  select.id = 'opt-site-policy-select';
  select.setAttribute('aria-labelledby', 'opt-site-policy-label');
  select.setAttribute('aria-describedby', 'opt-site-policy-description');
  for (const [value, optionLabel] of [
    ['auto', t('spAutonomyAuto')],
    ['ask', t('spAutonomyAskFirst')],
    ['yolo', t('spAutonomyYolo')],
  ] as const) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = optionLabel;
    option.hidden = value === 'yolo';
    select.appendChild(option);
  }
  select.value = 'auto';
  select.disabled = true;

  element.append(text, select);

  let current: ApprovedSiteDefault = 'auto';

  const loaded = storage
    .get(ASK_BEFORE_ACTING_KEY)
    .then((items) => {
      current = readApprovedSiteDefault(items[ASK_BEFORE_ACTING_KEY]);
      select.value = current;
      select.disabled = false;
      status.textContent = describeApprovedSiteDefault(current);
    })
    .catch(() => {
      select.disabled = true;
      status.textContent = 'Default site permission could not be loaded.';
    });

  storage.onChanged?.((changes) => {
    if (!(ASK_BEFORE_ACTING_KEY in changes) || select.disabled) return;
    current = readApprovedSiteDefault(changes[ASK_BEFORE_ACTING_KEY]?.newValue);
    select.value = current;
    status.textContent = describeApprovedSiteDefault(current);
  });

  select.addEventListener('change', () => {
    const next = parseApprovedSiteDefault(select.value);
    const previous = current;
    select.disabled = true;
    status.textContent = 'Saving…';
    void storage
      .set({ [ASK_BEFORE_ACTING_KEY]: approvedSiteDefaultToStored(next) })
      .then(() => {
        current = next;
        status.textContent = describeApprovedSiteDefault(next);
      })
      .catch(() => {
        select.value = previous;
        status.textContent = 'Could not save the default site permission. Please try again.';
      })
      .finally(() => {
        select.disabled = false;
      });
  });

  return { element, select, status, loaded };
}
