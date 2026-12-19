import { approvalRequirement } from '../computer-use/approvalPolicy';
import { asksInAutoMode } from '../computer-use/crucialActions';
import { sanitizePageText } from '../../background/policy';
import { createDomElementReader } from './elementReader';
import {
  fillPageFields,
  findPageElements,
  isProtectedToType,
  valueLooksProtected,
  pageElementSignature,
  MAX_FILL_FIELDS,
  MAX_ELEMENT_NAME_CHARS,
  nativeFieldValue,
  isAutocompleteField,
} from './pageElements';

export interface BoundFormField {
  key: string;
  selector: string;
  value: string | boolean;
  element: Element | null;
  signature: string;
  observedValue?: string | boolean;
  selectionRequired?: boolean;
}

function retained(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string | boolean,
): boolean {
  if (typeof value === 'boolean')
    return element instanceof HTMLInputElement && element.checked === value;
  if (element instanceof HTMLSelectElement)
    return (
      element.value.toLowerCase() === value.trim().toLowerCase() ||
      element.selectedOptions[0]?.textContent?.trim().toLowerCase() === value.trim().toLowerCase()
    );
  return element.value === value;
}

function refusal(
  field: BoundFormField,
  expectedUrl: string,
  replaceExisting: boolean,
  confirmedIdentifiers: ReadonlySet<string>,
): string | null {
  const element = field.element;
  if (!(
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
  ))
    return 'No ordinary form field matched.';
  const matches = document.querySelectorAll(field.selector);
  if (
    matches.length !== 1 ||
    matches[0] !== element ||
    !element.isConnected ||
    pageElementSignature(element) !== field.signature
  )
    return 'The field changed since it was read. Read the page again.';
  if (
    isProtectedToType(element) ||
    (typeof field.value === 'string' && valueLooksProtected(field.value))
  )
    return 'This is a protected field; fill it in yourself.';
  if (typeof field.value === 'string' && sanitizePageText(field.value) !== field.value)
    return 'This answer contains protected data; separate approval is required.';
  if (
    field.observedValue !== undefined &&
    nativeFieldValue(element) !== field.observedValue &&
    !retained(element, field.value)
  )
    return 'The answer changed since the page was read. Read it again.';
  if (
    element instanceof HTMLInputElement &&
    ['hidden', 'file', 'password', 'submit', 'reset', 'button', 'image'].includes(element.type)
  )
    return 'This control is not filled by a form batch.';
  const toggle =
    element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type);
  if (
    toggle !== (typeof field.value === 'boolean') ||
    (element instanceof HTMLSelectElement && element.multiple)
  )
    return 'Use a boolean for a checkbox or radio, and text for ordinary fields.';
  // The content script cannot know that the user approved a sensitive site. The panel confirms the
  // identifier only after that approval, so for the fields it confirmed the site rule is met and
  // the sign-in rule, which the confirmation answers, is what remains.
  const requirement = approvalRequirement({
    toolName: toggle ? 'click' : 'type',
    args: { text: String(field.value) },
    pageUrl: expectedUrl,
    targetSignature: field.signature,
    sensitiveSiteApproved: confirmedIdentifiers.has(field.selector),
  });
  // Typing the sign-in identifier (a username or an email, never a password or a code, which were
  // refused above) is the one step the user confirms in the panel before the batch is sent.
  const confirmedIdentifier =
    requirement.reason === 'authentication' && confirmedIdentifiers.has(field.selector);
  if (asksInAutoMode(requirement) && !confirmedIdentifier)
    return requirement.reason === 'authentication'
      ? 'This is a sign-in field. It was not typed because the user had not confirmed it.'
      : 'This field requires separate approval.';
  if (!replaceExisting && !retained(element, field.value)) {
    const answered = toggle
      ? element.checked ||
        (element.type === 'radio' &&
          !!element.name &&
          Array.from(document.querySelectorAll('input[type="radio"]')).some(
            (other) =>
              other instanceof HTMLInputElement &&
              other.name === element.name &&
              other.form === element.form &&
              other.checked,
          ))
      : element.value.trim() !== '';
    if (answered) return 'The field already contains a different answer.';
  }
  if (field.selectionRequired || isAutocompleteField(element))
    return 'This autocomplete needs a browser search and an option selection; pasted text alone is not a verified selection.';
  return null;
}

const valueReader = createDomElementReader();

/** The label the page shows for a field, from its signature. */
function fieldLabel(field: BoundFormField): string {
  return sanitizePageText(field.signature.split('|').slice(4).join(' ').trim() || field.key).slice(
    0,
    MAX_ELEMENT_NAME_CHARS,
  );
}

/** What a field holds now: its live value, or only that it is filled when it is withheld. */
function fieldHolds(
  element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): string | null {
  if (element instanceof HTMLInputElement && ['checkbox', 'radio'].includes(element.type))
    return element.checked ? 'checked' : 'unchecked';
  const report = valueReader.valueReport(element, 120);
  if (!report) return null;
  if (report.state) return report.state;
  const value =
    element instanceof HTMLSelectElement
      ? (element.selectedOptions[0]?.textContent ?? '').trim().slice(0, MAX_ELEMENT_NAME_CHARS)
      : (report.value ?? '');
  return value ? `holds "${sanitizePageText(value)}"` : 'empty';
}

