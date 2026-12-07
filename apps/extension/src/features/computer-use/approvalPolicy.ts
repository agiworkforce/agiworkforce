import { BROWSER_TOOL_DEFINITIONS, isTaskTabAction } from './browserToolDefinitions';

export type SensitiveSiteClass = 'banking' | 'health' | 'identity_provider' | 'password_manager';

export type AlwaysAskReason =
  | 'download'
  | 'upload'
  | 'sensitive_input'
  | 'unidentified_input'
  | 'sensitive_site'
  | 'authorization'
  | 'authentication'
  | 'payment'
  | 'publish'
  | 'selection'
  | 'history_navigation'
  | 'reload'
  | 'tab_management'
  | 'window_resize'
  | 'site_tool'
  | 'permission_change'
  | 'purchase'
  | 'terms';

export interface ActionApprovalRequirement {
  readonly alwaysAsk: boolean;
  readonly reason?: AlwaysAskReason;
  readonly siteClass?: SensitiveSiteClass;
}

/** What a click or Enter on the target would open, download or submit, read before approval. */
export interface ActionActivation {
  readonly url: string | null;
  readonly kind: 'navigation' | 'download' | 'none';
  readonly method: string | null;
  /** The activation submits a form, by its submit button or Enter in one of its fields. */
  readonly submitsForm: boolean;
}

export interface ActionApprovalInput {
  readonly toolName: string;
  readonly args: Record<string, unknown>;
  readonly pageUrl: string | null;
  readonly targetSignature?: string | null;
  readonly sourceSignature?: string | null;
  readonly destinationSignature?: string | null;
  readonly tabPlan?: { readonly targetUrl: string } | null;
  readonly historyTarget?: { readonly url: string } | null;
  readonly navigationUrl?: string | null;
  readonly activation?: ActionActivation | null;
}

const SENSITIVE_HOSTS: Readonly<Record<SensitiveSiteClass, readonly string[]>> = {
  banking: [
    'chase.com',
    'bankofamerica.com',
    'wellsfargo.com',
    'citi.com',
    'citibank.com',
    'capitalone.com',
    'usbank.com',
    'pnc.com',
    'truist.com',
    'schwab.com',
    'fidelity.com',
    'vanguard.com',
    'robinhood.com',
    'etrade.com',
    'americanexpress.com',
    'discover.com',
    'ally.com',
    'sofi.com',
    'chime.com',
    'paypal.com',
    'venmo.com',
    'cash.app',
    'zellepay.com',
    'wise.com',
    'revolut.com',
    'monzo.com',
    'hsbc.com',
    'barclays.co.uk',
    'lloydsbank.com',
    'natwest.com',
    'santander.com',
    'coinbase.com',
    'kraken.com',
    'binance.com',
    'gemini.com',
  ],
  health: [
    'mychart.com',
    'mychart.org',
    'kp.org',
    'healthcare.gov',
    'medicare.gov',
    'labcorp.com',
    'questdiagnostics.com',
    'zocdoc.com',
    'teladoc.com',
    'onemedical.com',
    'followmyhealth.com',
    'patientportal.com',
    'nhs.uk',
    'anthem.com',
    'aetna.com',
    'cigna.com',
    'uhc.com',
    'myuhc.com',
    'humana.com',
    'bcbs.com',
  ],
  identity_provider: [
    'accounts.google.com',
    'login.microsoftonline.com',
    'login.live.com',
    'account.live.com',
    'appleid.apple.com',
    'account.apple.com',
    'idmsa.apple.com',
    'okta.com',
    'oktapreview.com',
    'auth0.com',
    'onelogin.com',
    'duosecurity.com',
    'pingidentity.com',
    'jumpcloud.com',
    'login.gov',
    'id.me',
    'clerk.accounts.dev',
  ],
  password_manager: [
    '1password.com',
    '1password.eu',
    '1password.ca',
    'bitwarden.com',
    'bitwarden.eu',
    'lastpass.com',
    'dashlane.com',
    'keepersecurity.com',
    'nordpass.com',
    'roboform.com',
    'pass.proton.me',
  ],
};

const SENSITIVE_HOST_LABELS: ReadonlyArray<readonly [RegExp, SensitiveSiteClass]> = [
  [/(^|[.-])(bank|banking|creditunion|onlinebanking)([.-]|$)/, 'banking'],
  [/(^|[.-])(mychart|patientportal)([.-]|$)/, 'health'],
  [/(^|\.)(sso|login|signin|auth|idp|adfs)\./, 'identity_provider'],
  [/(^|\.)vault\./, 'password_manager'],
];

const READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
  'read_console',
  'read_network',
  'ask_user_to_take_over',
]);

const PAGE_READING_TOOLS: ReadonlySet<string> = new Set([
  ...READ_ONLY_TOOLS,
  'screenshot',
  'scroll',
  'read_dom',
  'find',
  'list_tabs',
  'discover_site_tools',
]);

// A control whose own words complete an order. English first, then the store
// languages most checkout pages ship in. Latin-script phrases keep word
// boundaries; CJK has none, so those phrases match anywhere in the label.
// "Completing" phrases name the end of a checkout; "buying" phrases and a
// leading pay or buy name the start of one, so a link, whose text is often a
// product or a page name, is held only to the first kind.
const PURCHASE_COMPLETING_LABEL =
  /\b(place (your |my )?order|complete (your |my )?(purchase|order|payment|checkout|booking)|confirm (and pay|your order|order|purchase|payment|booking)|pay now|submit (order|payment)|subscribe and pay|start (your |my )?(paid )?(subscription|membership)|send money|transfer (money|funds)|authori[sz]e payment|approve payment)\b/i;

const PURCHASE_BUYING_LABEL = /\b(order now|buy (it )?now)\b|^\s*(pay|purchase|buy|donate)\b/i;

const PURCHASE_COMPLETING_INTERNATIONAL = new RegExp(
  [
    // Spanish
    String.raw`\b(realizar (el |tu |mi )?(pedido|pago|compra)|hacer (el |tu |mi )?pedido|finalizar (la |tu |mi )?(compra|pedido)|completar (la |tu |mi )?(compra|pedido|pago)|confirmar (el |tu |mi |la )?(pedido|pago|compra)|enviar dinero|transferir dinero)\b`,
    // French
    String.raw`\b(passer (la |votre |ma )?commande|finaliser (la |votre |ma )?(commande|achat)|confirmer (la |votre |ma )?(commande|paiement|achat)|valider (la |votre |ma )?(commande|paiement|achat)|envoyer de l'argent)\b`,
    // German
    String.raw`\b((kostenpflichtig|zahlungspflichtig) bestellen|bestellung (abschlie(ß|ss)en|aufgeben|absenden)|kauf abschlie(ß|ss)en|zahlung best(ä|ae)tigen|geld senden)`,
    // Italian
    String.raw`\b(conferma (l'|il |la )?(ordine|pagamento|acquisto)|completa (l'|il |la )?(ordine|acquisto|pagamento)|effettua (l'|il )?(ordine|pagamento)|invia denaro)\b`,
    // Portuguese
    String.raw`\b(finalizar (a |o |minha |meu )?(compra|pedido)|fazer (o |meu )?pedido|confirmar (o |a |meu |minha )?(pedido|pagamento|compra)|enviar dinheiro)\b`,
    // Dutch
    String.raw`\b(bestelling (plaatsen|afronden|bevestigen)|bestellen en betalen|betaling bevestigen)\b`,
    // Japanese, Chinese, Korean
    '注文を確定|注文確定|購入を確定|お支払いを確定|支払いを確定|提交订单|提交訂單|确认支付|確認支付|确认订单|確認訂單|确认付款|確認付款|주문 완료',
  ].join('|'),
  'i',
);

const PURCHASE_BUYING_INTERNATIONAL = new RegExp(
  [
    String.raw`\b(pagar ahora|comprar ahora|pedir ahora|payer maintenant|acheter maintenant|commander maintenant|jetzt (kaufen|bezahlen|bestellen)|acquista ora|compra ora|paga ora|comprar agora|pagar agora|nu (kopen|betalen|bestellen))`,
    '注文する|購入する|今すぐ購入|今すぐ支払|支払う|立即购买|立即購買|立即支付|去支付|立即付款|결제하기|주문하기|구매하기|바로 구매',
  ].join('|'),
  'i',
);

// What a store names its submit button in markup, not on screen: the control's
// name attribute survives translation and a text-free icon button.
const PURCHASE_CONTROL_NAME =
  /\b(place order|place your order|complete (purchase|order|checkout)|confirm (order|purchase|payment)|buy now|pay now|submit (order|payment))(?![a-z])/i;

const MAX_LINK_CONTROL_LABEL = 40;

