import { t } from '../../i18n';
import {
  hasAllSitesPermission,
  readAllSitesApproval,
  removeAllSitesPermission,
  requestAllSitesPermission,
  writeAllSitesApproval,
} from '../computer-use/browserControlConsent';
import { el } from '../side-panel/dom';

export interface AllSitesControl {
  has(): Promise<boolean>;
  request(): Promise<boolean>;
  record(approved: boolean): Promise<void>;
  remove(): Promise<void>;
}

const CHROME_ALL_SITES: AllSitesControl = {
  has: async () => (await readAllSitesApproval()) && (await hasAllSitesPermission()),
  request: () => requestAllSitesPermission(),
  record: (approved) => writeAllSitesApproval(approved),
  remove: () => removeAllSitesPermission(),
};

export interface AllSitesRow {
  element: HTMLElement;
  toggle: HTMLInputElement;
  status: HTMLElement;
  loaded: Promise<void>;
}

/**
 * The one approval to work on websites, where it can be given again after dismissing the card
 * in the side panel and taken back. Turning it on asks Chrome for every site in the same click
 * that records the approval.
 */
export function createAllSitesRow(control: AllSitesControl = CHROME_ALL_SITES): AllSitesRow {
  const element = el('div', { class: 'opt-row', id: 'opt-all-sites-row' });
  const text = el('div');
  text.appendChild(
    el('div', { class: 'opt-row-label', id: 'opt-all-sites-label' }, t('optAllSitesTitle')),
  );
  text.appendChild(
    el('div', { class: 'opt-row-hint', id: 'opt-all-sites-description' }, t('optAllSitesHint')),
  );
  const status = el('div', {
    class: 'opt-row-hint',
    id: 'opt-all-sites-status',
    role: 'status',
    'aria-live': 'polite',
    'aria-atomic': 'true',
  });
  text.appendChild(status);
  const toggle = el('input', {
    type: 'checkbox',
    class: 'opt-toggle',
    id: 'opt-all-sites-toggle',
    'aria-labelledby': 'opt-all-sites-label',
    'aria-describedby': 'opt-all-sites-description opt-all-sites-status',
  });
  toggle.disabled = true;

  const show = (on: boolean): void => {
    toggle.checked = on;
    status.textContent = on ? t('optAllSitesOn') : t('optAllSitesOff');
  };
  const refresh = (): Promise<void> =>
    control
      .has()
      .then(show)
      .catch(() => show(false))
      .finally(() => {
        toggle.disabled = false;
      });

  toggle.addEventListener('change', () => {
    const wanted = toggle.checked;
    toggle.disabled = true;
    // The request is made first, inside the click, because Chrome only prompts from a gesture.
    const change = wanted ? control.request() : Promise.resolve(false);
    void change
      .then(async (granted) => {
        if (wanted && !granted) {
          show(false);
          status.textContent = t('optAllSitesRefused');
          return;
        }
        if (wanted) await control.record(true);
        else {
          await control.record(false);
          await control.remove();
        }
        show(await control.has().catch(() => false));
      })
      .finally(() => {
        toggle.disabled = false;
      });
  });

  element.appendChild(text);
  element.appendChild(toggle);
  return { element, toggle, status, loaded: refresh() };
}