export async function fillNativeFormBatch(
  fields: readonly BoundFormField[],
  expectedUrl: string,
  replaceExisting = false,
  options: { confirmedIdentifiers?: readonly string[] } = {},
) {
  if (fields.length > MAX_FILL_FIELDS) throw new Error('The form plan exceeds the batch limit.');
  if (location.href !== expectedUrl) throw new Error('The form page changed before filling.');
  const startedAt = performance.now();
  const results: Array<{
    key: string;
    selector: string;
    status: string;
    reason?: string;
    verifiedValue?: string | boolean;
    label?: string;
    now?: string;
  }> = [];
  for (const field of fields) {
    if (location.href !== expectedUrl) throw new Error('The form page changed during filling.');
    let reason: string | null;
    try {
      reason = refusal(
        field,
        expectedUrl,
        replaceExisting,
        new Set(options.confirmedIdentifiers ?? []),
      );
    } catch {
      reason = 'The field selector is invalid.';
    }
    if (reason) {
      results.push({
        key: field.key,
        selector: field.selector,
        status: 'skipped',
        reason,
        label: fieldLabel(field),
      });
      continue;
    }
    const outcome = fillPageFields([
      { selector: field.selector, value: String(field.value), expectedSignature: field.signature },
    ]);
    results.push({
      key: field.key,
      selector: field.selector,
      status: outcome.filled.length ? 'filled' : 'failed',
      label: fieldLabel(field),
      ...(outcome.failed[0] ? { reason: outcome.failed[0].reason } : {}),
    });
  }
  const focused = document.activeElement;
  if (
    focused instanceof HTMLElement &&
    fields.some((field, index) => field.element === focused && results[index]?.status === 'filled')
  )
    HTMLElement.prototype.blur.call(focused);
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  if (location.href !== expectedUrl) throw new Error('The form page changed during verification.');
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index]!;
    if (result.status !== 'filled') continue;
    const field = fields[index]!;
    const element = field.element as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
    if (
      !element.isConnected ||
      document.querySelector(field.selector) !== element ||
      pageElementSignature(element) !== field.signature ||
      !retained(element, field.value)
    ) {
      result.status = 'failed';
      result.reason = 'The field did not retain the requested answer.';
    } else if (!element.validity.valid) {
      // The field holds exactly what was asked, but the page calls the value invalid (a user name
      // typed into an email-type field). It is not a verified fill, and it is not a field that did not
      // stick either: the reason says what is there, so the value is not typed a second time.
      result.status = 'failed';
      result.reason = `The field holds the requested value, but the page marks it as not valid (${sanitizePageText(element.validationMessage || 'wrong format')}). It was not typed again.`;
    } else {
      const value =
        element instanceof HTMLSelectElement
          ? (element.selectedOptions[0]?.textContent ?? '').trim().slice(0, MAX_ELEMENT_NAME_CHARS)
          : nativeFieldValue(element);
      result.verifiedValue = typeof value === 'string' ? sanitizePageText(value) : value;
    }
  }
  // What each field holds now, said the way a person would, so a filled field is never read as
  // empty and the model has no reason to type it again. A withheld field says only that it is filled.
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index]!;
    // A field the snapshot withheld has no bound element: it is looked up by the selector the plan
    // named, only to say whether it is filled.
    let element: Element | null = fields[index]!.element;
    if (!element) {
      try {
        element = document.querySelector(fields[index]!.selector);
      } catch {
        element = null;
      }
    }
    if (
      !(
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement
      ) ||
      !element.isConnected
    )
      continue;
    const held = fieldHolds(element);
    if (held) result.now = held;
  }
  const filled = results.filter((field) => field.status === 'filled');
  const left = results.filter((field) => field.status !== 'filled');
  const summary = [
    `${filled.length} of ${results.length} fields filled.`,
    ...results
      .filter((field) => field.now)
      .map((field) => `${field.label ?? field.key} now ${field.now}.`),
    ...left.map((field) =>
      field.reason?.startsWith('The field holds')
        ? `${field.label ?? field.key}: ${field.reason}`
        : `${field.label ?? field.key} was not filled${field.reason ? `: ${field.reason}` : ''}`,
    ),
  ].join(' ');
  return {
    success: true,
    verified: results.length > 0 && results.every((field) => field.status === 'filled'),
    filledCount: filled.length,
    summary,
    fields: results,
    fieldContext: findPageElements(),
    submitted: false,
    elapsedMs: Math.round(performance.now() - startedAt),
  };
}

/**
 * What the user is asked about before a sign-in form is filled: each field of the plan by the label
 * the page shows for it, and whether it is a sign-in identifier (a username or an email) that one
 * confirmation can unlock. A password, a code, a card, an identity number or a date of birth is
 * protected before anything else and is never an identifier, so no confirmation reaches it.
 */
export function describeFormField(
  field: BoundFormField,
  expectedUrl: string,
): {
  key: string;
  label: string;
  identifier: boolean;
  signature: string;
  value: string;
} {
  const element = field.element;
  const label = (field.signature.split('|').slice(4).join('|') || field.key).trim().slice(0, 80);
  if (
    !(
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement
    ) ||
    isProtectedToType(element) ||
    (typeof field.value === 'string' && valueLooksProtected(field.value))
  )
    return { key: field.key, label, identifier: false, signature: field.signature, value: '' };
  // Described only once the panel holds the site's approval, so the site rule is already met.
  const requirement = approvalRequirement({
    toolName: 'type',
    args: { text: String(field.value) },
    pageUrl: expectedUrl,
    targetSignature: field.signature,
    sensitiveSiteApproved: true,
  });
  return {
    key: field.key,
    label,
    identifier: requirement.reason === 'authentication',
    signature: field.signature,
    value: String(field.value),
  };
}
