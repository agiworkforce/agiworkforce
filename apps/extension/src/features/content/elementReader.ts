/** The most characters of a control's label that a signature keeps. */
export const ELEMENT_LABEL_MAX_CHARS = 60;

export interface DomAutocompleteRule {
  selector: string;
  questionSelector: string;
  optionSelector: string;
  emptySelector?: string;
  popupSelector?: string;
  selectionSelector?: string;
  selectionLabelKey?: string;
}

export function createDomElementReader(rules: readonly DomAutocompleteRule[] = []) {
  const sensitiveNameTokens = new Set([
    'card',
    'cc',
    'ccnum',
    'cardnumber',
    'cvv',
    'cvc',
    'csc',
    'otp',
    'ssn',
    'password',
    'passwd',
    'pwd',
    'pin',
    'passcode',
    'cvv2',
    'ccv',
    'cid',
    'nin',
    'nif',
    'itin',
    'iban',
    'pan',
    'passport',
  ]);

  // What an agent never types, and what is never read out of a page.
  const sensitiveLabelPhrases =
    /\b(?:social security|social insurance|national insurance number|national id(?:entity)?(?: number| card)?|identity number|id number|passport|driver s licen[cs]e|drivers licen[cs]e|driving licen[cs]e|licen[cs]e number|security code|verification code|one time code|one time password|recovery code|api key|private key|account number|routing number|sort code|swift code|bic code|tax id|card holder|cardholder|card number|credit card|debit card|expiry date|expiration date)\b/u;
  // A date of birth is private to read and share, but the user may ask for it to be typed.
  const birthPhrases = /\b(?:date of birth|birth date|birthday|dob|bday)\b/u;
  // A credential in a plain text field is private to read as well, and may be typed when asked.
  const credentialPhrases =
    /\b(?:secrets?|passphrase|apikey|access key|(?:access|api|auth|bearer|refresh|session) token|seed phrase|recovery phrase|mnemonic|security answer)\b/u;
  const maxAssociatedLabels = 16;

  function isInput(element: Element): element is HTMLInputElement {
    const view = element.ownerDocument.defaultView;
    return Boolean(view && element instanceof view.HTMLInputElement);
  }

  function isTextArea(element: Element): element is HTMLTextAreaElement {
    const view = element.ownerDocument.defaultView;
    return Boolean(view && element instanceof view.HTMLTextAreaElement);
  }

  function isSelect(element: Element): element is HTMLSelectElement {
    const view = element.ownerDocument.defaultView;
    return Boolean(view && element instanceof view.HTMLSelectElement);
  }

  function isEditableText(element: Element): boolean {
    const view = element.ownerDocument.defaultView;
    if (view && element instanceof view.HTMLElement && element.isContentEditable) return true;
    const editable = element.getAttribute('contenteditable');
    return editable === '' || editable === 'true' || editable === 'plaintext-only';
  }

  function isTextEntry(element: Element): boolean {
    if (isTextArea(element) || isSelect(element)) return true;
    if (isInput(element)) return !['submit', 'button', 'reset', 'image'].includes(element.type);
    if (isEditableText(element)) return true;
    return ['textbox', 'searchbox', 'combobox'].includes(element.getAttribute('role') ?? '');
  }

  function hasSensitiveLabel(text: string, forReading: boolean): boolean {
    const words = text
      .replace(/([a-z])([A-Z])/gu, '$1 $2')
      .toLowerCase()
      .replace(/[^a-z0-9]+/gu, ' ');
    return (
      sensitiveLabelPhrases.test(words) ||
      (forReading && (birthPhrases.test(words) || credentialPhrases.test(words))) ||
      words.split(' ').some((token) => sensitiveNameTokens.has(token))
    );
  }

  function isSensitiveField(element: Element, forReading = true): boolean {
    if (isInput(element) && element.type === 'password') return true;
    const autocompleteTokens = (element.getAttribute('autocomplete') ?? '')
      .toLowerCase()
      .split(/\s+/u);
    if (
      autocompleteTokens.some((token) =>
        /^(cc-.+|current-password|new-password|one-time-code)$/u.test(token),
      )
    )
      return true;
    if (forReading && autocompleteTokens.some((token) => /^bday(-.+)?$/u.test(token))) return true;
    const names = ['name', 'id', 'aria-label', 'placeholder', 'data-testid']
      .map((attribute) => element.getAttribute(attribute) ?? '')
      .join(' ');
    if (hasSensitiveLabel(names, forReading)) return true;
    if (!isTextEntry(element)) return false;
    if (hasSensitiveLabel(ariaLabelReferenceText(element), forReading)) return true;
    if (hasSensitiveLabel(element.getAttribute('title') ?? '', forReading)) return true;

    if (isInput(element) || isTextArea(element) || isSelect(element)) {
      const labels = element.labels;
      for (let index = 0; index < Math.min(labels?.length ?? 0, maxAssociatedLabels); index += 1) {
        const label = labels?.[index];
        if (label && hasSensitiveLabel(labelTextWithoutControls(label), forReading)) return true;
      }
      return false;
    }
    const wrappingLabel = element.closest('label');
    return Boolean(
      wrappingLabel && hasSensitiveLabel(labelTextWithoutControls(wrappingLabel), forReading),
    );
  }

  /** A field with nothing that names it: no name, id, label, placeholder or title. */
  function isUnidentified(element: Element): boolean {
    const own = ['name', 'id', 'aria-label', 'placeholder', 'title', 'aria-labelledby']
      .map((attribute) => element.getAttribute(attribute) ?? '')
      .join('')
      .trim();
    if (own) return false;
    if ((isInput(element) || isTextArea(element) || isSelect(element)) && element.labels?.length)
      return false;
    return !element.closest('label');
  }

  /**
   * What the agent must hand to the user instead of typing: every sensitive field except a
   * date of birth and a credential in a plain text field, and a field that cannot be identified on a page that has a password or
   * payment field, where it may well be one.
   */
  function isProtectedToType(element: Element): boolean {
    if (isSensitiveField(element, false)) return true;
    if (!isTextEntry(element) || !isUnidentified(element)) return false;
    return Boolean(
      element.ownerDocument.querySelector(
        'input[type="password"], [autocomplete^="cc-"], [autocomplete="one-time-code"]',
      ),
    );
  }

  /**
   * Text cut to a length without part of an unbroken run of characters at the cut: keys and tokens
   * are taken out of what the model reads later, and half of one is no longer known as one. A web
   * address keeps the parts that are whole.
   */
  function shorten(text: string, maxCharacters: number): string {
    if (text.length <= maxCharacters) return text;
    if (maxCharacters < 1) return '';
    const kept = text.slice(0, maxCharacters - 1);
    const run = /^[!-~]/u.test(text.slice(kept.length)) ? /[!-~]+$/u.exec(kept)?.[0] : undefined;
    if (!run) return `${kept}…`;
    const whole =
      /^https?:\/\/[^/?#@]+(?:[^?#]*[?#](?:.*[?&#])?|\/(?:[^?#]*\/)?)/iu.exec(run)?.[0] ?? '';
    return `${kept.slice(0, kept.length - run.length)}${whole}…`;
  }

  /** A value that is itself a card number (Luhn) or a social security number. */
  function valueLooksProtected(value: string): boolean {
    const digits = value.replace(/[\s-]/gu, '');
    if (/^\d{13,19}$/u.test(digits)) {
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
      if (sum % 10 === 0 && !/^(\d)\1+$/u.test(digits)) return true;
    }
    return /^\d{3}[- ]\d{2}[- ]\d{4}$/u.test(value.trim());
  }

  function ruleFor(element: Element) {
    return rules.find((rule) => element.matches(rule.selector));
  }

  function isAutocomplete(element: Element): boolean {
    return (
      isInput(element) &&
      ['text', 'search'].includes(element.type) &&
      Boolean(
        ruleFor(element) ||
        element.getAttribute('role') === 'combobox' ||
        ['list', 'both'].includes(element.getAttribute('aria-autocomplete') ?? ''),
      )
    );
  }

  function visible(element: Element): boolean {
    const bounds = element.getBoundingClientRect();
    if (bounds.width <= 0 || bounds.height <= 0) return false;
    for (let current: Element | null = element; current;) {
      const style = current.ownerDocument.defaultView?.getComputedStyle(current);
      if (
        !style ||
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.opacity === '0' ||
        current.matches('[hidden], [aria-hidden="true"], [inert]')
      )
        return false;
      const root = current.getRootNode() as Document | ShadowRoot;
      current =
        current.parentElement ??
        ('host' in root ? root.host : (current.ownerDocument.defaultView?.frameElement ?? null));
    }
    return true;
  }

  function autocompleteScopes(element: Element): Element[] {
    if (!isAutocomplete(element)) return [];
    const rule = ruleFor(element);
    if (rule) return element.closest('label') ? [element.closest('label')!] : [];
    const root = element.getRootNode() as Document | ShadowRoot;
    const references = `${element.getAttribute('aria-controls') ?? ''} ${element.getAttribute('aria-owns') ?? ''}`;
    const scopes: Element[] = [];
    const maxControlReferences = 16;
    let inspectedReferences = 0;
    for (const match of references.matchAll(/\S+/gu)) {
      if (inspectedReferences++ >= maxControlReferences) break;
      const scope = root.getElementById(match[0]);
      if (scope && !scopes.includes(scope)) scopes.push(scope);
    }
    return scopes;
  }

  function autocompleteOptions(
    element: Element,
    candidates: readonly Element[],
    limit: number,
  ): Element[] {
    const scopes = autocompleteScopes(element);
    const selector = ruleFor(element)?.optionSelector ?? '[role="option"]';
    const options: Element[] = [];
    if (limit <= 0 || !scopes.length) return options;
    for (const candidate of candidates) {
      if (
        scopes.some((scope) => scope.contains(candidate)) &&
        candidate.matches(selector) &&
        visible(candidate)
      ) {
        options.push(candidate);
        if (options.length >= limit) break;
      }
    }
    return options;
  }

  function isAutocompleteOption(element: Element): boolean {
    return rules.some(
      (rule) =>
        element.matches(rule.optionSelector) &&
        Boolean(element.closest('label')?.querySelector(rule.selector)) &&
        visible(element),
    );
  }

  function autocompleteEmpty(element: Element): boolean {
    const rule = ruleFor(element);
    const empty = rule?.emptySelector
      ? element.closest('label')?.querySelector(rule.emptySelector)
      : null;
    return Boolean(empty && visible(empty));
  }

  function selectionCommitted(element: Element): boolean | undefined {
    const rule = ruleFor(element);
    if (!isAutocomplete(element) || !rule?.selectionSelector || !rule.selectionLabelKey)
      return undefined;
    if (isSensitiveField(element)) return false;
    const matches = element.closest('label')?.querySelectorAll(rule.selectionSelector);
    const selected = matches?.length === 1 ? matches[0] : null;
    if (!selected || !isInput(selected) || selected.type !== 'hidden') return false;
    const view = element.ownerDocument.defaultView!;
    if (rule.popupSelector) {
      const popups = element.closest('label')?.querySelectorAll(rule.popupSelector);
      if (popups?.length !== 1 || view.getComputedStyle(popups[0]!).display !== 'none')
        return false;
    }
    const getter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.get;
    if (!getter) return false;
    try {
      const data: unknown = JSON.parse(getter.call(selected));
      if (
        !data ||
        typeof data !== 'object' ||
        !Object.prototype.hasOwnProperty.call(data, rule.selectionLabelKey)
      )
        return false;
      const name = (data as Record<string, unknown>)[rule.selectionLabelKey];
      const value: unknown = getter.call(element);
      return (
        typeof name === 'string' &&
        typeof value === 'string' &&
        value.trim().length > 0 &&
        name.trim() === value.trim()
      );
    } catch {
      return false;
    }
  }

  function selectedLabel(element: Element, maxCharacters: number): string | undefined {
    if (maxCharacters < 1) return undefined;
    if (selectionCommitted(element) !== true) return undefined;
    const view = element.ownerDocument.defaultView!;
    const getter = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'value')?.get;
    const value: unknown = getter?.call(element);
    if (typeof value !== 'string') return undefined;
    return shorten(value, maxCharacters);
  }

  function ariaLabelReferenceText(element: Element): string {
    const root = element.getRootNode() as Document | ShadowRoot;
    const references = element.getAttribute('aria-labelledby') ?? '';
    const texts: string[] = [];
    let inspected = 0;
    for (const match of references.matchAll(/\S+/gu)) {
      if (inspected++ >= maxAssociatedLabels) break;
      const id = match[0];
      const label =
        (typeof root.getElementById === 'function' ? root.getElementById(id) : null) ??
        element.ownerDocument.getElementById(id);
      if (label && label !== element && !label.contains(element)) {
        texts.push(label.textContent ?? '');
      }
    }
    return texts.join(' ');
  }

  function formLabelText(label: Element, element: Element): string {
    const questionSelector = ruleFor(element)?.questionSelector;
    const question = questionSelector ? label.querySelector(questionSelector) : null;
    if (question && !question.contains(element) && question.textContent?.trim())
      return question.textContent.trim();
    return labelTextWithoutControls(label);
  }

  function labelTextWithoutControls(label: Element): string {
    const clone = label.cloneNode(true) as Element;
    clone
      .querySelectorAll('input, textarea, select, [contenteditable], [role="textbox"]')
      .forEach((field) => field.remove());
    return clone.textContent ?? '';
  }

  function labelFor(element: Element): string {
    const aria = element.getAttribute('aria-label');
    if (aria) return aria;
    const referencedLabel = ariaLabelReferenceText(element);
    if (referencedLabel.trim()) return referencedLabel;
    if (isInput(element) || isTextArea(element) || isSelect(element)) {
      const label = element.labels?.[0];
      const text = label ? formLabelText(label, element) : '';
      if (text.trim()) return text;
    }
    const title = element.getAttribute('title');
    if (title) return title;
    if (isTextEntry(element))
      return element.getAttribute('placeholder') ?? element.getAttribute('name') ?? '';
    if (isInput(element)) return element.value || element.getAttribute('alt') || '';
    return element.textContent ?? '';
  }

  function fieldValue(
    element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  ): string | boolean {
    return isInput(element) && ['checkbox', 'radio'].includes(element.type)
      ? element.checked
      : element.value;
  }

  /**
   * What a text control holds right now, for the model's next step: its live value (the property, not
   * the attribute) for an ordinary field, and only whether it is filled for one that is withheld (a
   * password, a card, a code, a date of birth, or a value that is itself a card or an identity number).
   * A withheld field that has text reads as "filled, value hidden", never as empty.
   */
  function valueReport(
    element: Element,
    maxCharacters: number,
  ): { value?: string; state?: 'filled, value hidden' | 'empty' } | null {
    if (!(isInput(element) || isTextArea(element) || isSelect(element))) return null;
    if (
      isInput(element) &&
      ['submit', 'button', 'reset', 'image', 'file', 'hidden', 'checkbox', 'radio'].includes(
        element.type,
      )
    )
      return null;
    const view = element.ownerDocument.defaultView;
    const getter = view
      ? Object.getOwnPropertyDescriptor(
          isInput(element)
            ? view.HTMLInputElement.prototype
            : isTextArea(element)
              ? view.HTMLTextAreaElement.prototype
              : view.HTMLSelectElement.prototype,
          'value',
        )?.get
      : undefined;
    const raw = String(getter ? getter.call(element) : element.value);
    if (isSensitiveField(element) || valueLooksProtected(raw))
      return { state: raw.length > 0 ? 'filled, value hidden' : 'empty' };
    return { value: shorten(raw, maxCharacters) };
  }

  function controlState(element: Element) {
    const stateNames = [
      'checked',
      'selected',
      'expanded',
      'pressed',
      'disabled',
      'required',
      'readonly',
    ] as const;
    const state: Partial<Record<(typeof stateNames)[number], boolean | 'mixed'>> & {
      selectionCommitted?: boolean;
    } = {};
    if (isInput(element) && ['checkbox', 'radio'].includes(element.type)) {
      state.checked = element.indeterminate ? 'mixed' : element.checked;
    }
    if (element.matches(':disabled')) state.disabled = true;
    if (isInput(element) || isTextArea(element) || isSelect(element)) {
      if (element.required) state.required = true;
      if ('readOnly' in element && element.readOnly) state.readonly = true;
    }
    for (const name of stateNames) {
      const value = element.getAttribute(`aria-${name}`);
      if (
        state[name] === undefined &&
        (value === 'true' || value === 'false' || (name === 'checked' && value === 'mixed'))
      ) {
        state[name] = value === 'mixed' ? 'mixed' : value === 'true';
      }
    }
    const committed = selectionCommitted(element);
    if (committed !== undefined) state.selectionCommitted = committed;
    return state;
  }

  function signatureFor(element: Element, maxLabelCharacters: number): string {
    const originalLabel =
      element.getAttribute('aria-label') ||
      element.getAttribute('title') ||
      element.textContent ||
      (element.localName === 'input' &&
      /^(submit|button|image)$/i.test(element.getAttribute('type') || '')
        ? element.getAttribute('value') || element.getAttribute('alt') || ''
        : '');
    const clean = (text: string): string =>
      text.replace(/\s+/g, ' ').trim().slice(0, maxLabelCharacters);
    const original = clean(originalLabel);
    const named = clean(labelFor(element));
    // What the control shows is kept apart from what it is named for assistive technology: an
    // aria-label or a title takes the place of the words on a button, so a "Pay now" button can be
    // named "Close". The shown words are an extra part, added only when they are not already there,
    // and every check that reads a label reads all of them.
    const shown = clean(
      isInput(element)
        ? /^(submit|button|image|reset)$/i.test(element.getAttribute('type') || '')
          ? element.getAttribute('value') || element.getAttribute('alt') || ''
          : ''
        : (element.textContent ?? ''),
    );
    const parts = [
      element.localName,
      element.getAttribute('role') || '',
      element.getAttribute('type') || '',
      element.getAttribute('name') || '',
      original,
      named,
    ];
    if (shown && shown !== original && shown !== named) parts.push(shown);
    return parts.join('|');
  }

  return {
    labelFor,
    isEditableText,
    fieldValue,
    controlState,
    signatureFor,
    isAutocomplete,
    autocompleteScopes,
    autocompleteOptions,
    isAutocompleteOption,
    autocompleteEmpty,
    selectionCommitted,
    selectedLabel,
    isSensitiveField,
    isProtectedToType,
    valueLooksProtected,
    valueReport,
    shorten,
  };
}

/** The same shortening for text that reaches the worker whole and is cut there. */
export const { shorten: shortenPageText } = createDomElementReader();
