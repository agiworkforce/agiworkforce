import {
  FEEDBACK_REPORT_MAX_AGE_DAYS,
  FEEDBACK_REPORT_MESSAGE_MAX,
  FEEDBACK_REPORT_QUEUE_MAX,
  FEEDBACK_REPORT_TYPES,
  type FeedbackReportType,
} from '@agiworkforce/cloud-contracts';
import { createDraftIdentity } from '@agiworkforce/utils/draft-identity';

import { collectExtensionDiagnostics, type ExtensionDiagnosticsBundle } from '../diagnostics';
import { el } from '../side-panel/dom';
import {
  deleteReport,
  flushFeedbackOutbox,
  forgetExpiredReports,
  keptReports,
  sendRefusedReportAgain,
  sendSignedOutReportsFromAccount,
  submitReport,
  type KeptReports,
  type ReportDelivery,
} from './outbox';
import { FEEDBACK_OUTBOX_KEY } from './outbox-store';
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

function secondaryButton(label: string, act: () => Promise<void>): HTMLButtonElement {
  const button = el('button', { class: 'opt-btn-secondary', type: 'button' }, label);
  button.addEventListener('click', () => {
    button.disabled = true;
    void act()
      .catch((error: unknown) => console.warn('[Options] kept reports were not changed:', error))
      .finally(() => {
        button.disabled = false;
      });
  });
  return button;
}

function keptRow(words: string, ...buttons: HTMLButtonElement[]): HTMLElement {
  return el(
    'div',
    { class: 'opt-row' },
    el('div', { class: 'opt-row-hint', role: 'status' }, words),
    ...buttons,
  );
}

function waitingWords({ sending, signedOut, signedOutUnconfirmed }: KeptReports): string {
  if (sending > 1) return `${sending} reports are saved in this browser and waiting to be sent.`;
  if (sending === 1) return 'A report is saved in this browser and waiting to be sent.';
  const many = signedOut > 1;
  const written = many
    ? `${signedOut} reports you wrote while signed out are waiting.`
    : 'A report you wrote while signed out is waiting.';
  if (!signedOutUnconfirmed) return written;
  return `${written} The team may already have ${many ? 'some of them' : 'it'}, so sending from your account can leave a second copy.`;
}

/** A report the server did not accept: its words, and what its author can do with them. */
function refusedRow(
  { reportId, message }: KeptReports['refused'][number],
  change: (act: Promise<void>) => Promise<void>,
): HTMLElement {
  const words = el('div', { class: 'opt-row-label' }, message);
  words.style.whiteSpace = 'pre-wrap';
  const question = el('div', { class: 'opt-row-hint', role: 'status' });
  const remove = el('button', { class: 'opt-btn-danger', type: 'button' }, 'Delete');
  let asked = false;
  remove.addEventListener('click', () => {
    if (asked) {
      void change(deleteReport(reportId)).catch((error: unknown) =>
        console.warn('[Options] the report was not deleted:', error),
      );
      return;
    }
    asked = true;
    remove.textContent = 'Yes, delete it';
    question.textContent =
      'It has not reached AGI. What you wrote is removed from this browser and cannot be recovered.';
  });
  return el(
    'div',
    { class: 'opt-row' },
    el(
      'div',
      {},
      el(
        'div',
        { class: 'opt-row-hint', role: 'status' },
        'AGI did not accept this report. Copy what you need into a new one, then send this one again or delete it.',
      ),
      words,
      question,
    ),
    secondaryButton('Send again', () => change(sendRefusedReportAgain(reportId))),
    remove,
  );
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
  const kept = el('div');
  element.append(form, kept);
  const identity = createDraftIdentity(() => crypto.randomUUID());

  // The bundle that is shown is the one that is sent.
  let bundle = collectExtensionDiagnostics();
  const showBundle = (): void => {
    bundle = collectExtensionDiagnostics();
    contents.replaceChildren(diagnosticsList(bundle));
  };

  const showKept = async (): Promise<void> => {
    let reports: KeptReports;
    try {
      reports = await keptReports();
    } catch (error) {
      console.warn('[Options] kept reports could not be read:', error);
      return;
    }
    const { sending, signedOut, refused, expired } = reports;
    const change = (act: Promise<void>): Promise<void> => act.finally(showKept);
    const rows = refused.map((report) => refusedRow(report, change));
    if (sending > 0) {
      const sendNow = () => change(flushFeedbackOutbox({ now: true }));
      rows.unshift(keptRow(waitingWords(reports), secondaryButton('Send now', sendNow)));
    } else if (signedOut > 0) {
      const claim = () => change(sendSignedOutReportsFromAccount());
      rows.unshift(keptRow(waitingWords(reports), secondaryButton('Send with my account', claim)));
    }
    if (expired.length > 0) {
      const dates = expired.map((writtenAt) => new Date(writtenAt).toLocaleDateString());
      const words =
        expired.length === 1
          ? `Your report from ${dates[0]} could not be sent. It was kept for ${FEEDBACK_REPORT_MAX_AGE_DAYS} days and is now removed from this browser.`
          : `Your reports from ${dates.join(', ')} could not be sent. They were kept for ${FEEDBACK_REPORT_MAX_AGE_DAYS} days and are now removed from this browser.`;
      rows.push(
        keptRow(
          words,
          secondaryButton('OK', () => change(forgetExpiredReports())),
        ),
      );
    }
    kept.replaceChildren(...rows);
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
        identity: identity.identify(kind.value, text, attach.checked),
        type: kind.value as FeedbackReportType,
        message: text,
        ...(attach.checked ? { diagnostics: bundle } : {}),
      });
      const { text: outcome, failed } = deliveryMessage(await submitReport(body));
      status.textContent = outcome;
      status.classList.add(failed ? 'error' : 'saved');
      if (!failed) {
        identity.settle();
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
        void showKept();
      });
  });

  // The page can see the connection come back; the worker is usually asleep then.
  window.addEventListener('online', () => {
    void flushFeedbackOutbox()
      .catch(() => undefined)
      .then(showKept);
  });
  // The worker sends in the background, and logging out erases.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && FEEDBACK_OUTBOX_KEY in changes) void showKept();
  });

  return { element, loaded: showKept() };
}
