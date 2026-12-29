import { createDomElementReader } from '../content/elementReader';
import type { PageTextWindowRequest } from '../content/pageTextWindow';
import {
  readPageDocument,
  sendPageDocumentMessage,
  whilePageResponds,
} from '../browser-tools/documentBridge';
import { MAX_PAGE_TEXT_CHARACTERS } from '../content/in-page-panel/pageActions';
import type { SidePanelChatMessage } from './chat-state';
import { isChromeScriptingRefusal } from './surface-policy';
import { t } from '../../i18n';

export function formObservationReference(capture: {
  source: { tabId?: number; url: string };
  documentId?: string;
  formSnapshotId?: string;
}): SidePanelChatMessage['browserObservation'] {
  if (typeof capture.source.tabId !== 'number' || !capture.documentId || !capture.formSnapshotId)
    return undefined;
  return {
    tabId: capture.source.tabId,
    url: capture.source.url,
    documentId: capture.documentId,
    formSnapshotId: capture.formSnapshotId,
  };
}

export async function readTabObservation(
  tabId: number,
  expectedUrl: string,
  expectedDocumentId?: string,
  window: PageTextWindowRequest | null = null,
): Promise<{
  text: string;
  truncated: boolean;
  documentId: string;
  formSnapshotId?: string;
  totalLength?: number;
  nextStart?: number;
  matchCount?: number;
}> {
  const reference = await readPageDocument(tabId, expectedUrl, expectedDocumentId);
  const response = (await whilePageResponds(
    sendPageDocumentMessage(
      reference,
      { type: 'GET_PAGE_OBSERVATION', pageUrl: expectedUrl, ...(window ?? {}) },
      true,
    ),
  )) as {
    success?: boolean;
    text?: unknown;
    truncated?: boolean;
    formSnapshotId?: unknown;
    totalLength?: unknown;
    nextStart?: unknown;
    matchCount?: unknown;
    error?: string;
  };
  if (response?.success !== true || typeof response.text !== 'string')
    throw new Error(response?.error ?? 'The page did not return readable context.');
  await readPageDocument(tabId, expectedUrl, reference.documentId);
  const count = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  return {
    text: response.text,
    truncated: response.truncated === true,
    documentId: reference.documentId,
    ...(typeof response.formSnapshotId === 'string'
      ? { formSnapshotId: response.formSnapshotId }
      : {}),
    ...(count(response.totalLength) ? { totalLength: response.totalLength } : {}),
    ...(count(response.nextStart) ? { nextStart: response.nextStart } : {}),
    ...(count(response.matchCount) ? { matchCount: response.matchCount } : {}),
  };
}

/**
 * A read failure worth trying the other way: the page's reader did not answer, not that the
 * page moved or that access is missing. The page moving or access being refused is the same
 * on any route.
 */
export function isRetryableReadFailure(message: string): boolean {
  return (
    !isChromeScriptingRefusal(message) &&
    message !== t('spPageNotResponding') &&
    !/page changed|no tab with id|cannot access|host permission|must request permission/i.test(
      message,
    )
  );
}

type DomLabelPatterns = ReturnType<typeof createDomElementReader>['labelPatterns'];

/**
 * The second route for reading a page: the visible text, read by a function the browser runs in
 * the page itself, with no content script involved. It carries no form snapshot, so it answers a
 * question about the page but is not what a later form fill rests on.
 */