const CHECKOUT_PATH =
  /\/(checkout|check-out|payment|payments|pay|purchase|billing|order[-_]?(review|confirm\w*|summary)|buy)(\/|$|\.|\?)/i;
const CHECKOUT_HOST = /^(checkout|pay|payments|buy|secure-checkout)\./i;

export const PURCHASE_REFUSAL =
  'Not done: this completes a purchase or payment, which the browser agent never does itself. Call ask_user_to_take_over so the user can check the amount and finish it.';

export const PROTECTED_FIELD_REFUSAL =
  'This is a password, payment or one-time code field; the user has to fill it in themselves.';

export const PAIRED_PURCHASE_REFUSAL =
  'Not done: this completes a purchase or payment, which the extension never does for another app. The user has to check the amount and finish it in the browser.';

export function readsWithoutActing(toolName: string, siteToolEffect?: 'read' | 'write'): boolean {
  return siteToolEffect === undefined
    ? PAGE_READING_TOOLS.has(toolName)
    : siteToolEffect === 'read';
}

const FILE_INPUT_SELECTOR = /type\s*=\s*["']?file\b/i;

const SENSITIVE_FIELD_LABEL =
  /\b(password|secret|api[-_ ]?key|token|private[-_ ]?key|recovery[-_ ]?code|card ?number|credit ?card|cc-?number|cvv|cvc|security code|expir\w*|ssn|social security|routing|account ?number|iban|swift|tax ?id|passport|date[-_ ]?of[-_ ]?birth|dob|one[- ]time|otp|passcode|verification code|2fa|mfa|pin)\b/i;

const AUTHENTICATION_CONTROL =
  /\b(sign[-_ ]?in|log[-_ ]?in|authenticate|enter password|verify identity)\b/i;
const AUTHORIZATION_CONTROL = /\b(authorize|grant access|allow access|connect account)\b/i;
const TERMS_CONTROL =
  /\b(i agree|i accept|agree (to|and continue)|accept (the |all )?(terms|conditions|agreement|policy|policies))\b/i;
const PAYMENT_CONTROL =
  /\b(pay|payment|purchase|buy|checkout|place order|confirm order|transfer|withdraw|send money)\b/i;
const PUBLISH_CONTROL = /\b(publish|post|send|submit|delete|remove permanently)\b/i;
const PERMISSION_CONTROL =
  /\b(permission|access rights|api[-_ ]?keys|access[-_ ]?tokens|sharing|share|grant|revoke|invite|member role)\b/i;
const AUTHENTICATION_PATH =
  /\/(login|log[-_]?in|signin|sign[-_]?in|authenticate|authentication|reset[-_]?password|verify[-_]?identity)\b/i;

const PERMISSION_PATH =
  /\/(settings|account|security|myaccount|admin)\b.*\b(permissions?|connected[-_ ]?apps|connections|applications|authorized[-_]?(apps|applications)|third[-_]party|oauth|api[-_]?keys|tokens|sharing|roles|members)\b/i;

function hostMatches(host: string, entry: string): boolean {
  return host === entry || host.endsWith(`.${entry}`);
}

function parseUrl(url: string | null | undefined): URL | null {
  if (typeof url !== 'string' || url.length === 0) return null;
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

export function classifySensitiveSite(url: string | null | undefined): SensitiveSiteClass | null {
  const parsed = parseUrl(url);
  if (!parsed || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) return null;
  const host = parsed.hostname.toLowerCase();
  for (const [siteClass, hosts] of Object.entries(SENSITIVE_HOSTS) as Array<
    [SensitiveSiteClass, readonly string[]]
  >) {
    if (hosts.some((entry) => hostMatches(host, entry))) return siteClass;
  }
  for (const [pattern, siteClass] of SENSITIVE_HOST_LABELS) {
    if (pattern.test(host)) return siteClass;
  }
  return null;
}

export function isAuthorizationRequest(url: string | null | undefined): boolean {
  const parsed = parseUrl(url);
  if (!parsed) return false;
  const params = parsed.searchParams;
  if (params.has('client_id') && (params.has('response_type') || params.has('redirect_uri'))) {
    return true;
  }
  return /\/(oauth2?|openid-connect|saml2?)\/(authorize|auth|consent|sso)\b/i.test(parsed.pathname);
}

export function isPermissionChangePage(url: string | null | undefined): boolean {
  const parsed = parseUrl(url);
  return parsed ? PERMISSION_PATH.test(parsed.pathname) : false;
}

interface SignatureParts {
  tag: string;
  role: string;
  type: string;
  name: string;
  label: string;
}

function parseSignature(signature: string | null | undefined): SignatureParts | null {
  if (typeof signature !== 'string' || signature.length === 0) return null;
  const parts = signature.split('|');
  if (parts.length < 5) return null;
  const [tag = '', role = '', type = '', name = '', ...rest] = parts;
  if (!/^[a-z][a-z0-9-]*$/i.test(tag)) return null;
  return {
    tag: tag.toLowerCase(),
    role: role.toLowerCase(),
    type: type.toLowerCase(),
    name,
    label: rest.join('|'),
  };
}

function isButtonLike(target: SignatureParts): boolean {
  if (target.tag === 'button' || target.role === 'button') return true;
  return target.tag === 'input' && ['submit', 'button', 'image'].includes(target.type);
}

/** A link styled as a button submits an order as well as a real button does. */
function isActivatable(target: SignatureParts): boolean {
  return isButtonLike(target) || target.tag === 'a' || ['link', 'menuitem'].includes(target.role);
}

function completesPurchase(target: SignatureParts | null): boolean {
  if (target === null || !isActivatable(target)) return false;
  const nameMatches = PURCHASE_CONTROL_NAME.test(targetLabel(target));
  if (isButtonLike(target)) {
    return (
      nameMatches ||
      PURCHASE_COMPLETING_LABEL.test(target.label) ||
      PURCHASE_BUYING_LABEL.test(target.label) ||
      PURCHASE_COMPLETING_INTERNATIONAL.test(target.label) ||
      PURCHASE_BUYING_INTERNATIONAL.test(target.label)
    );
  }
  // A link's text can be a whole product card, and "Buy iPhone" or "Pay bills"
  // names a page, so a link is held only to the words that end a checkout.
  const own = target.label.split('|')[0] ?? '';
  if (own.length > MAX_LINK_CONTROL_LABEL) return false;
  return (
    nameMatches ||
    PURCHASE_COMPLETING_LABEL.test(target.label) ||
    PURCHASE_COMPLETING_INTERNATIONAL.test(target.label)
  );
}

function isCheckoutPage(url: string | null | undefined): boolean {
  const parsed = parseUrl(url);
  if (!parsed || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) return false;
  return CHECKOUT_PATH.test(`${parsed.pathname}?`) || CHECKOUT_HOST.test(parsed.hostname);
}

/** A control the page marks as its form submit, whatever it is called. */
function isSubmitControl(target: SignatureParts | null): boolean {
  return (
    target !== null &&
    (target.type === 'submit' ||
      (target.tag === 'input' && target.type === 'image') ||
      target.role === 'submit')
  );
}

function pressesSpace(input: ActionApprovalInput): boolean {
  const key = input.args['key'];
  return typeof key === 'string' && /^(space|spacebar| )$/i.test(key);
}

function pressesEnter(input: ActionApprovalInput): boolean {
  const key = input.args['key'];
  return typeof key === 'string' && /^(enter|return|numpadenter)$/i.test(key.trim());
}

function targetsFileInput(input: ActionApprovalInput, target: SignatureParts | null): boolean {
  if (target?.tag === 'input' && target.type === 'file') return true;
  const selector = input.args['selector'];
  return typeof selector === 'string' && FILE_INPUT_SELECTOR.test(selector);
}

function targetsSensitiveField(target: SignatureParts | null): boolean {
  if (!target) return false;
  if (target.type === 'password') return true;
  return SENSITIVE_FIELD_LABEL.test(targetLabel(target));
}

function targetLabel(target: SignatureParts): string {
  return `${target.name} ${target.label}`
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ');
}

function isActivationControl(target: SignatureParts): boolean {
  return (
    isButtonLike(target) || target.tag === 'a' || target.tag === 'area' || target.role === 'link'
  );
}

const SEARCH_FIELD_LABEL = /\bsearch\b/i;

// A label only identifies a single-line input: a composer can sit in a
// channel or thread whose name says search.
function isSearchField(target: SignatureParts): boolean {
  return (
    target.type === 'search' ||
    target.role === 'searchbox' ||
    (target.tag === 'input' && SEARCH_FIELD_LABEL.test(targetLabel(target)))
  );
}

const LINE_BREAK = /[\r\n]/;

// Enter, or a line break typed into an editor, is how most composers send.
// Only in a native text area is a line break plain text.
function sendsByKeyboard(input: ActionApprovalInput, target: SignatureParts | null): boolean {
  if (!target) return false;
  const text = input.args['text'];
  const breaksLine =
    input.toolName === 'type' &&
    typeof text === 'string' &&
    LINE_BREAK.test(text) &&
    target.tag !== 'textarea';
  if (!breaksLine && !(input.toolName === 'press_key' && input.args['key'] === 'Enter'))
    return false;
  return !isActivationControl(target) && !isSearchField(target);
}

function destinationUrls(input: ActionApprovalInput): string[] {
  const urls: Array<string | null | undefined> = [];
  const requested = typeof input.args['url'] === 'string' ? input.args['url'] : null;
  switch (input.toolName) {
    case 'navigate':
      urls.push(requested);
      break;
    case 'open_tab':
      urls.push(input.tabPlan?.targetUrl ?? resolveAgainst(requested, input.pageUrl));
      break;
    case 'switch_tab':
      urls.push(input.tabPlan?.targetUrl);
      break;
    case 'go_back':
    case 'go_forward':
      urls.push(input.historyTarget?.url);
      break;
    case 'reload':
      urls.push(input.navigationUrl ?? input.pageUrl);
      break;
  }
  return urls.filter((url): url is string => typeof url === 'string' && url.length > 0);
}

const ACTIVATING_KEYS: ReadonlySet<unknown> = new Set(['Enter', 'Space', ' ']);

function activationUrl(input: ActionApprovalInput): string | null {
  const activates =
    input.toolName === 'click' ||
    (input.toolName === 'press_key' && ACTIVATING_KEYS.has(input.args['key']));
  return activates && input.activation?.kind === 'navigation' ? input.activation.url : null;
}

function resolveAgainst(url: string | null, base: string | null): string | null {
  if (url === null) return null;
  try {
    return new URL(url, base ?? undefined).href;
  } catch {
    return url;
  }
}

function destinationRequirement(url: string): ActionApprovalRequirement | null {
  const siteClass = classifySensitiveSite(url);
  if (siteClass) return { alwaysAsk: true, reason: 'sensitive_site', siteClass };
  if (isAuthorizationRequest(url)) return { alwaysAsk: true, reason: 'authorization' };
  return null;
}

function controlApprovalReason(target: SignatureParts): AlwaysAskReason | null {
  const label = targetLabel(target);
  if (AUTHENTICATION_CONTROL.test(label)) return 'authentication';
  if (AUTHORIZATION_CONTROL.test(label)) return 'authorization';
  if (TERMS_CONTROL.test(label)) return 'terms';
  if (PAYMENT_CONTROL.test(label)) return 'payment';
  if (PERMISSION_CONTROL.test(label)) return 'permission_change';
  if (PUBLISH_CONTROL.test(label)) return 'publish';
  return null;
}

const ASK_NOT_REQUIRED: ActionApprovalRequirement = { alwaysAsk: false };

export function registeredSiteToolApprovalRequirement(input: {
  readonly pageUrl: string | null;
  readonly effect: 'read' | 'write';
  readonly source: 'imperative' | 'declarative';
}): ActionApprovalRequirement {
  if (input.source !== 'imperative' && input.source !== 'declarative') {
    throw new Error('The page tool has no registered execution surface.');
  }
  if (input.effect !== 'read' && input.effect !== 'write') {
    throw new Error('The page tool has no verified action effect.');
  }
  const siteClass = classifySensitiveSite(input.pageUrl);
  if (siteClass) return { alwaysAsk: true, reason: 'sensitive_site', siteClass };
  if (isAuthorizationRequest(input.pageUrl)) return { alwaysAsk: true, reason: 'authorization' };
  if (isPermissionChangePage(input.pageUrl))
    return { alwaysAsk: true, reason: 'permission_change' };
  const pageUrl = parseUrl(input.pageUrl);
  if (!pageUrl || (pageUrl.protocol !== 'http:' && pageUrl.protocol !== 'https:')) {
    return { alwaysAsk: true, reason: 'unidentified_input' };
  }
  if (AUTHENTICATION_PATH.test(pageUrl.pathname))
    return { alwaysAsk: true, reason: 'authentication' };
  return ASK_NOT_REQUIRED;
}

/**
 * The bar for a click or typing another app asks for. That app approved the
 * action, possibly with no person watching the page, so what the side panel
 * would ask the user about here is refused: typing into a protected field and
 * a click that completes a purchase.
 */
export function pairedActionRefusal(input: {
  readonly toolName: 'click' | 'type';
  readonly selector: string;
  readonly pageUrl: string | null;
  readonly targetSignature: string;
  readonly protectedField: boolean;
}): string | null {
  if (input.toolName === 'type' && input.protectedField) return PROTECTED_FIELD_REFUSAL;
  const requirement = approvalRequirement({
    toolName: input.toolName,
    args: { selector: input.selector },
    pageUrl: input.pageUrl,
    targetSignature: input.targetSignature,
  });
  if (requirement.reason === 'purchase') return PAIRED_PURCHASE_REFUSAL;
  if (input.toolName === 'type' && requirement.reason === 'sensitive_input')
    return PROTECTED_FIELD_REFUSAL;
  return null;
}

/**
 * The bar for a page another app opens, switches to or moves a tab onto. The
 * side panel would ask the person at every step on these sites; a paired app
 * cannot be asked on their behalf, so the extension does not go there for it.
 */
export function pairedDestinationRefusal(url: string | null | undefined): string | null {
  const requirement =
    typeof url === 'string' && url.length > 0 ? destinationRequirement(url) : null;
  if (!requirement) return null;
  const parsed = parseUrl(url);
  const site = parsed ? parsed.host : 'This address';
  const kind = requirement.siteClass
    ? SITE_CLASS_LABEL[requirement.siteClass]
    : 'a page that grants another app access to an account';
  return `Not done: ${site} is ${kind}, which the extension does not open or use for another app. Open it yourself in Chrome.`;
}

export function approvalRequirement(input: ActionApprovalInput): ActionApprovalRequirement {
  const { toolName } = input;
  if (!BROWSER_TOOL_DEFINITIONS.some((tool) => tool.function.name === toolName)) {
    throw new Error(`Unsupported browser action: ${toolName}`);
  }
  if (toolName === 'download_file') return { alwaysAsk: true, reason: 'download' };
  if (toolName === 'upload_file') return { alwaysAsk: true, reason: 'upload' };
  for (const destination of destinationUrls(input)) {
    const requirement = destinationRequirement(destination);
    if (requirement) return requirement;
  }
  if (toolName === 'go_back' || toolName === 'go_forward')
    return { alwaysAsk: true, reason: 'history_navigation' };
  if (toolName === 'reload') return { alwaysAsk: true, reason: 'reload' };
  if (isTaskTabAction(toolName))
    return toolName === 'close_tab'
      ? { alwaysAsk: true, reason: 'tab_management' }
      : ASK_NOT_REQUIRED;
  if (toolName === 'resize_window') return { alwaysAsk: true, reason: 'window_resize' };
  if (toolName === 'call_site_tool') return { alwaysAsk: true, reason: 'site_tool' };
  if (toolName === 'discover_site_tools') return ASK_NOT_REQUIRED;

  const target = parseSignature(input.targetSignature);
  const gestures = toolName === 'drag' || toolName === 'swipe';
  const targets = gestures
    ? [parseSignature(input.sourceSignature), parseSignature(input.destinationSignature)]
    : [target];
  const acts =
    toolName === 'click' ||
    toolName === 'type' ||
    toolName === 'hover' ||
    toolName === 'press_key' ||
    toolName === 'select_option' ||
    gestures;
  if (acts && targets.some((entry) => targetsFileInput(input, entry))) {
    return { alwaysAsk: true, reason: 'upload' };
  }
  if (acts && targets.some(targetsSensitiveField)) {
    return { alwaysAsk: true, reason: 'sensitive_input' };
  }
  if (acts && targets.some(completesPurchase)) {
    return { alwaysAsk: true, reason: 'purchase' };
  }
  if (
    (toolName === 'click' || (toolName === 'press_key' && pressesEnter(input))) &&
    input.activation?.kind === 'download'
  ) {
    return { alwaysAsk: true, reason: 'download' };
  }
  // A checkout form also submits from a control named in no language the
  // label check knows, or from Enter in any of its fields, so on a checkout
  // page those go to the user instead of being inferred from words.
  if (
    acts &&
    isCheckoutPage(input.pageUrl) &&
    ((toolName === 'press_key' && pressesEnter(input)) ||
      ((toolName === 'click' || (toolName === 'press_key' && pressesSpace(input))) &&
        (input.activation?.submitsForm === true || targets.some(isSubmitControl))))
  ) {
    return { alwaysAsk: true, reason: 'payment' };
  }
  if (acts) {
    for (const entry of targets) {
      const reason = entry && controlApprovalReason(entry);
      if (reason) return { alwaysAsk: true, reason };
    }
  }
  const opened = activationUrl(input);
  const openedRequirement = opened ? destinationRequirement(opened) : null;
  if (openedRequirement) return openedRequirement;
  if (sendsByKeyboard(input, target)) return { alwaysAsk: true, reason: 'publish' };

  // Console and network reads show tokens, cookies and response bodies, so on
  // a sensitive site they ask like every other step. Handing the page to the
  // user is the one tool that never needs a question.
  if (toolName === 'ask_user_to_take_over') return ASK_NOT_REQUIRED;

  const siteClass = classifySensitiveSite(input.pageUrl);
  if (siteClass) return { alwaysAsk: true, reason: 'sensitive_site', siteClass };

  const pageUrl = parseUrl(input.pageUrl);
  if (acts && pageUrl && AUTHENTICATION_PATH.test(pageUrl.pathname)) {
    return { alwaysAsk: true, reason: 'authentication' };
  }
  if (acts && isAuthorizationRequest(input.pageUrl)) {
    return { alwaysAsk: true, reason: 'authorization' };
  }
  if (acts && isPermissionChangePage(input.pageUrl)) {
    return { alwaysAsk: true, reason: 'permission_change' };
  }
  if (
    acts &&
    (targets.some((entry) => !entry || !targetLabel(entry).trim()) ||
      !pageUrl ||
      (pageUrl.protocol !== 'https:' && pageUrl.protocol !== 'http:'))
  ) {
    return { alwaysAsk: true, reason: 'unidentified_input' };
  }
  if (toolName === 'select_option') return { alwaysAsk: true, reason: 'selection' };
  return ASK_NOT_REQUIRED;
}

const SITE_CLASS_LABEL: Readonly<Record<SensitiveSiteClass, string>> = {
  banking: 'a banking or payments site',
  health: 'a health site',
  identity_provider: 'a sign-in provider',
  password_manager: 'a password manager',
};

export function describeApprovalReason(requirement: ActionApprovalRequirement): string | null {
  if (!requirement.alwaysAsk) return null;
  switch (requirement.reason) {
    case 'download':
      return 'Downloading a file always needs approval.';
    case 'upload':
      return 'This opens a file upload. Uploads always need your approval.';
    case 'sensitive_input':
      return 'This field looks like it holds a password, payment or identity detail.';
    case 'unidentified_input':
      return 'The element this would act on could not be identified, so it may be a sensitive field or control.';
    case 'sensitive_site':
      return requirement.siteClass
        ? `This is ${SITE_CLASS_LABEL[requirement.siteClass]}, so every step needs your approval.`
        : 'This is a sensitive site, so every step needs your approval.';
    case 'authorization':
      return 'This page grants another app access to an account.';
    case 'authentication':
      return 'Signing in or verifying identity always needs your approval.';
    case 'payment':
      return 'This control may make a payment or move money.';
    case 'publish':
      return 'This control may send, publish, submit, or delete content.';
    case 'selection':
      return 'Changing a dropdown option may submit a form or update the page.';
    case 'history_navigation':
      return 'This leaves the current page and may discard unsaved changes.';
    case 'reload':
      return 'Reloading may discard unsaved changes or resend a form.';
    case 'tab_management':
      return 'This changes the task tab. Closing a tab loses its unsaved changes.';
    case 'window_resize':
      return 'Resizing also changes how other tabs in this browser window are displayed.';
    case 'site_tool':
      return 'This tool is supplied by the website and may change data or navigate. Its annotations do not authorize it.';
    case 'permission_change':
      return 'This page changes account permissions or access.';
    case 'purchase':
      return 'This completes a purchase or payment, which you finish yourself.';
    case 'terms':
      return 'This accepts terms or an agreement on your behalf.';
    default:
      return 'This step always needs your approval.';
  }
}

export function alwaysAskRefusal(requirement: ActionApprovalRequirement): string {
  const reason = describeApprovalReason(requirement) ?? 'This step always needs approval.';
  return `${reason} This run has no way to ask. Start the run from the side panel to approve it.`;
}
