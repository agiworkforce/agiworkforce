import {
  FEEDBACK_REPORT_MESSAGE_MAX,
  FEEDBACK_REPORT_QUEUE_MAX,
  FEEDBACK_REPORT_TYPES,
  type FeedbackReportType,
} from '@agiworkforce/cloud-contracts';

import { collectExtensionDiagnostics, type ExtensionDiagnosticsBundle } from '../diagnostics';
import { el } from '../side-panel/dom';
import {
  flushFeedbackOutbox,
  sendSignedOutReportsFromAccount,
  submitReport,
  waitingReports,
  type ReportDelivery,
} from './outbox';
import { extensionReportBody } from './report';

const FORM_ID = 'opt-report-form';

const KIND_LABELS: Readonly<Record<FeedbackReportType, string>> = {
  bug: 'Something is broken',
  feature: 'An idea or a request',
  general: 'Something else',
};

const ALWAYS_SENT =
  'Every report also says which versions of the extension and Chrome you use, your operating system, and your account if you are signed in. It never includes the page you are on, your chats or your files.';

const DIAGNOSTIC_LABELS: Readonly<Record<keyof ExtensionDiagnosticsBundle, string>> = {
  collectedAt: 'Collected at',
  surface: 'App',
  appVersion: 'Extension version',
  releaseSha: 'Release',
  deployEnv: 'Environment',
  platform: 'Browser and system',
  locale: 'Language',
  timeZone: 'Time zone',
  viewport: 'Window size',
  online: 'Online',
  pagePath: 'Page',
  conversationId: 'Chat',
  recentEvents: 'Recent errors',
};

function deliveryMessage(delivery: ReportDelivery): { text: string; failed: boolean } {
  switch (delivery.kind) {
    case 'sent':
      return { text: 'Thank you. Your report reached the team.', failed: false };
    case 'queued':
      return {
        text: 'Your report could not be sent right now. It is saved in this browser and goes out by itself.',
        failed: false,
      };
    case 'rate-limited':
      return delivery.kept
        ? {
            text: 'You have sent a lot of reports in the last hour. This one is saved in this browser and goes out later.',
            failed: false,
          }
        : {
            text: 'You have sent a lot of reports in the last hour. Try again later.',
            failed: true,
          };
    case 'refused':
      return {
        text: 'This report was not accepted. Shorten it, or leave the diagnostics out, then try again.',
        failed: true,
      };
    case 'not-sent':
      return {
        text:
          delivery.reason === 'queue-full'
            ? `This browser already holds ${FEEDBACK_REPORT_QUEUE_MAX} unsent reports. Connect to the internet so they can go out, then try again.`
            : 'Your report was not sent and could not be saved. Check your connection and try again.',
        failed: true,
      };
  }
}

function diagnosticValue(value: ExtensionDiagnosticsBundle[keyof ExtensionDiagnosticsBundle]) {
  if (value === null) return '';
  if (Array.isArray(value)) return value.map((event) => event.message).join('; ');
  if (typeof value === 'object') return `${value.width} × ${value.height}`;
  return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : value;
}

/** Every value that goes, named, so the person decides on what is sent and not on a word for it. */
function diagnosticsList(bundle: ExtensionDiagnosticsBundle): HTMLElement {
  const list = el('ul', { class: 'opt-allowlist-list' });
  for (const [field, label] of Object.entries(DIAGNOSTIC_LABELS)) {
    const value = diagnosticValue(bundle[field as keyof ExtensionDiagnosticsBundle]);
    if (value) list.appendChild(el('li', { class: 'opt-row-hint' }, `${label}: ${value}`));
  }
  return list;
}

export interface ReportSection {
  element: HTMLElement;
  /** Settles once the count of waiting reports has been read. */
  loaded: Promise<void>;
}