export async function readTabObservationByScript(
  tabId: number,
  expectedUrl: string,
  expectedDocumentId?: string,
): Promise<{ text: string; truncated: boolean; documentId: string }> {
  const [observed] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (limit: number, labelPatterns: DomLabelPatterns) => {
      // The fields' current values come first, as the page's own reader gives them: the live value
      // of each ordinary field, never of a password, card, code or identity field, and never a
      // value that is itself a card number or a social security number. Without them a filled form
      // would read as empty. This runs in the page with nothing imported, so the rules below are
      // the content reader's own (elementReader.ts); a test holds the two to the same decisions.
      const nameTokens = new Set(
        'card cc ccnum cardnumber cvv cvc csc otp ssn password passwd pwd pin passcode cvv2 ccv cid nin nif itin iban pan passport'.split(
          ' ',
        ),
      );
      const phrases =
        /\b(?:social security|social insurance|national insurance number|national id(?:entity)?(?: number| card)?|identity number|id number|passport|driver s licen[cs]e|drivers licen[cs]e|driving licen[cs]e|licen[cs]e number|security code|verification code|one time code|one time password|recovery code|api key|private key|account number|routing number|sort code|swift code|bic code|tax id|card holder|cardholder|card number|credit card|debit card|expiry date|expiration date|date of birth|birth date|birthday|dob|bday|secrets?|passphrase|apikey|access key|(?:access|api|auth|bearer|refresh|session) token|seed phrase|recovery phrase|mnemonic|security answer)\b/;
      const asWritten = (text: string): string =>
        text
          .replace(/([a-z])([A-Z])/g, '$1 $2')
          .normalize('NFKD')
          .toLowerCase()
          .replace(/\u0640|[\u064b-\u0652]/g, '')
          .normalize('NFC')
          .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ');
      const { postalPin } = labelPatterns;
      const holdsText = (text: string, postal: boolean, italian: boolean): boolean => {
        const whole = asWritten(text);
        const written = postal ? whole.replace(new RegExp(postalPin.pair, 'gu'), ' ') : whole;
        const words = written
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/ß/g, 'ss')
          .replace(/[đłı]/g, (letter) => (letter === 'đ' ? 'd' : letter === 'ł' ? 'l' : 'i'))
          .replace(/[^a-z0-9]+/g, ' ');
        return (
          phrases.test(words) ||
          labelPatterns.latin.some((source) => new RegExp(source, 'u').test(words)) ||
          labelPatterns.script.some((source) => new RegExp(source, 'u').test(written)) ||
          (!italian && new RegExp(labelPatterns.loneParola, 'u').test(words)) ||
          words.split(' ').some((token) => nameTokens.has(token))
        );
      };
      const looksProtected = (value: string): boolean => {
        const digits = value.replace(/[\s-]/g, '');
        if (/^\d{13,19}$/.test(digits)) {
          let sum = 0;
          let double = false;
          for (let index = digits.length - 1; index >= 0; index -= 1) {
            let digit = Number(digits[index]);
            if (double) {
              digit *= 2;
              if (digit > 9) digit -= 9;
            }
            sum += digit;
            double = !double;
          }
          if (sum % 10 === 0 && !/^(\d)\1+$/.test(digits)) return true;
        }
        return /^\d{3}[- ]\d{2}[- ]\d{4}$/.test(value.trim());
      };
      const isHeld = (
        element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
      ): boolean => {
        if (element instanceof HTMLInputElement && element.type === 'password') return true;
        const tokens = (element.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/);
        if (
          tokens.some((token) =>
            /^(cc-.+|current-password|new-password|one-time-code|bday(-.+)?)$/.test(token),
          )
        )
          return true;
        const own = ['name', 'id', 'aria-label', 'placeholder', 'data-testid', 'title']
          .map((attribute) => element.getAttribute(attribute) ?? '')
          .join(' ');
        const labels = Array.from(element.labels ?? [])
          .slice(0, 16)
          .map((label) => label.textContent ?? '');
        const referenced = (element.getAttribute('aria-labelledby') ?? '')
          .split(/\s+/)
          .slice(0, 16)
          .map((id) => (id ? (document.getElementById(id)?.textContent ?? '') : ''))
          .join(' ');
        const all = asWritten([own, referenced, ...labels].join(' '));
        const language = (element.closest('[lang]')?.getAttribute('lang') ?? '')
          .toLowerCase()
          .split('-')[0];
        const says = (source: string): boolean => new RegExp(source, 'u').test(all);
        const postal =
          !says(postalPin.secret) &&
          language !== 'nl' &&
          (says(postalPin.oneWord) ||
            says(postalPin.place) ||
            /\bpostal-code\b/i.test(element.getAttribute('autocomplete') ?? '') ||
            element.closest('form, fieldset')?.querySelector(postalPin.nearby) != null);
        return (
          [own, referenced, ...labels].some((text) => holdsText(text, postal, language === 'it')) ||
          looksProtected(element.value)
        );
      };
      const fields: Array<Record<string, unknown>> = [];
      const held: string[] = [];
      for (const element of Array.from(document.querySelectorAll('input, textarea, select'))) {
        if (!(
          element instanceof HTMLInputElement ||
          element instanceof HTMLTextAreaElement ||
          element instanceof HTMLSelectElement
        ))
          continue;
        const type = element instanceof HTMLInputElement ? element.type : element.localName;
        if (['hidden', 'file', 'submit', 'reset', 'button', 'image'].includes(type)) continue;
        if (isHeld(element)) {
          // Listed so the reader knows it is there: no name, no value, no attribute of it.
          fields.push({
            protected: true,
            state: element.value.length > 0 ? 'filled, value hidden' : 'empty',
          });
          if (element.value.trim()) held.push(element.value.trim());
          continue;
        }
        const label = (
          element.getAttribute('aria-label') ||
          element.labels?.[0]?.textContent ||
          element.getAttribute('name') ||
          element.id ||
          ''
        )
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 80);
        fields.push({
          name: label,
          type,
          value: element.value.slice(0, 500),
          ...(element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(type)
            ? { checked: element.checked }
            : {}),
        });
      }
      let body = (document.body?.innerText ?? '').replace(/\n{3,}/g, '\n\n').trim();
      // A protected value is also page text (a masked field echoed back, a summary): it is removed
      // from the text the same way the content reader removes it.
      for (const value of held) body = body.split(value).join('[Protected field]');
      const text =
        (fields.length ? `Current form state:\n${JSON.stringify(fields)}\n\nPage text:\n` : '') +
        body;
      return { url: location.href, text: text.slice(0, limit), truncated: text.length > limit };
    },
    args: [MAX_PAGE_TEXT_CHARACTERS, createDomElementReader().labelPatterns],
  });
  const result = observed?.result as
    { url?: unknown; text?: unknown; truncated?: unknown } | undefined;
  const documentId = observed?.documentId;
  if (
    !result ||
    result.url !== expectedUrl ||
    typeof result.text !== 'string' ||
    typeof documentId !== 'string' ||
    !documentId ||
    (expectedDocumentId !== undefined && documentId !== expectedDocumentId)
  )
    throw new Error('The page changed while it was being read.');
  return { text: result.text, truncated: result.truncated === true, documentId };
}