/** Report a problem or share an idea, in the Help section of the settings page. */
export function createReportSection(): ReportSection {
  const element = el('div');
  const open = el(
    'button',
    { class: 'opt-link', type: 'button', 'aria-expanded': 'false', 'aria-controls': FORM_ID },
    'Write a report',
  );
  element.appendChild(
    el(
      'div',
      { class: 'opt-row' },
      el(
        'div',
        {},
        el('div', { class: 'opt-row-label', id: 'opt-report-label' }, 'Report a problem'),
        el(
          'div',
          { class: 'opt-row-hint' },
          'Tell the team what broke or what you would like. For help with your account, contact support.',
        ),
      ),
      open,
    ),
  );

  const kind = el('select', { id: 'opt-report-kind' });
  for (const type of FEEDBACK_REPORT_TYPES)
    kind.appendChild(el('option', { value: type }, KIND_LABELS[type]));
  const message = el('textarea', {
    id: 'opt-report-message',
    rows: '6',
    maxlength: String(FEEDBACK_REPORT_MESSAGE_MAX),
    required: '',
  });
  const attach = el('input', {
    class: 'opt-toggle',
    type: 'checkbox',
    id: 'opt-report-diagnostics',
    'aria-labelledby': 'opt-report-diagnostics-label',
  });
  attach.checked = true;
  const contents = el('div');
  const status = el('span', { class: 'opt-save-status', role: 'status' });
  const send = el('button', { class: 'opt-btn-primary', type: 'submit' }, 'Send report');
  const form = el(
    'form',
    { class: 'opt-shortcut-form', id: FORM_ID, 'aria-labelledby': 'opt-report-label' },
    el('div', { class: 'opt-field' }, el('label', { for: 'opt-report-kind' }, 'Kind'), kind),
    el(
      'div',
      { class: 'opt-field' },
      el('label', { for: 'opt-report-message' }, 'What happened, or what would you like?'),
      message,
    ),
    el(
      'div',
      { class: 'opt-allowlist-current-row' },
      attach,
      el(
        'label',
        { class: 'opt-row-label', id: 'opt-report-diagnostics-label', for: attach.id },
        'Attach diagnostics',
      ),
    ),
    el(
      'details',
      { class: 'opt-access-details' },
      el('summary', {}, 'What is in the diagnostics'),
      contents,
    ),
    el('div', { class: 'opt-row-hint' }, ALWAYS_SENT),
    el('div', { class: 'opt-profile-actions' }, send, status),
  );
  form.hidden = true;
  const waiting = el('div', { class: 'opt-row' });
  waiting.hidden = true;
  element.append(form, waiting);

  // The bundle that is shown is the one that is sent.
  let bundle = collectExtensionDiagnostics();
  const showBundle = (): void => {
    bundle = collectExtensionDiagnostics();
    contents.replaceChildren(diagnosticsList(bundle));
  };

  const showWaiting = async (): Promise<void> => {
    const { sending, signedOut } = await waitingReports().catch((error: unknown) => {
      console.warn('[Options] waiting reports could not be read:', error);
      return { sending: 0, signedOut: 0 };
    });
    waiting.hidden = sending + signedOut === 0;
    if (waiting.hidden) return;
    const many = (sending || signedOut) > 1;
    const resend = el(
      'button',
      { class: 'opt-btn-secondary', type: 'button' },
      sending ? 'Send now' : 'Send with my account',
    );
    resend.addEventListener('click', () => {
      resend.disabled = true;
      void (sending ? flushFeedbackOutbox({ now: true }) : sendSignedOutReportsFromAccount())
        .catch((error: unknown) => console.warn('[Options] waiting reports were not sent:', error))
        .then(showWaiting);
    });
    waiting.replaceChildren(
      el(
        'div',
        { class: 'opt-row-hint', role: 'status' },
        sending
          ? many
            ? `${sending} reports are saved in this browser and waiting to be sent.`
            : 'A report is saved in this browser and waiting to be sent.'
          : many
            ? `${signedOut} reports you wrote while signed out are waiting.`
            : 'A report you wrote while signed out is waiting.',
      ),
      resend,
    );
  };

  open.addEventListener('click', () => {
    form.hidden = !form.hidden;
    open.setAttribute('aria-expanded', String(!form.hidden));
    if (form.hidden) return;
    showBundle();
    message.focus();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = message.value.trim();
    status.className = 'opt-save-status';
    if (!text) {
      status.classList.add('error');
      status.textContent = 'Describe what happened first.';
      message.focus();
      return;
    }
    send.disabled = true;
    message.readOnly = true;
    status.textContent = 'Sending…';
    void (async () => {
      const body = await extensionReportBody({
        type: kind.value as FeedbackReportType,
        message: text,
        ...(attach.checked ? { diagnostics: bundle } : {}),
      });
      const { text: outcome, failed } = deliveryMessage(await submitReport(body));
      status.textContent = outcome;
      status.classList.add(failed ? 'error' : 'saved');
      if (!failed) {
        message.value = '';
        showBundle();
      }
    })()
      .catch((error: unknown) => {
        console.warn('[Options] the report was not sent:', error);
        status.textContent = 'Your report was not sent. Your text is still here, so try again.';
        status.classList.add('error');
      })
      .finally(() => {
        send.disabled = false;
        message.readOnly = false;
        void showWaiting();
      });
  });

  // The page can see the connection come back; the worker is usually asleep then.
  window.addEventListener('online', () => {
    void flushFeedbackOutbox()
      .catch(() => undefined)
      .then(showWaiting);
  });

  return { element, loaded: showWaiting() };
}
