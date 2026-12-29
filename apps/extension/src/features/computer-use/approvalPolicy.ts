import { asksInAutoMode } from './crucialActions';
import { isDangerousDownloadUrl } from '../browser-tools/downloadKind';
import { BROWSER_TOOL_DEFINITIONS, isTaskTabAction } from './browserToolDefinitions';
import { isLocalHostName, normalizeHostname } from './hostClass';
import {
  CART_PATH_PATTERN,
  CHECKOUT_PATH_PATTERN,
  PAYMENT_STEP_PATH_PATTERN,
  classifyCommitName,
  readableForRules,
  hasBillingPeriod,
  hasChargingPrice,
  hasPrice,
  RECURRING_HINT,
  isCheckoutEntryName,
  DOCUMENTATION_ADDRESS,
  OFFICE_ORDER_PATH,
  isCartEditName,
  isBillingCycleToggle,
  isMessageName,
  isRoutineName,
  startsWithRoutineAction,
  stripPrices,
} from './commitVocabulary';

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
  | 'commitment'
  | 'publish'
  | 'selection'
  | 'history_navigation'
  | 'reload'
  | 'tab_management'
  | 'window_resize'
  | 'site_tool'
  | 'permission_change'
  | 'purchase'
  | 'commitment'
  | 'terms';

export interface ActionApprovalRequirement {
  readonly alwaysAsk: boolean;
  readonly reason?: AlwaysAskReason;
  readonly siteClass?: SensitiveSiteClass;
  /** The control deletes, removes, unsubscribes, deactivates or cancels something of the person's. */
  readonly destructive?: true;
  /** The download is a program or a script, a file that can run code. */
  readonly runsCode?: true;
  /** The step sends the finished form or message (Submit, Send, Apply, Post), not a Next or a Save. */
  readonly finalSubmit?: true;
  /** Only the person's answer on a card settles it: their earlier words never do. */
  readonly askEveryTime?: true;
}

/** What a click or Enter on the target would open, download or submit, read before approval. */
export interface ActionActivation {
  readonly url: string | null;
  readonly kind: 'navigation' | 'download' | 'none';
  readonly method: string | null;
  /** The activation submits a form, by its submit button or Enter in one of its fields. */
  readonly submitsForm: boolean;
  /** The control sits inside a dialog or alertdialog. */
  readonly inDialog?: boolean;
  /** The form it submits holds a card or bank field, or posts to a payment processor. */
  readonly holdsPayment?: boolean;
  /**
   * For Enter in a field: the signature of the form's default submit button, which is what implicit
   * submission presses. It is judged as a click on that button would be.
   */
  readonly submitter?: string | null;
}

/** What the model declares an action commits. `unknown` and a missing value change nothing. */
export const DECLARED_COMMITS = [
  'none',
  'money',
  'order',
  'recurring',
  'message',
  'unknown',
] as const;
export type DeclaredCommit = (typeof DECLARED_COMMITS)[number];

export function declaredCommitOf(value: unknown): DeclaredCommit | undefined {
  if (typeof value !== 'string') return undefined;
  // Case and padding are not a different answer; a value that is still not one of the enum counts as
  // `unknown`, which changes nothing, and never as a decision.
  const normal = value.trim().toLowerCase();
  return (DECLARED_COMMITS as readonly string[]).includes(normal)
    ? (normal as DeclaredCommit)
    : undefined;
}

export interface NearbyText {
  readonly label?: string;
  readonly described?: string;
  readonly container?: string;
  readonly checked?: boolean;
  /**
   * The control is one of a set the page offers to choose from (a variant, a size, a shipping method,
   * a plan): it carries aria-pressed, aria-checked, aria-selected or a radio, option or tab role, or
   * it sits in a radio group, a listbox, a tab list or a fieldset of options. A price on it is the
   * choice's price.
   */
  readonly choice?: boolean;
}

export interface ActionApprovalInput {
  readonly toolName: string;
  readonly args: Record<string, unknown>;
  readonly pageUrl: string | null;
  readonly targetSignature?: string | null;
  readonly sourceSignature?: string | null;
  readonly destinationSignature?: string | null;
  readonly tabPlan?: { readonly targetUrl: string; readonly returnUrl?: string | null } | null;
  readonly historyTarget?: { readonly url: string } | null;
  readonly navigationUrl?: string | null;
  readonly activation?: ActionActivation | null;
  /**
   * The user approved the page's own site for control. That satisfies the sensitive-site rule
   * and nothing else: every check that follows it still runs.
   */
  readonly sensitiveSiteApproved?: boolean;
  /**
   * The addresses among the step's own destinations (`destinationsNeedingApproval`) whose site the
   * person already allowed, for this task or for good. That answers the site rule for going there and
   * nothing else, as `sensitiveSiteApproved` does for the page the step starts on.
   */
  readonly approvedDestinations?: readonly string[];
  /**
   * The page carries a sign of taking payment: a card field, a payment processor's frame, an order
   * total beside the control. The address cannot be relied on alone, so a submit on such a page is
   * a purchase and is handed to the person, never pressed.
   */
  readonly pagePaymentSignal?: boolean;
  /**
   * What sits near the target and is not its name, each read and capped on its own so a long one
   * cannot push a price out of another: the control's own label, what `aria-describedby` points at
   * and the nearest form, card or list item. Read only for prices and billing periods, never for
   * verbs. `checked` is the control's real state, read from the page, never from any text.
   */
  readonly nearby?: NearbyText;
  /**
   * What a key with no element number would land on: `true` when the focus could not be read or is a
   * frame this extension cannot see into (a key that sets a value is not free then, and nothing is
   * known about where Enter or Space lands), `false` when it was read, which includes "nothing is
   * focused": Space then scrolls and Enter does nothing, so neither needs a card.
   */
  readonly focusUnreadable?: boolean;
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
  'wait',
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
  /\b(place (your |my )?order|complete (your |my )?(purchase|order|payment|checkout|booking)|confirm (and pay|your order|order|purchase|payment|booking)|pay now|submit payment|subscribe and pay|start (your |my )?(paid )?(subscription|membership)|send money|transfer (money|funds)|authori[sz]e payment|approve payment)\b/i;

const PURCHASE_BUYING_LABEL = /\b(order now|buy (it )?now)\b|^\s*(pay|purchase|buy)\b/i;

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
  /\b(place order|place your order|complete (purchase|order|checkout)|confirm (order|purchase|payment)|buy now|pay now|submit payment)(?![a-z])/i;

const SUBMIT_ORDER_LABEL = /\bsubmit (your |my )?order\b/i;

const MAX_LINK_CONTROL_LABEL = 40;

const CHECKOUT_PATH = CHECKOUT_PATH_PATTERN;
const CHECKOUT_HOST = /^(checkout|pay|payments|buy|secure-checkout)\./i;

export const PURCHASE_REFUSAL =
  'Left to the person, by design: AGI never presses a button that completes a purchase or a payment, so the person checks the amount and presses it. Tell the user that the purchase is theirs to finish, name the button on the page by its label, and do not say you are unable to handle payments. Call ask_user_to_take_over if they want the page handed to them.';

export const PROTECTED_FIELD_REFUSAL =
  'This is a password, payment or one-time code field; the user has to fill it in themselves.';

/** What the browser agent is told when it reaches such a field: never type it, hand it over. */
export const PROTECTED_FIELD_HANDOFF =
  `${PROTECTED_FIELD_REFUSAL} Not typed. Call ask_user_to_take_over, name the field, and continue ` +
  'when the user says it is filled in.';

export const PAIRED_PURCHASE_REFUSAL =
  'Not done: this completes a purchase or payment, which the extension never does for another app. The user has to check the amount and finish it in the browser.';

export function readsWithoutActing(toolName: string, siteToolEffect?: 'read' | 'write'): boolean {
  return siteToolEffect === undefined
    ? PAGE_READING_TOOLS.has(toolName)
    : siteToolEffect === 'read';
}

const FILE_INPUT_SELECTOR = /type\s*=\s*["']?file\b/i;

const SENSITIVE_FIELD_LABEL =
  /\b(password|secret|api[-_ ]?key|token|private[-_ ]?key|recovery[-_ ]?code|card ?number|credit ?card|cc-?number|cvv|cvc|security code|expir\w*|ssn|social security|routing|account ?number|iban|swift|tax ?id|passport|one[- ]time|otp|passcode|verification code|2fa|mfa|pin(?! ?code)|pin ?number)\b/i;

const AUTHENTICATION_CONTROL =
  /\b(sign[-_ ]?in|log[-_ ]?in|authenticate|enter password|verify identity)\b/i;
const AUTHORIZATION_CONTROL = /\b(authorize|grant access|allow access|connect account)\b/i;
const TERMS_CONTROL =
  /\b(i agree|i accept|agree (to|and continue)|accept (the |all )?(terms|conditions|agreement|policy|policies))\b/i;
const PAYMENT_CONTROL =
  /\b(pay|payment|purchase|buy|checkout|place order|confirm order|transfer|withdraw|send money)\b/i;
const PUBLISH_CONTROL = new RegExp(
  [
    String.raw`\b(publish|post|send|submit|delete|remove|trash|discard|archive|unsubscribe|deactivate|merge|confirm|approve)\b`,
    String.raw`\bcancel (my |your |the |this )?(subscription|order|account|membership|booking|reservation|plan)\b`,
    // Delete, remove, confirm and unsubscribe in the store languages, as the purchase labels are.
    String.raw`\b(eliminar|borrar|quitar|confirmar|darse de baja|supprimer|retirer|confirmer|se d(é|e)sabonner|l(ö|oe)schen|entfernen|best(ä|ae)tigen|abbestellen|elimina|rimuovi|conferma|annulla iscrizione|excluir|remover|cancelar assinatura|verwijderen|bevestigen)\b`,
    '削除|削除する|取り消す|確認する|退会|解約|删除|移除|确认|取消订阅|退订|삭제|제거|확인|구독 취소',
  ].join('|'),
  'i',
);

/** A button that only closes or declines a dialog; every other button in a dialog is consequential. */
const BENIGN_DIALOG_LABEL =
  /\b(cancel|close|dismiss|reject|decline|deny|refuse|no thanks|not now|maybe later|skip|got it|necessary only|essential only|continue without|back)\b|^\s*(ok|okay|no)\s*$|^[x×]$/i;
const PERMISSION_CONTROL =
  /\b(permission|access rights|api[-_ ]?keys|access[-_ ]?tokens|sharing|share|grant|revoke|invite|member role)\b/i;
const AUTHENTICATION_PATH =
  /\/(login|log[-_]?in|signin|sign[-_]?in|authenticate|authentication|reset[-_]?password|verify[-_]?identity)\b/i;

/** Whether an address is a sign-in or identity-verification page. */
export function isAuthenticationPage(url: string | null | undefined): boolean {
  const parsed = parseUrl(url);
  return parsed !== null && AUTHENTICATION_PATH.test(parsed.pathname);
}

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

/**
 * A financial or health brand's public-information subdomains hold no account: the careers
 * site, the press room, the blog. Only those labels, and only for banking and health, because
 * on an identity provider or a password manager a customer chooses the subdomain.
 */
const PUBLIC_INFORMATION_LABELS: ReadonlySet<string> = new Set([
  'about',
  'blog',
  'careers',
  'jobs',
  'media',
  'newsroom',
  'press',
  'status',
]);

/**
 * Which sites ask at every step. It keys on the host, normalized first (lower case, one trailing
 * dot removed): an exact or subdomain match against the listed banking, health, identity and
 * password-manager brands, then a few words in the host name. A banking or health brand's
 * subdomain whose first label names public information is not matched by the brand list; the
 * host-word rules still run for it.
 */
export function classifySensitiveSite(url: string | null | undefined): SensitiveSiteClass | null {
  const parsed = parseUrl(url);
  if (!parsed || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) return null;
  const host = normalizeHostname(parsed.hostname);
  const firstLabel = host.split('.')[0] ?? '';
  for (const [siteClass, hosts] of Object.entries(SENSITIVE_HOSTS) as Array<
    [SensitiveSiteClass, readonly string[]]
  >) {
    const entry = hosts.find((candidate) => hostMatches(host, candidate));
    if (!entry) continue;
    const publicPage =
      host !== entry &&
      (siteClass === 'banking' || siteClass === 'health') &&
      PUBLIC_INFORMATION_LABELS.has(firstLabel);
    if (!publicPage) return siteClass;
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

function completesPurchase(
  target: SignatureParts | null,
  pressed: boolean = target !== null && isButtonLike(target),
): boolean {
  if (target === null || !isActivatable(target)) return false;
  return purchaseByWords(target, pressed);
}

/**
 * Whether the words of a control complete a purchase, for any element that presses (a button, a
 * div, a span, a custom element, any role): the regexes a button gets are not withheld from a div.
 */
function purchaseByWords(target: SignatureParts, pressed: boolean): boolean {
  const nameMatches = PURCHASE_CONTROL_NAME.test(targetLabel(target));
  if (pressed || isButtonLike(target) || target.tag.endsWith('-pay-button')) {
    return (
      nameMatches ||
      WALLET_BUTTON_NAME.test(target.label) ||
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

const CART_PATH = CART_PATH_PATTERN;

type PageStep = 'cart' | 'payment' | 'none';

/**
 * What step of a store an address is: a cart, a checkout or payment step, or neither. The segments of
 * the path and of a single-page store's fragment route are read in order and the last one decides, so
 * `/cart/payment` is a payment step and `/checkout/cart/` (Magento) and `/checkout/#/cart` (VTEX) are
 * carts. Documentation and help pages are neither.
 */
function pageStepOf(url: string | null | undefined): PageStep {
  const parsed = parseUrl(url);
  if (!parsed || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) return 'none';
  if (
    DOCUMENTATION_ADDRESS.host.test(parsed.hostname) ||
    DOCUMENTATION_ADDRESS.path.test(parsed.pathname)
  )
    return 'none';
  const route = parsed.hash.replace(/^#!?/u, '');
  const segments = `${parsed.pathname}/${route.startsWith('/') ? route : ''}`
    .split(/[/?#]/u)
    .filter((segment) => segment.length > 0);
  let step: PageStep = CHECKOUT_HOST.test(parsed.hostname) ? 'payment' : 'none';
  if (OFFICE_ORDER_PATH.test(parsed.pathname) && !route.startsWith('/')) return step;
  for (const [at, segment] of segments.entries()) {
    // A step can be two segments (`/order/place`): the pair is read as well as each one.
    // A cart word before it ("/cart/view", "/checkout/cart/index") makes the segment a part of the cart,
    // not the second half of a payment step.
    const pair =
      at > 0 && !CART_PATH.test(`/${segments[at - 1]}/`)
        ? `/${segments[at - 1]}/${segment}/`
        : null;
    if (CART_PATH.test(`/${segment}/`)) step = 'cart';
    else if (CHECKOUT_PATH.test(`/${segment}/`) || (pair !== null && CHECKOUT_PATH.test(pair)))
      step = 'payment';
  }
  return step;
}

// The address rules of D-2026-12-09-12 step 12: the path alone (and a fragment route for a checkout).
// They stay as the floor. `pageStepOf` only ever adds to them: a page it reads as a payment step is
// never a cart, and a page it reads as a cart or payment step is a checkout page, so no address is
// treated more loosely than it was.
function pathIsCart(url: string | null | undefined): boolean {
  const parsed = parseUrl(url);
  return parsed !== null && CART_PATH.test(`${parsed.pathname}?`);
}

function pathIsCheckout(url: string | null | undefined): boolean {
  const parsed = parseUrl(url);
  if (!parsed || (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')) return false;
  // Documentation, help and blog pages describe checkouts; they are not one.
  if (
    DOCUMENTATION_ADDRESS.host.test(parsed.hostname) ||
    DOCUMENTATION_ADDRESS.path.test(parsed.pathname)
  )
    return false;
  // A single-page store keeps its route in the fragment: "#/checkout", "#!/cart".
  const route = parsed.hash.replace(/^#!?/u, '');
  return (
    (CHECKOUT_PATH.test(`${parsed.pathname}?`) && !OFFICE_ORDER_PATH.test(parsed.pathname)) ||
    (route.startsWith('/') && CHECKOUT_PATH.test(`${route}?`)) ||
    CHECKOUT_HOST.test(parsed.hostname)
  );
}

function isCartPage(url: string | null | undefined): boolean {
  return pathIsCart(url) && pageStepOf(url) !== 'payment';
}

/** A checkout or payment step that is not just a cart: its address also names a payment step. */
function isCheckoutOnlyPage(url: string | null | undefined): boolean {
  const parsed = parseUrl(url);
  if (parsed === null) return false;
  if (pageStepOf(url) === 'payment') return true;
  if (!pathIsCheckout(url)) return false;
  return (
    !CART_PATH.test(`${parsed.pathname}?`) ||
    PAYMENT_STEP_PATH_PATTERN.test(`${parsed.pathname}?`) ||
    CHECKOUT_HOST.test(parsed.hostname)
  );
}

/** A cart or a checkout step: where money is about to be entered. */
function isCheckoutPage(url: string | null | undefined): boolean {
  return pathIsCheckout(url) || pageStepOf(url) !== 'none';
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

const NAVIGATION_KEYS: ReadonlySet<string> = new Set([
  'End',
  'Home',
  'PageUp',
  'PageDown',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Tab',
  'Escape',
]);

/**
 * A key that moves around a page and types nothing: End, Home, Page Up and Down, the arrows, Tab and
 * Escape, with no Ctrl, Alt or Meta. It needs no target to be identified, because there is no field
 * for it to land in.
 */
export function pressesNavigationKey(input: ActionApprovalInput): boolean {
  if (channelOf(input.toolName) !== 'key') return false;
  const key = input.args['key'];
  const modifiers = Array.isArray(input.args['modifiers'])
    ? input.args['modifiers'].map(String)
    : [];
  return (
    typeof key === 'string' &&
    NAVIGATION_KEYS.has(key) &&
    modifiers.every((modifier) => modifier === 'Shift')
  );
}

const VALUE_KEYS: ReadonlySet<string> = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
]);

/** Arrow keys, Home and End: they move a caret and scroll a page, and they also set a value. */
export function changesValueByKey(toolName: string, args: Record<string, unknown>): boolean {
  const key = args['key'];
  return channelOf(toolName) === 'key' && typeof key === 'string' && VALUE_KEYS.has(key);
}

const VALUE_CONTROL_ROLES: ReadonlySet<string> = new Set([
  'slider',
  'spinbutton',
  'radio',
  'radiogroup',
  'listbox',
  'combobox',
  'scrollbar',
  'option',
  'menuitemradio',
]);

/** A control a key press sets rather than edits: a select, a radio, a range, a slider. */
function isValueControl(target: SignatureParts): boolean {
  return (
    target.tag === 'select' ||
    VALUE_CONTROL_ROLES.has(target.role) ||
    (target.tag === 'input' && ['radio', 'range'].includes(target.type))
  );
}

/**
 * A navigation key is free when it can only move around: nothing focused, the document, or a text
 * field. A value key is not free when the focus is one it cannot read, or a value control with no
 * name: it could change a setting with nothing on the card to say which.
 */
function navigationKeyNeedsTarget(
  input: ActionApprovalInput,
  target: SignatureParts | null,
): boolean {
  if (!changesValueByKey(input.toolName, input.args)) return false;
  if (input.focusUnreadable === true) return true;
  return target !== null && isValueControl(target) && !targetLabel(target).trim();
}

function pressesSpace(input: ActionApprovalInput): boolean {
  const key = input.args['key'];
  return typeof key === 'string' && /^(space|spacebar| )$/i.test(key);
}

/** Enter, whichever way the key is named: Return and the keypad's Enter act the same. */
export function isEnterKey(key: unknown): boolean {
  return (
    typeof key === 'string' &&
    /^(enter|return|numpadenter|numpad_enter|kp_enter)$/i.test(key.trim())
  );
}

/** A line break in typed text is an Enter in the field it lands in. */
export function typesLineBreak(toolName: string, args: Record<string, unknown>): boolean {
  const text = args['text'];
  return channelOf(toolName) === 'type' && typeof text === 'string' && /[\r\n]/u.test(text);
}

function pressesEnter(input: ActionApprovalInput): boolean {
  return isEnterKey(input.args['key']) || typesLineBreak(input.toolName, input.args);
}

/**
 * Whether a step presses the focused control: a click, or Enter (the keypad's too) or Space. The one
 * predicate every rule about activating a control uses, so a key cannot do what a click may not.
 */
export function activatesFocusedControl(toolName: string, args: Record<string, unknown>): boolean {
  if (channelOf(toolName) === 'click') return true;
  if (typesLineBreak(toolName, args)) return true;
  if (channelOf(toolName) !== 'key') return false;
  const input = { toolName, args, pageUrl: null } as ActionApprovalInput;
  return pressesEnter(input) || pressesSpace(input);
}

// What a button on a page that takes payment may be called and still be left alone: going back,
// closing, expanding or collapsing, and a quantity stepper. Anything else there is a payment step.
const BENIGN_CONTROL_LABEL =
  /^(?:(?:go\s+)?back|previous|prev|return|close|dismiss|collapse|expand|show|hide|toggle|more|less|details|menu|open menu|close menu|increase|decrease|increment|decrement|plus|minus|quantity|qty|add one|remove one|[+\-\u2212\u2013\u00d7x]|zur(?:\u00fc|ue)ck|schlie(?:\u00df|ss)en|retour|fermer|volver|cerrar|indietro|chiudi|voltar|fechar|terug|sluiten|\u623b\u308b|\u9589\u3058\u308b|\u8fd4\u56de|\u5173\u95ed|\u043d\u0430\u0437\u0430\u0434|\u0437\u0430\u043a\u0440\u044b\u0442\u044c)(?:\s+(?:quantity|item|one|button|menu|dialog|panel|section|details|summary))?$/iu;

// A wallet button is a purchase by its own name wherever it appears: pressing it starts a payment.
// A wallet button is a purchase by its own name wherever it appears: pressing it starts a payment.
const WALLET_BUTTON_NAME =
  /\b(apple ?pay|google ?pay|g ?pay|shop ?pay|amazon ?pay|paypal|venmo|link by stripe|pix|upi|ideal|bancontact|klarna|afterpay|alipay|wechat ?pay|grab ?pay|pay ?now|boleto|giropay|blik|twint|mobilepay|vipps|bizum|przelewy24|cash ?app|samsung ?pay|paytm|phonepe|gcash|gopay)\b/i;

// The words for a cart or bag in the shipped languages: a priced name is a cart step ("Add to cart -
// $19.99") only when what is left of it names one.
const CART_NOUN =
  /cart|bag|basket|trolley|warenkorb|panier|carrito|carrinho|cesta|carrello|winkelwagen|mandje|koszyk|sepet|gi\u1ecf|\u043a\u043e\u0440\u0437\u0438\u043d|\u30ab\u30fc\u30c8|\u8d2d\u7269\u8f66|\u8cfc\u7269\u8eca|\uc7a5\ubc14\uad6c\ub2c8|\u0633\u0644\u0629|\u0915\u093e\u0930\u094d\u091f/iu;

// Naming a shipping or delivery method is also a step with its own price ("Express shipping $9.99"):
// a method with no such noun ("Express $29") is only a price.
// An alert or waitlist opt-in is routine to press, but a form that posts someone's address is sent.
const ALERT_OPT_IN = /(?:notify me|wait ?list|waiting list|alerts?\b|notified)/iu;

// A payment instrument named in a control's words ("Donate by credit card", "クレジットカードで寄付").
const PAYMENT_INSTRUMENT =
  /(?:credit|debit) ?card|carte bancaire|kreditkarte|tarjeta|cart(?:ão|a) de cr(?:é|e)dito|carta di credito|kartu kredit|kad kredit|クレジットカード|信用[卡]|신용카드|кредитн\w+ карт|بطاقة ائتمان/iu;

// Words a card form carries around its fields, found in a control's own container.
const CARD_FIELD_WORDS =
  /\b(?:cvc|cvv|card number|security code|expiry date|expiration date|mm ?\/ ?yy|numero di carta|kartennummer|numéro de carte|número de tarjeta|n[uú]mero do cart[aã]o)\b|\bcodice cvc\b/iu;

// A site tool's name, read as words: the ones that buy, pay, book or order; a read (get_order_status) is not.
const SITE_TOOL_COMMIT =
  /\b(?:checkout|check out|buy|purchase|pay|payment|order|subscribe|donate|booking|reserve|book)\b/iu;
const SITE_TOOL_READ =
  /^(?:get|list|search|view|find|read|show|fetch|lookup|check|track|status|query)\b/iu;

const BILLING_AGREEMENT_PAGE = /[?&]ba_token=|\/agreements\/approve|\/billing\/agreement/iu;
const AGREEMENT_WORDS = /\b(?:agree|continue|approve|accept|confirm|authori[sz]e)\b/iu;

const WEAK_ENROLMENT =
  /^(?:reserve|book|register|reservar|r(?:é|e)server|prenota|buchen|reservieren)(?![\p{L}])/iu;

const SHIPPING_NOUN =
  /shipping|delivery|pick ?up|\b(?:ups|fedex|usps|dhl|ground|freight|courier)\b|versand|lieferung|livraison|exp\u00e9dition|env\u00edo|entrega|spedizione|consegna|verzending|wysy\u0142ka|dostawa|kargo|giao h\u00e0ng|\u914d\u9001|\u9001\u6599|\u914d\u9001\u6599|\u7269\u6d41|\u8fd0\u8d39|\u914d\u9001|\ubc30\uc1a1|\u0434\u043e\u0441\u0442\u0430\u0432\u043a/iu;

interface RoutineContext {
  /** "Checkout" is the way in (a cart, a product page), not the way out (the payment page). */
  readonly entryAllowed: boolean;
  /** The page is a cart, a checkout or a payment page: bare cart edits are routine there. */
  readonly cartEdits: boolean;
  /** The control is one of a set the page offers to choose from; a price on it is the choice's. */
  readonly choice?: boolean;
}

// "or $45.79/mo. for 24 mo.", "from $45/mo for 36 months": instalment financing offered beside a
// price, not a subscription. On a choice it is part of that choice's price.
const FINANCING =
  /(?:\b(?:or|from|as low as|financing|finance|pay)\b\s*)?[$€£¥]?\s?\d[\d.,]*\s*\/\s?mo\.?\s*(?:for|x|×)\s*\d+\s*(?:mo|months?)\b\.?/giu;

/** One name of a control, routine once a price is taken out of it. A billing period never is. */
function routineName(rawPart: string, context: RoutineContext): boolean {
  // A count in brackets ("View cart (1)", "Proceed to checkout (2 items)") is not part of the name.
  let part = rawPart.replace(/\s*\(\d+(?: items?)?\)\s*$/u, '');
  if (context.choice === true) part = part.replace(FINANCING, ' ').replace(/\s+/g, ' ').trim();
  // A billing-cycle toggle ("Monthly", "Billed yearly") chooses how a plan is billed; nothing is bought.
  if (isBillingCycleToggle(part)) return true;
  if (hasBillingPeriod(part)) return false;
  let core = part;
  const priced = hasPrice(part);
  if (priced) {
    // A price-range facet ("Under $50", "$25 - $49.99", "from $20") filters a list; it bills nothing.
    core = stripPrices(part);
    // A name that is only a price is the price of a choice when the page marks it as one ("$25",
    // "$100" on a gift-card or donation amount picker); otherwise it is a price to pay.
    if (!core) return false;
  }
  // The routine action first: the product's own title after it ("Remove Blue T-shirt", "Add to cart
  // Renew Night Serum") is not a commit, whatever words it contains.
  if (startsWithRoutineAction(core, context.cartEdits)) return true;
  // A weak enrolment verb (reserve, book, register) on a choice within a set is a slot or a delivery
  // option ("Book 10:00-11:00 Tuesday", "Reserve online, pick up in store"), not an enrolment.
  const kind = classifyCommitName(core);
  if (kind === 'commit') return false;
  if (kind === 'conditional' && !(context.choice === true && WEAK_ENROLMENT.test(core)))
    return false;
  if (priced) {
    // A price on a cart step, on a shipping method, on a way into the checkout, or on a choice (a
    // size, a variant, a shipping card) is that step's own price tag. Nothing else is routine with one.
    return (
      context.choice === true ||
      // A grocery or a menu "Add - $3.58": adding the item, with its price.
      /^(?:add|add item|add to order)$/iu.test(core) ||
      CART_NOUN.test(core) ||
      SHIPPING_NOUN.test(core) ||
      (context.entryAllowed && isCheckoutEntryName(core)) ||
      (context.cartEdits && isCartEditName(core))
    );
  }
  return (
    context.choice === true ||
    isRoutineName(core) ||
    BENIGN_CONTROL_LABEL.test(core) ||
    (context.entryAllowed && isCheckoutEntryName(core)) ||
    (context.cartEdits && isCartEditName(core))
  );
}

/**
 * The names of a control, each judged: the words it shows, its accessible name and its title. It is
 * routine only when every one of them is on the closed list of routine shop steps, matched whole
 * (`commitVocabulary.ts`), or plainly benign (back, close, a quantity stepper), with no billing
 * period and no commit verb, a cart step's own price excepted. "Delivery Pass - join for $12.99/mo"
 * and "Shipping protection: add and confirm" are not routine however they begin.
 */
function routineShopControl(
  target: SignatureParts,
  context: RoutineContext = { entryAllowed: true, cartEdits: false },
): boolean {
  const all = labelParts(target);
  // The control's own name attribute is held to the commit check too, so a control that shows
  // "Add to cart" but is named "place_order" in markup is not routine.
  const attribute = target.name.replace(/[_-]+/gu, ' ');
  if (all.some((part) => part === attribute && classifyCommitName(part) !== 'none')) return false;
  const parts = all.filter((part) => part !== attribute);
  return parts.length > 0 && parts.every((part) => routineName(part, context));
}

function differentDocument(url: string | null, pageUrl: string | null | undefined): boolean {
  if (!url) return false;
  const target = parseUrl(url);
  if (!target || (target.protocol !== 'http:' && target.protocol !== 'https:')) return false;
  const page = parseUrl(pageUrl);
  if (!page) return true;
  target.hash = '';
  page.hash = '';
  return target.href !== page.href;
}

/**
 * An anchor (or a control with a link role) is a real link only when its readable destination is a
 * different document. A `#`, a same-document address, `javascript:` and a destination that could not
 * be read are all something a script presses, held to what any button is.
 */
function isRealLink(target: SignatureParts, input: ActionApprovalInput): boolean {
  // A menu item acts (it is not a link by being in a menu); an anchor, an area and a link role go to
  // an address.
  const linkish = target.tag === 'a' || target.tag === 'area' || target.role === 'link';
  if (!linkish || isButtonLike(target)) return false;
  const activation = input.activation;
  // Never read (a caller that did not look): a link is a link. Read and unreadable, or read and not
  // another document, it is pressed by a script.
  if (activation === undefined) return true;
  if (activation === null || activation.kind === 'none') return false;
  return differentDocument(activation.url, input.pageUrl);
}

function isRealLink2(entry: SignatureParts | null, input: ActionApprovalInput): boolean {
  return entry !== null && isRealLink(entry, input);
}

/** A price that charges, or a billing period that is not beside a price of zero (a free plan). */
function chargesIn(text: string | undefined): boolean {
  if (text === undefined || text.length === 0) return false;
  const zeroOnly = hasPrice(text) && !hasChargingPrice(text);
  return hasChargingPrice(text) || (hasBillingPeriod(text) && !zeroOnly);
}

function recurringIn(text: string | undefined): boolean {
  if (text === undefined || text.length === 0) return false;
  if (RECURRING_HINT.test(text) && hasPrice(text)) return true;
  return hasBillingPeriod(text) && !(hasPrice(text) && !hasChargingPrice(text));
}

/** A price or a billing period in anything near the control, each text read on its own. */
function nearbyMoney(nearby: NearbyText | undefined): boolean {
  return (
    nearby !== undefined &&
    (chargesIn(nearby.label) || chargesIn(nearby.described) || chargesIn(nearby.container))
  );
}

/**
 * A unit a form field asks its figure in, with no amount: "(USD per year)", "EUR per month", "in $ per
 * hour". In text that holds no digit it names how to answer ("Salary expectation (USD per year)"
 * beside an application's button), not something charged, and is left out before the text is read for
 * a recurring price.
 */
const FIELD_UNIT =
  /\(?\s*(?:in\s+)?(?<![\d.,][\s\u00a0]?)(?:\b(?:usd|eur|gbp|inr|cad|aud)\b|[$€£₹])\s*(?:per\s+|\/\s*|an?\s+)(?:hour|day|week|month|year|annum)\b\s*\)?/giu;

/** A billing period near the control (a recurring price beside a call to action). */
function nearbyRecurring(nearby: NearbyText | undefined): boolean {
  // A unit is only taken for a field's when nothing near it is numeric: with any digit in the text the
  // unit may belong to a price ("Upgrade to Team 49 (USD/month)", "Price (USD per month) 49").
  const recurring = (text: string | undefined): boolean =>
    text !== undefined && recurringIn(/\d/u.test(text) ? text : text.replace(FIELD_UNIT, ' '));
  return (
    nearby !== undefined &&
    (recurring(nearby.label) || recurring(nearby.described) || recurring(nearby.container))
  );
}

/**
 * What a pressable control's names commit to, in any shipped language, once rule 1 (routine steps)
 * has had its say: a commit, or any price or billing period in its own names, is handed to the
 * person; a subscribing verb is one confirmation, and a hand-over with a price, a billing period or a
 * payment in sight, nearby text included.
 */
function commitOfControl(
  target: SignatureParts,
  paymentContext: boolean,
  realLink: boolean,
  moneyNearby: boolean,
  recurringNearby = false,
  linkHeld = false,
): 'purchase' | 'commitment' | null {
  // A real link goes to a page: its text is often a product or a page name ("Buy iPhone", "Pay
  // bills"), so it is held only to the words that end a checkout. Everything else that presses (a
  // button, a div or span, a custom element, an anchor with no other document to go to) is held to
  // everything here, by what it says and shows.
  if (realLink) {
    if (completesPurchase(target, false)) return 'purchase';
    // A link goes to a page, and nothing is committed by following it; but some links are the action
    // itself (a GET that subscribes, adds or gives), so one that is worded as an enrolment, a gift
    // or a purchase gets one confirmation, never a hand-over.
    const linkKinds = labelParts(target).map((part) => classifyCommitName(part));
    if (linkKinds.every((kind) => kind === 'none')) return null;
    // On a checkout or a payment page a link worded as a commit is held like any control there.
    return linkHeld ? 'purchase' : 'commitment';
  }
  if (purchaseByWords(target, true)) return 'purchase';
  const parts = labelParts(target);
  const kinds = parts.map((part) => classifyCommitName(part));
  if (kinds.includes('commit') || parts.some((part) => WALLET_BUTTON_NAME.test(part)))
    return 'purchase';
  // A price or a billing period is the backstop for every verb a table cannot list.
  if (parts.some((part) => hasPrice(part) || hasBillingPeriod(part))) return 'purchase';
  if (kinds.includes('conditional'))
    return moneyNearby || paymentContext || parts.some((part) => PAYMENT_INSTRUMENT.test(part))
      ? 'purchase'
      : 'commitment';
  // A call to action beside a recurring price ("Get started" under "$10 per seat / month") starts
  // that plan, whatever it is called. A plain price beside a control proves nothing; a recurring one does.
  // Only a control whose own words start or enrol (get started, choose, select, continue, try) counts;
  // compare, learn more, view features and recalculate stay silent.
  if (recurringNearby && !BENIGN_CONTROL_LABEL.test(targetLabel(target).trim())) return 'purchase';
  return null;
}

/**
 * A value control (a checkbox, a radio, an option, a switch). Ticking a box that adds something
 * billed (a price or a billing period in its words or beside it, or a subscribing verb) is one
 * confirmation; unticking one that is already on is routine. A radio or an option chooses among
 * alternatives (a size, a colour, a shipping method, a plan): a price in its words is the
 * alternative's price and routine, and only a billing period or a subscribing verb in its own words
 * makes it a commitment. Nothing nearby makes a choice a commitment.
 */
function valueControlRequirement(
  target: SignatureParts,
  nearby: NearbyText | undefined,
): 'commitment' | null | undefined {
  const toggle =
    (target.tag === 'input' && target.type === 'checkbox') ||
    // A label stands for the control it labels, which may tick: it is judged as a box that does.
    target.tag === 'label' ||
    ['checkbox', 'switch', 'menuitemcheckbox'].includes(target.role);
  const choice =
    (target.tag === 'input' && target.type === 'radio') ||
    target.tag === 'option' ||
    ['radio', 'option', 'menuitemradio'].includes(target.role);
  if (!toggle && !choice) return undefined;
  if (toggle && nearby?.checked === true) return null;
  const parts = labelParts(target);
  // A billing-cycle choice ("Mensile", "par mois") picks how a plan is billed and commits nothing.
  if (!toggle && parts.every((part) => isBillingCycleToggle(part))) return null;
  const kinds = parts.map((part) => (target.tag === 'option' ? 'none' : classifyCommitName(part)));
  const enrolling = (part: string, kind: string): boolean =>
    kind !== 'none' && (toggle || !WEAK_ENROLMENT.test(part));
  if (
    toggle
      ? kinds.some((kind, at) => enrolling(parts[at] ?? '', kind))
      : kinds.some((kind, at) => kind === 'conditional' && enrolling(parts[at] ?? '', kind))
  )
    return 'commitment';
  if (parts.some((part) => hasBillingPeriod(part))) return 'commitment';
  // A tick bills something only when its own words name an add-on (a "+ $" price, add, warranty,
  // protection, insurance, gift wrap, a tip or a donation). A price range, a facet and "Compare" in
  // a priced tile bill nothing, and the price of the tile around it is not the box's.
  if (toggle && (parts.some((part) => hasPrice(part)) || nearbyMoney(nearby))) return 'commitment';
  return null;
}

/**
 * Every tool, by how it reaches a control. A tool that can activate, submit or type into a control
 * ('click', 'key', 'type', 'gesture') is decided by the one rule below, as a click on the element it
 * lands on. A tool missing from this table is refused (a new tool must be classified here, and the
 * matrix test enumerates `BROWSER_TOOL_DEFINITIONS` against it).
 */
export type ToolChannel =
  | 'click'
  | 'key'
  | 'type'
  | 'gesture'
  | 'select'
  | 'hover'
  | 'read'
  | 'navigate'
  | 'tabs'
  | 'file'
  | 'site'
  | 'handoff';

export const TOOL_CHANNELS: Readonly<Record<string, ToolChannel>> = {
  click: 'click',
  press_key: 'key',
  type: 'type',
  drag: 'gesture',
  swipe: 'gesture',
  select_option: 'select',
  hover: 'hover',
  scroll: 'read',
  screenshot: 'read',
  read_dom: 'read',
  read_console: 'read',
  read_network: 'read',
  find: 'read',
  wait: 'read',
  navigate: 'navigate',
  go_back: 'navigate',
  go_forward: 'navigate',
  reload: 'navigate',
  list_tabs: 'tabs',
  open_tab: 'tabs',
  switch_tab: 'tabs',
  close_tab: 'tabs',
  resize_window: 'tabs',
  upload_file: 'file',
  download_file: 'file',
  discover_site_tools: 'site',
  call_site_tool: 'site',
  ask_user_to_take_over: 'handoff',
};

const channelOf = (toolName: string): ToolChannel | undefined => TOOL_CHANNELS[toolName];

/** The channels whose tools can activate, submit or type into a control. */
export const ACTIVATING_CHANNELS: readonly ToolChannel[] = ['click', 'key', 'type', 'gesture'];

/** A swipe or a drag that moves this little, this briefly, is a tap on where it started. */
const GESTURE_SLOP_PIXELS = 8;
const GESTURE_TAP_MILLISECONDS = 300;

/**
 * A drag or swipe that is decided as a click on the element it starts on: it starts and ends on the
 * same element (by index, or by the signature of the element at both ends) or stays within touch slop.
 * The driver presses at the start and releases at the end, so all of these press that element, however
 * long the gesture takes, and they are judged through every rule a click goes through.
 */
export function gestureIsClick(input: {
  readonly toolName: string;
  readonly args: Record<string, unknown>;
  readonly sourceSignature?: string | null;
  readonly destinationSignature?: string | null;
}): boolean {
  if (TOOL_CHANNELS[input.toolName] !== 'gesture') return false;
  const a = input.args;
  const number = (key: string): number | null =>
    typeof a[key] === 'number' ? (a[key] as number) : null;
  const startIndex = number('startIndex');
  if (startIndex !== null && startIndex === number('endIndex')) return true;
  if (
    typeof input.sourceSignature === 'string' &&
    input.sourceSignature.length > 0 &&
    input.sourceSignature === input.destinationSignature
  )
    return true;
  const [sx, sy, ex, ey] = [number('startX'), number('startY'), number('endX'), number('endY')];
  if (sx === null || sy === null || ex === null || ey === null) return false;
  return Math.hypot(ex - sx, ey - sy) <= GESTURE_SLOP_PIXELS;
}

/**
 * A drag or swipe that is a tap: it does not move beyond the touch slop and it is short. Only a tap is
 * made as a click; every other gesture, even one that starts and ends inside one element (a slider
 * thumb, a map, a canvas, a carousel), is performed exactly as the model asked. What it presses is
 * decided by `gestureIsClick`, which is wider.
 */
export function gestureIsTap(input: {
  readonly toolName: string;
  readonly args: Record<string, unknown>;
}): boolean {
  if (!gestureIsClick(input)) return false;
  const duration = input.args['durationMs'];
  return typeof duration !== 'number' || duration <= GESTURE_TAP_MILLISECONDS;
}

/**
 * A control that could commit money on a payment page: a button of any kind, a link, or a click
 * target with no role at all. A text field, a checkbox, a radio or a select does not charge.
 */
function isCommitCandidate(target: SignatureParts): boolean {
  if (isButtonLike(target) || isSubmitControl(target)) return true;
  // A text field, a value control and a label do not press anything of their own; every other
  // element that is clicked (a link, a div, a span, a custom element, any ARIA role) may.
  if (['input', 'select', 'textarea', 'label', 'option', 'form'].includes(target.tag)) return false;
  return !VALUE_AND_TEXT_ROLES.has(target.role);
}

const VALUE_AND_TEXT_ROLES: ReadonlySet<string> = new Set([
  'checkbox',
  'radio',
  'switch',
  'slider',
  'spinbutton',
  'textbox',
  'searchbox',
  'combobox',
  'listbox',
  'option',
  'menuitemcheckbox',
  'menuitemradio',
]);

/** "Agree & Continue" and "Agree and Continue" are one wording: "&" and a spaced "+" read as "and". */
function withAnd(text: string): string {
  return text.replace(/(?<=[\p{L}\p{N}])\s*&\s*(?=[\p{L}\p{N}])|\s\+\s/gu, ' and ');
}

/** The label parts a person or a script can read as the control's name: each is judged. */
function labelParts(target: SignatureParts): string[] {
  return [target.name.replace(/[_-]+/gu, ' '), ...target.label.split('|')]
    .map((part) => withAnd(part).replace(/\s+/gu, ' ').trim())
    .filter((part) => part.length > 0);
}

function targetsFileInput(input: ActionApprovalInput, target: SignatureParts | null): boolean {
  if (target?.tag === 'input' && target.type === 'file') return true;
  const selector = input.args['selector'];
  return typeof selector === 'string' && FILE_INPUT_SELECTOR.test(selector);
}

/** A field text is typed into: not a button, a link or a value control. */
function isTextEntry(target: SignatureParts): boolean {
  if (isButtonLike(target) || target.tag === 'a' || target.tag === 'label') return false;
  if (
    target.tag === 'input' &&
    ['checkbox', 'radio', 'range', 'color', 'file'].includes(target.type)
  )
    return false;
  return true;
}

/** A radio, an option or a tab: one of a set to choose from, not a control that acts. */
function choosesAmongOptions(target: SignatureParts): boolean {
  return (
    (target.tag === 'input' && target.type === 'radio') ||
    target.tag === 'option' ||
    ['radio', 'option', 'tab', 'menuitemradio'].includes(target.role)
  );
}

/** A control that answers the question a dialog asked: a button or a link, not a choice inside it. */
function answersDialog(target: SignatureParts): boolean {
  if (VALUE_AND_TEXT_ROLES.has(target.role)) return false;
  if (['gridcell', 'tab', 'row', 'cell', 'treeitem'].includes(target.role)) return false;
  if (target.tag === 'input' && ['checkbox', 'radio'].includes(target.type)) return false;
  return isButtonLike(target) || isSubmitControl(target) || target.tag === 'a';
}

/** A date, a size or a quantity picked inside a dialog: a choice, not an answer. */
function choosesWithinDialog(target: SignatureParts): boolean {
  return DATE_CELL.test(targetLabel(target).trim());
}

const DATE_CELL =
  /^(?:(?:mon|tues?|wednes?|thurs?|fri|satur?|sun)(?:day)?,?\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\.?\s+\d{1,2}(?:,?\s+\d{4})?|^\d{1,2}$/iu;

function targetsSensitiveField(target: SignatureParts | null): boolean {
  if (!target) return false;
  if (target.type === 'password') return true;
  return SENSITIVE_FIELD_LABEL.test(targetLabel(target));
}

function targetLabel(target: SignatureParts): string {
  // The label holds one part per name the control has, separated by "|": the separators are not
  // words, so a control with every part empty has no label at all.
  // Only a "_" or "-" between word characters is a separator (a camel or snake name); a label that is
  // itself "-" (a quantity stepper) stays.
  return `${target.name} ${target.label.replace(/\|/g, ' ')}`
    .replace(/(?<=[\p{L}\p{N}])\s*&\s*(?=[\p{L}\p{N}])|\s\+\s/gu, ' and ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/(?<=[\p{L}\p{N}])[_-]+(?=[\p{L}\p{N}])/gu, ' ');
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
    channelOf(input.toolName) === 'type' &&
    typeof text === 'string' &&
    LINE_BREAK.test(text) &&
    target.tag !== 'textarea';
  if (!breaksLine && !(channelOf(input.toolName) === 'key' && input.args['key'] === 'Enter'))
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
    case 'close_tab':
      urls.push(input.tabPlan?.returnUrl);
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
    channelOf(input.toolName) === 'click' ||
    (channelOf(input.toolName) === 'key' && ACTIVATING_KEYS.has(input.args['key']));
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

/** The site rule for going to an address: a sensitive-class or local site needs its own approval. */
function siteRequirement(url: string): ActionApprovalRequirement | null {
  const siteClass = classifySensitiveSite(url);
  if (siteClass) return { alwaysAsk: true, reason: 'sensitive_site', siteClass };
  // A page on this machine or in a private network is never reached on the strength of a link.
  const destination = parseUrl(url);
  if (destination && isLocalHostName(destination.hostname))
    return { alwaysAsk: true, reason: 'sensitive_site' };
  return null;
}

function destinationRequirement(
  url: string,
  approved: readonly string[] = [],
): ActionApprovalRequirement | null {
  const site = approved.includes(url) ? null : siteRequirement(url);
  if (site) return site;
  if (isAuthorizationRequest(url)) return { alwaysAsk: true, reason: 'authorization' };
  return null;
}

/** The addresses the step takes a tab to whose site needs an approval of its own. */
export function destinationsNeedingApproval(input: ActionApprovalInput): string[] {
  return [...destinationUrls(input), activationUrl(input)].filter(
    (url): url is string => url !== null && siteRequirement(url) !== null,
  );
}

function controlApprovalReason(target: SignatureParts, realLink = false): AlwaysAskReason | null {
  const label = targetLabel(target);
  if (AUTHENTICATION_CONTROL.test(label)) return 'authentication';
  if (AUTHORIZATION_CONTROL.test(label)) return 'authorization';
  if (TERMS_CONTROL.test(label)) return 'terms';
  if (PAYMENT_CONTROL.test(label)) return 'payment';
  if (PERMISSION_CONTROL.test(label)) return 'permission_change';
  if (PUBLISH_CONTROL.test(label)) return 'publish';
  // The per-locale message verbs ("Enviar", "送信") are names of a button that speaks for the person. A
  // link to another document is named with them as nouns ("Posting guidelines", "公開日", "게시판"): they
  // add to the English rule above only for a control that is not a link, so no link is judged more
  // loosely than the English rule judged it.
  if (!realLink && labelParts(target).some((part) => isMessageName(part))) return 'publish';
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
  /** What a click on the target would open or submit, read the way the side panel reads it. */
  readonly activation?: ActionActivation | null;
  readonly nearby?: NearbyText;
  readonly pagePaymentSignal?: boolean;
  /** The text a type step would enter. */
  readonly text?: string;
}): string | null {
  if (channelOf(input.toolName) === 'type' && input.protectedField) return PROTECTED_FIELD_REFUSAL;
  // The same decision the side panel takes for the same click, from the same inputs.
  const requirement = approvalRequirement({
    toolName: input.toolName,
    args: { selector: input.selector, ...(input.text !== undefined ? { text: input.text } : {}) },
    pageUrl: input.pageUrl,
    targetSignature: input.targetSignature,
    ...(input.activation !== undefined ? { activation: input.activation } : {}),
    ...(input.nearby ? { nearby: input.nearby } : {}),
    ...(input.pagePaymentSignal === true ? { pagePaymentSignal: true } : {}),
  });
  if (requirement.reason === 'purchase') return PAIRED_PURCHASE_REFUSAL;
  if (channelOf(input.toolName) === 'type' && requirement.reason === 'sensitive_input')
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

/**
 * The decision for one action. The deterministic rules decide first (`decide`); what the model
 * declared the action commits can only raise that decision (`tightenByDeclaration`), never lower it.
 */
export function approvalRequirement(input: ActionApprovalInput): ActionApprovalRequirement {
  const ruled = tightenByDeclaration(input, decide(input));
  // A control named for closing an account, terminating, revoking or uninstalling destroys data even
  // when no other rule held it ("Close my account" is not a send word).
  const decided: ActionApprovalRequirement =
    !ruled.alwaysAsk && pressesControl(input) && destroysAccountData(input)
      ? { alwaysAsk: true, reason: 'publish' }
      : ruled;
  if (!decided.alwaysAsk) return decided;
  // On a bank, sending a form moves money as often as not ("Send" on a transfer): it is a payment,
  // which the person's words never answer.
  if (
    decided.reason === 'publish' &&
    !destroysData(input) &&
    classifySensitiveSite(input.pageUrl ?? '') === 'banking'
  )
    return { alwaysAsk: true, reason: 'payment', siteClass: 'banking' };
  const destructive = decided.reason === 'publish' && destroysData(input);
  const finalSubmit = decided.reason === 'publish' && !destructive && sendsFinally(input);
  const runsCode = decided.reason === 'download' && downloadRunsCode(input);
  // On a bank, a health portal or another sensitive-class site, a step Auto otherwise runs on its own
  // (a submit, a send, an upload, terms, a download, closing a tab) still asks.
  const siteClass =
    decided.siteClass === undefined && AUTO_RUNS_OFF_SENSITIVE_SITES.has(decided.reason!)
      ? classifySensitiveSite(input.pageUrl ?? '')
      : null;
  return {
    ...decided,
    ...(destructive ? { destructive: true as const } : {}),
    ...(finalSubmit ? { finalSubmit: true as const } : {}),
    ...(runsCode ? { runsCode: true as const } : {}),
    ...(siteClass ? { siteClass } : {}),
  };
}

const AUTO_RUNS_OFF_SENSITIVE_SITES: ReadonlySet<AlwaysAskReason> = new Set<AlwaysAskReason>([
  'publish',
  'upload',
  'terms',
  'download',
  'tab_management',
]);

const DESTRUCTIVE_CONTROL = new RegExp(
  [
    String.raw`\b(delete|remove|trash|discard|erase|wipe|unsubscribe|deactivate|merge|terminate|revoke|uninstall)\b`,
    String.raw`\bclose (my |your |the |this )?account\b|\bclear (all|everything|history|data|my data)\b`,
    String.raw`\bcancel (my |your |the |this )?(subscription|order|account|membership|booking|reservation|plan)\b`,
    String.raw`\b(eliminar|borrar|quitar|darse de baja|supprimer|retirer|se d(é|e)sabonner|l(ö|oe)schen|entfernen|abbestellen|elimina|rimuovi|annulla iscrizione|excluir|remover|cancelar assinatura|verwijderen)\b`,
    '削除|取り消す|退会|解約|删除|移除|取消订阅|退订|삭제|제거|구독 취소',
  ].join('|'),
  'i',
);

/** Whether a control's label names deleting, removing or cancelling something (the destructive rule). */
export function namesDestructiveControl(label: string): boolean {
  return DESTRUCTIVE_CONTROL.test(label);
}

const FINAL_SEND_CONTROL =
  /\b(submit|send|post|publish|place|finish|complete|register|sign up|book|reply|share)\b|\bapply\b(?!\s+(?:a\s+|the\s+)?(?:coupon|code|promo|discount|voucher|gift|filters?|changes|settings|theme))/i;

/**
 * The step sends the finished thing: a click on a control named for sending (Submit, Send, Apply,
 * Post), or Enter in a message field. A Next, a Continue, a Save or a control with no name moves the
 * task along and asks nothing (owner direction 2026-12-12, D-2026-12-12-04).
 */
function sendsFinally(input: ActionApprovalInput): boolean {
  const channel = channelOf(input.toolName);
  const target = parseSignature(input.targetSignature);
  const named = (control: SignatureParts): boolean =>
    FINAL_SEND_CONTROL.test(targetLabel(control)) ||
    labelParts(control).some((part) => isMessageName(part)) ||
    // A form submit with no readable name may be the final one: it is asked about, not guessed.
    (input.activation?.submitsForm === true && targetLabel(control).trim() === '');
  if (channel === 'key' || channel === 'type') {
    const submitter = parseSignature(input.activation?.submitter);
    if (submitter) return named(submitter);
    return sendsByKeyboard(input, target);
  }
  return target !== null && named(target);
}

/**
 * Names that end an account or wipe its data, held even where no other rule asks. Removing a cart item
 * or a coupon stays a routine, reversible edit.
 */
const ACCOUNT_DESTRUCTIVE_CONTROL =
  /\b(close|delete|terminate|cancel|deactivate) (my |your |the |this )?(account|subscription|membership|workspace|organization)\b|\b(terminate|uninstall|wipe|erase)\b|\bclear (all|everything|history|data|my data)\b/i;

function destroysAccountData(input: ActionApprovalInput): boolean {
  const pressed = parseSignature(input.targetSignature);
  return pressed !== null && ACCOUNT_DESTRUCTIVE_CONTROL.test(targetLabel(pressed));
}

/** A click or an Enter that presses a control, the gestures a destructive name is judged for. */
function pressesControl(input: ActionApprovalInput): boolean {
  const channel = channelOf(input.toolName);
  return (
    (channel === 'click' && input.args['button'] !== 'right') ||
    (channel === 'key' && pressesEnter(input))
  );
}

/** The control a click or an Enter presses deletes, removes or cancels something of the person's. */
function destroysData(input: ActionApprovalInput): boolean {
  const channel = channelOf(input.toolName);
  const pressed =
    channel === 'key' && pressesEnter(input)
      ? parseSignature(input.activation?.submitter)
      : parseSignature(input.targetSignature);
  return pressed !== null && DESTRUCTIVE_CONTROL.test(targetLabel(pressed));
}

/** A download whose address names a program or a script, or that has no readable address at all. */
function downloadRunsCode(input: ActionApprovalInput): boolean {
  const addresses = [input.args['url'], input.activation?.url].filter(
    (address) => address !== undefined && address !== null,
  );
  return addresses.length === 0 || addresses.some((address) => isDangerousDownloadUrl(address));
}

/** The kinds of JavaScript dialog a page can raise. */
export type PageDialogType = 'alert' | 'confirm' | 'prompt' | 'beforeunload';

/** The reasons a dialog keeps from the step that raised it; any other step's dialog asks as a send. */
const DIALOG_KEEPS_REASON: ReadonlySet<AlwaysAskReason> = new Set<AlwaysAskReason>([
  'authentication',
  'authorization',
  'permission_change',
  'sensitive_site',
  'history_navigation',
  'reload',
  'tab_management',
]);

// A page question that sends something for the person beyond a form's own submit: emailing or notifying
// people. Read only in a dialog's words, where "email all 200 subscribers" is a send.
const DIALOG_SEND_WORDS =
  /\b(?:e-?mail|notify|message|text|dm|tell|alert|announce to)\s+(?:all|every|everyone|them|the|your|their|\d+|subscribers|followers|customers|contacts|members|users|people)\b/iu;
// Money a dialog names in words a price rule does not read: a bid, a spend or a cost beside a number,
// credits, coins, tokens or points with a number, a crypto amount, or an amount spelled out.
const DIALOG_MONEY_WORDS = new RegExp(
  [
    String.raw`\b(?:bid|bids|bidding|spend|spending|costs?|charged?|charges|pay(?:s|ing)?|paid|wire|offer|tip)\b[^.?!]{0,40}\d`,
    String.raw`\d[\d.,]*\s*(?:credits?|coins?|tokens?|points?|gems?)\b`,
    String.raw`\b(?:credits?|coins?|tokens?|points?)\b[^.?!]{0,20}\d`,
    String.raw`\d[\d.,]*\s*(?:btc|eth|usdt|usdc|sol|xrp|doge|bitcoins?|ether)\b`,
    String.raw`\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million)[\w-]*\s+(?:dollars?|euros?|pounds?|rupees?|yen|bucks|francs?|pesos?)\b`,
    String.raw`\b(?:bid|bids)\b[^.?!]{0,40}\bbinding\b`,
  ].join('|'),
  'iu',
);
// A number beside a verb that moves or commits value. Read in a confirm or a prompt only, where a
// missed money word would otherwise let Auto answer OK: "Approve 25 to be paid to Lee?", "Unlock this
// chapter for 50 diamonds?". A "Send <n> <TICKER>" names a currency whatever the ticker is.
const DIALOG_VALUE_VERB_NUMBER =
  /\b(?:send|approve|offer|unlock|transfer|wire|pay|paid)\b[^.?!]{0,40}\d|\d[\d.,]*[^.?!]{0,30}\b(?:paid|transferred|wired)\b/iu;
const DIALOG_SEND_TICKER = /\b[Ss]end\s+\d[\d.,]*\s*[A-Z]{2,6}\b/u;
const DIALOG_CURRENCY_MARK =
  /[$\u20ac\u00a3\u00a5\u20b9\u20a9\u20bd\u20ba\u20bf]|\b(?:usd|eur|gbp|inr|jpy|cny|aud|cad|chf|krw|brl|mxn)\b/iu;
const DIALOG_ORDER_WORDS = /\bplace\b[^.?!]{0,40}\border\b|\border\b[^.?!]{0,40}\bfor\s+\S*\d/iu;
const DIALOG_SUBSCRIPTION_WORDS =
  /\b(subscribe|subscription|membership|free trial|recurring|renew(?:al|s)?|upgrade|donat(e|ion))\b/iu;

/**
 * What answering OK to a page's own question (a confirm or a leave-page question) commits, as an
 * approval requirement. It starts from the step that raised it, so the confirm after "Delete contact"
 * is a delete, and the dialog's words, read after NFKC and look-alike folding, can only add to it: an
 * order, a purchase or a price charged makes it a purchase or a payment, a billing period or a
 * subscribing word a subscription, a delete or a send asks as one, and both can hold at once. Leaving
 * a page with unsaved changes asks as leaving the page. On a bank, a health portal or another
 * sensitive-class site, judged by every address the dialog belongs to (the frame's and the tab's), the
 * person is asked on a card every time, whatever their words said (`askEveryTime`).
 */
export function dialogRequirement(input: {
  readonly type: PageDialogType;
  readonly message: string;
  readonly pageUrls: ReadonlyArray<string | null | undefined>;
  readonly trigger: ActionApprovalRequirement | null;
  /** The page's words ran past what the rules read: the unread part may hold money, so a card decides. */
  readonly truncated?: boolean;
}): ActionApprovalRequirement {
  const judged = judgeDialogText(input);
  return input.truncated && judged.alwaysAsk ? { ...judged, askEveryTime: true } : judged;
}

function judgeDialogText(input: {
  readonly type: PageDialogType;
  readonly message: string;
  readonly pageUrls: ReadonlyArray<string | null | undefined>;
  readonly trigger: ActionApprovalRequirement | null;
}): ActionApprovalRequirement {
  const text = readableForRules(input.message);
  const trigger = input.trigger?.alwaysAsk ? input.trigger : null;
  const siteClass =
    trigger?.siteClass ??
    input.pageUrls.map((url) => classifySensitiveSite(url ?? '')).find((found) => found !== null) ??
    undefined;
  const onSensitiveSite = siteClass ? { siteClass, askEveryTime: true as const } : {};
  const commit = classifyCommitName(text);
  if (
    trigger?.reason === 'purchase' ||
    commit === 'commit' ||
    PURCHASE_COMPLETING_LABEL.test(text) ||
    PURCHASE_COMPLETING_INTERNATIONAL.test(text) ||
    SUBMIT_ORDER_LABEL.test(text) ||
    DIALOG_ORDER_WORDS.test(text)
  )
    return { alwaysAsk: true, reason: 'purchase', ...onSensitiveSite };
  if (
    trigger?.reason === 'commitment' ||
    commit === 'conditional' ||
    recurringIn(text) ||
    DIALOG_SUBSCRIPTION_WORDS.test(text)
  )
    return { alwaysAsk: true, reason: 'commitment', ...onSensitiveSite };
  const question = input.type !== 'alert';
  if (
    trigger?.reason === 'payment' ||
    PAYMENT_CONTROL.test(text) ||
    chargesIn(text) ||
    DIALOG_MONEY_WORDS.test(text) ||
    (question &&
      (DIALOG_VALUE_VERB_NUMBER.test(text) ||
        DIALOG_SEND_TICKER.test(text) ||
        DIALOG_CURRENCY_MARK.test(text)))
  )
    return { alwaysAsk: true, reason: 'payment', ...onSensitiveSite };
  const destructive = trigger?.destructive === true || DESTRUCTIVE_CONTROL.test(text);
  const finalSubmit =
    trigger?.finalSubmit === true || FINAL_SEND_CONTROL.test(text) || DIALOG_SEND_WORDS.test(text);
  const reason: AlwaysAskReason =
    input.type === 'beforeunload' && !destructive && !finalSubmit
      ? 'history_navigation'
      : trigger?.reason && DIALOG_KEEPS_REASON.has(trigger.reason) && !destructive && !finalSubmit
        ? trigger.reason
        : 'publish';
  // A question no rule above classifies but that holds a number may be money in words no list has:
  // it costs one card, never a payment answered by Auto.
  const unclassifiedNumber =
    question && reason === 'publish' && !destructive && !finalSubmit && /\p{Nd}/u.test(text);
  return {
    alwaysAsk: true,
    reason,
    ...(destructive ? { destructive: true as const } : {}),
    ...(finalSubmit ? { finalSubmit: true as const } : {}),
    ...(trigger?.runsCode ? { runsCode: true as const } : {}),
    ...onSensitiveSite,
    ...(unclassifiedNumber ? { askEveryTime: true as const } : {}),
  };
}

/**
 * The stricter of two requirements for one step, read against two addresses (a frame's document and
 * the page around it): a step either one asks about asks, money outranks any other reason, and every
 * flag that tightens the answer (a sensitive class, a card every time, a delete, a final send, code
 * that runs) carries over.
 */
export function stricterRequirement(
  a: ActionApprovalRequirement,
  b: ActionApprovalRequirement,
): ActionApprovalRequirement {
  if (!a.alwaysAsk) return b.alwaysAsk ? b : a;
  if (!b.alwaysAsk) return a;
  // Money first; then a reason Auto always stops for (signing in, granting access, a permission);
  // then anything else Auto stops for; a selection or an unidentified control never outranks those.
  const weight = (requirement: ActionApprovalRequirement): number => {
    const reason = requirement.reason;
    // A purchase is refused outright, and a protected field is handed over: neither may be softened
    // into a reason the person can approve on a card.
    if (reason === 'purchase') return 6;
    if (reason === 'sensitive_input') return 5;
    if (reason && MONEY_REASONS.has(reason)) return 4;
    if (reason && asksInAutoMode({ alwaysAsk: true, reason })) return 3;
    if (asksInAutoMode(requirement)) return 2;
    return reason === 'selection' || reason === 'unidentified_input' ? 0 : 1;
  };
  const base = weight(b) > weight(a) ? b : a;
  const other = base === a ? b : a;
  return {
    ...base,
    ...(!base.siteClass && other.siteClass ? { siteClass: other.siteClass } : {}),
    ...(other.askEveryTime ? { askEveryTime: true as const } : {}),
    ...(other.destructive ? { destructive: true as const } : {}),
    ...(other.finalSubmit ? { finalSubmit: true as const } : {}),
    ...(other.runsCode ? { runsCode: true as const } : {}),
  };
}

const MONEY_REASONS: ReadonlySet<string> = new Set([
  'purchase',
  'payment',
  'commitment',
  'sensitive_input',
]);

/**
 * Whether the person's approval of the step that raised a dialog also answers the dialog (D-2026-12-13-02,
 * one card per approved delete): the step asked and was approved, the dialog is
 * of the same kind (its words added nothing the step was not), and it is not on a sensitive-class
 * site, where a dialog always has its own card. Money in the dialog (a purchase, a payment, a
 * subscription) is never covered, whatever the step was, and neither is a dialog that both deletes and
 * sends.
 */
export function triggerApprovalCoversDialog(
  trigger: ActionApprovalRequirement | null,
  dialog: ActionApprovalRequirement,
): boolean {
  if (!trigger?.alwaysAsk || dialog.askEveryTime || dialog.siteClass !== undefined) return false;
  if (MONEY_REASONS.has(dialog.reason ?? '') || MONEY_REASONS.has(trigger.reason ?? ''))
    return false;
  if (dialog.destructive && dialog.finalSubmit) return false;
  if (dialog.destructive && !trigger.destructive) return false;
  if (dialog.finalSubmit && !trigger.finalSubmit) return false;
  if (dialog.runsCode && !trigger.runsCode) return false;
  if (dialog.reason !== 'publish' && dialog.reason !== trigger.reason) return false;
  return true;
}

const COMMIT_STRICTNESS = (requirement: ActionApprovalRequirement): number =>
  !requirement.alwaysAsk ? 0 : requirement.reason === 'purchase' ? 2 : 1;

/**
 * The model's own declaration of what an activating action commits (`commits`). It is an argument of
 * the model's call and is never read from the page; an injected page can at most make the model
 * under-declare, which only removes this extra backstop and none of the rules above. `money` and
 * `order` hand the step to the person; `recurring` and `message` need one confirmation at least;
 * `none` and `unknown` change nothing, and nothing here lowers a decision.
 */
function tightenByDeclaration(
  input: ActionApprovalInput,
  decided: ActionApprovalRequirement,
): ActionApprovalRequirement {
  const declared = declaredCommitOf(input.args['commits']);
  if (declared === undefined || declared === 'none' || declared === 'unknown') return decided;
  // Every tool that can press, submit, type into or run something on a control honours it, whatever
  // the key, the gesture or the distance: the model knows what a shortcut or a slider commits.
  const channel = TOOL_CHANNELS[input.toolName];
  const activating =
    (channel !== undefined && ACTIVATING_CHANNELS.includes(channel)) || channel === 'site';
  if (!activating || (channel === 'click' && input.args['button'] === 'right')) return decided;
  const needed: ActionApprovalRequirement =
    declared === 'money' || declared === 'order'
      ? { alwaysAsk: true, reason: 'purchase' }
      : declared === 'recurring'
        ? { alwaysAsk: true, reason: 'commitment' }
        : { alwaysAsk: true, reason: 'publish' };
  return COMMIT_STRICTNESS(needed) > COMMIT_STRICTNESS(decided) ? needed : decided;
}

function decide(input: ActionApprovalInput): ActionApprovalRequirement {
  const { toolName } = input;
  // A tool that is not classified in TOOL_CHANNELS has not been routed through the one rule for
  // activating a control: it asks until it is.
  if (
    BROWSER_TOOL_DEFINITIONS.some((tool) => tool.function.name === toolName) &&
    !(toolName in TOOL_CHANNELS)
  )
    return { alwaysAsk: true, reason: 'unidentified_input' };
  if (!BROWSER_TOOL_DEFINITIONS.some((tool) => tool.function.name === toolName)) {
    throw new Error(`Unsupported browser action: ${toolName}`);
  }
  // A download the task starts on a site it may act on is allowed and kept. Chrome's own protection
  // still applies; the person is asked only for a file type that can run code.
  if (toolName === 'download_file') return { alwaysAsk: true, reason: 'download' };
  if (toolName === 'upload_file') return { alwaysAsk: true, reason: 'upload' };
  for (const destination of destinationUrls(input)) {
    const requirement = destinationRequirement(destination, input.approvedDestinations);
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
  if (toolName === 'call_site_tool') {
    // A tool the site registers can place an order or submit a card form: its name is judged by the
    // commit words like a button's, and a commit is handed to the person, never run on a card.
    const toolLabel = String(input.args['name'] ?? '')
      .replace(/[_.-]+/gu, ' ')
      .replace(/([a-z])([A-Z])/gu, '$1 $2');
    return input.activation?.holdsPayment === true ||
      classifyCommitName(toolLabel) === 'commit' ||
      (SITE_TOOL_COMMIT.test(toolLabel) && !SITE_TOOL_READ.test(toolLabel)) ||
      purchaseByWords({ tag: 'button', role: '', type: '', name: '', label: toolLabel }, true)
      ? { alwaysAsk: true, reason: 'purchase' }
      : { alwaysAsk: true, reason: 'site_tool' };
  }
  if (toolName === 'discover_site_tools') return ASK_NOT_REQUIRED;

  const target = parseSignature(input.targetSignature);
  const gestures = channelOf(toolName) === 'gesture';
  // A key with no target, read with nothing focused: it lands on the document and can only scroll it.
  const nothingFocused =
    channelOf(toolName) === 'key' && target === null && input.focusUnreadable === false;
  // A drag or swipe that starts and ends on the same element, or barely moves, presses it: it is
  // decided as a click on the source.
  const gestureClick = gestureIsClick(input);
  const targets = gestures
    ? gestureClick
      ? [parseSignature(input.sourceSignature)]
      : [parseSignature(input.sourceSignature), parseSignature(input.destinationSignature)]
    : [target];
  const acts =
    channelOf(toolName) === 'click' ||
    channelOf(toolName) === 'type' ||
    channelOf(toolName) === 'hover' ||
    channelOf(toolName) === 'key' ||
    channelOf(toolName) === 'select' ||
    gestures;
  // Pressing, submitting or running a shortcut on a control: a click, Enter or Space, a tap. Typing
  // without Enter and hovering press nothing; the press that follows is judged on its own.
  const activates =
    acts &&
    (channelOf(toolName) === 'click' ||
      activatesFocusedControl(toolName, input.args) ||
      gestureClick);
  if (acts && targets.some((entry) => targetsFileInput(input, entry))) {
    return { alwaysAsk: true, reason: 'upload' };
  }
  // The word list for passwords, card numbers and the like is about what is typed into a field; a
  // button that says "Pay with credit card" or a radio that says "One-time purchase" is judged by
  // the commit rules below.
  if (
    (channelOf(toolName) === 'type' ||
      channelOf(toolName) === 'key' ||
      channelOf(toolName) === 'select') &&
    targets.some((entry) => entry !== null && isTextEntry(entry) && targetsSensitiveField(entry))
  ) {
    return { alwaysAsk: true, reason: 'sensitive_input' };
  }
  if (
    acts &&
    !['type', 'key', 'select'].includes(channelOf(toolName) ?? '') &&
    targets.some((entry) => entry?.type === 'password')
  ) {
    return { alwaysAsk: true, reason: 'sensitive_input' };
  }
  if (acts && targets.some((entry) => completesPurchase(entry, !isRealLink2(entry, input)))) {
    return { alwaysAsk: true, reason: 'purchase' };
  }
  // Where money is entered: a card or bank field, a processor's frame, a checkout address (in any
  // shipped language), or a submit inside a form that holds a card or posts to a processor.
  const paymentContext =
    input.pagePaymentSignal === true ||
    input.activation?.holdsPayment === true ||
    isCheckoutPage(input.pageUrl);
  // The cart steps that are reversible stay silent on every page kind, the payment page included, and
  // they are settled before any rule that could ask: add to cart (a price in the label or not),
  // quantity, remove, apply a coupon, choose a shipping method, edit an address, continue to a named
  // step that does not charge. The way in to a checkout is routine on a cart and a product page, and
  // not on the payment page itself, where the same word is the way out.
  const entryAllowed =
    input.pagePaymentSignal !== true &&
    input.activation?.holdsPayment !== true &&
    (!isCheckoutPage(input.pageUrl) || isCartPage(input.pageUrl));
  const cartEdits = paymentContext || isCartPage(input.pageUrl);
  const routineOf = (entry: SignatureParts, allowEntry = entryAllowed): boolean =>
    routineShopControl(entry, {
      entryAllowed: allowEntry,
      cartEdits,
      choice: input.nearby?.choice === true,
    });
  // Submitting a form that holds payment is the purchase, whatever the button says: an "Apply coupon"
  // that is a submit of the card form sends the card.
  if (activates && input.activation?.holdsPayment === true && input.activation.submitsForm === true)
    return { alwaysAsk: true, reason: 'purchase' };
  // What the control's names commit to, on any page: buy, pay, rent, reorder, a final checkout and
  // every wallet button, and any price or billing period on a control that presses, are handed to
  // the person; subscribe, join, upgrade, a trial, donate, tip and bid are the same with a price, a
  // billing period or a payment in sight, and otherwise one confirmation naming the control and the
  // site (`commitment`), never silent.
  if (activates) {
    const moneyNearby = nearbyMoney(input.nearby);
    // Enter in a field presses the form's default submit button: it is judged as a click on it.
    const submitter =
      pressesEnter(input) && channelOf(toolName) === 'key'
        ? parseSignature(input.activation?.submitter)
        : null;
    for (const entry of submitter ? [...targets, submitter] : targets) {
      if (!entry) continue;
      const value = valueControlRequirement(entry, input.nearby);
      if (value === 'commitment') return { alwaysAsk: true, reason: 'commitment' };
      if (value === null) continue;
      if (!isCommitCandidate(entry)) continue;
      if (routineOf(entry)) continue;
      // A control in the container of a card form (its fields named beside it) sends that form.
      if (
        CARD_FIELD_WORDS.test(input.nearby?.container ?? '') &&
        (isButtonLike(entry) || isSubmitControl(entry)) &&
        !routineOf(entry)
      )
        return { alwaysAsk: true, reason: 'purchase' };
      const commit = commitOfControl(
        entry,
        paymentContext,
        isRealLink(entry, input),
        moneyNearby,
        nearbyRecurring(input.nearby),
        // A link on a cart is not held: it leads on. On a checkout or a payment page it is.
        paymentContext &&
          (input.pagePaymentSignal === true ||
            input.activation?.holdsPayment === true ||
            isCheckoutOnlyPage(input.pageUrl)),
      );
      if (commit === 'purchase') return { alwaysAsk: true, reason: 'purchase' };
      if (commit === 'commitment') return { alwaysAsk: true, reason: 'commitment' };
    }
  }
  // Agreeing to a payment provider's billing agreement lets the merchant charge on demand: it is a
  // recurring commit (one confirmation), whatever the button says ("Agree & Continue"). It never outranks
  // the payment page: where a card is entered or the page is a payment step, the step is the person's.
  if (
    activates &&
    BILLING_AGREEMENT_PAGE.test(input.pageUrl ?? '') &&
    targets.some((entry) => entry !== null && AGREEMENT_WORDS.test(labelParts(entry).join(' ')))
  )
    return paymentContext
      ? { alwaysAsk: true, reason: 'purchase' }
      : { alwaysAsk: true, reason: 'commitment' };
  // "Submit order" ends a purchase on a checkout page. On any other page it is the label of a form
  // (a pizza order form, a request form) that takes no payment: it is sent like any form, after one
  // confirmation, not handed to the user as a purchase.
  if (
    acts &&
    (isCheckoutPage(input.pageUrl) || input.pagePaymentSignal === true) &&
    targets.some(
      (entry) =>
        entry !== null && isActivatable(entry) && SUBMIT_ORDER_LABEL.test(targetLabel(entry)),
    )
  ) {
    return { alwaysAsk: true, reason: 'purchase' };
  }
  // A payment page is one that holds a card or bank field, a processor's card frame, or is a checkout
  // step by its address; a wallet button or a visible total alone does not make one. On it the control
  // that commits money is handed to the person: any button, link or click target that is not a routine
  // shop word, and any form submit that is not one. When the commit control cannot be told from a
  // routine one (an unnamed or oddly named button), it is a purchase. Enter in a field submits the
  // form, so it is held to the same bar.
  if (acts && paymentContext) {
    if (pressesEnter(input) && channelOf(toolName) !== 'click') {
      // Enter submits the form the field is in: judged by that form, not by the page. A form that
      // holds payment, or one that could not be read, is the purchase; a search or a filter (GET) and
      // a quantity or coupon form that takes no card are not.
      const form = input.activation;
      if (
        form === undefined ||
        form === null ||
        form.holdsPayment === true ||
        (input.pagePaymentSignal === true &&
          form.submitsForm === true &&
          (form.method ?? '').toLowerCase() !== 'get')
      )
        return { alwaysAsk: true, reason: 'purchase' };
    }
    // A cart is a payment page only by its address, and an unlisted control on it is not a purchase:
    // what commits there is named by the commit rules above (words, prices, wallets, a form that
    // holds payment). A checkout and a payment page keep the rule for the control nothing names.
    const cartOnlyPage =
      input.pagePaymentSignal !== true &&
      input.activation?.holdsPayment !== true &&
      isCartPage(input.pageUrl) &&
      !isCheckoutOnlyPage(input.pageUrl);
    // Enter (or a typed line break) in a field of a GET form is a search or a filter, on any page.
    const searches =
      pressesEnter(input) &&
      channelOf(toolName) !== 'click' &&
      (input.activation?.method ?? '').toLowerCase() === 'get';
    if (activates && !searches && !cartOnlyPage) {
      const submits = input.activation?.submitsForm === true || targets.some(isSubmitControl);
      // A cart is a payment page only by its address: its links lead on to pages, so there only the
      // controls that press (buttons, submits) are held; on a real checkout every candidate is.
      const cartOnly =
        input.pagePaymentSignal !== true &&
        input.activation?.holdsPayment !== true &&
        isCartPage(input.pageUrl);
      const commits = targets.some(
        (entry) =>
          entry !== null &&
          isCommitCandidate(entry) &&
          (!cartOnly || isButtonLike(entry) || isSubmitControl(entry)),
      );
      const routine = targets.length > 0 && targets.every((e) => e !== null && routineOf(e));
      if ((submits || commits) && !routine) return { alwaysAsk: true, reason: 'purchase' };
    }
  }
  // A file the task downloads is allowed and kept; one that can run code asks.
  if (
    (channelOf(toolName) === 'click' || pressesEnter(input) || gestureClick) &&
    input.activation?.kind === 'download'
  ) {
    return { alwaysAsk: true, reason: 'download' };
  }
  // Choosing an option in a dropdown acts on the control as well (a role, a permission, a plan).
  if (acts) {
    for (const entry of targets) {
      // Removing an item from a cart or a coupon from an order is reversible, whatever the word.
      if (entry && routineOf(entry, entryAllowed || !paymentContext)) continue;
      const reason = entry && controlApprovalReason(entry, isRealLink2(entry, input));
      // Choosing among options ("One-time purchase", "Credit card") pays nothing; the commit rules
      // above judged any money in the choice.
      if (reason === 'payment' && entry && choosesAmongOptions(entry)) continue;
      if (reason) return { alwaysAsk: true, reason };
    }
  }
  const opened = activationUrl(input);
  const openedRequirement = opened
    ? destinationRequirement(opened, input.approvedDestinations)
    : null;
  if (openedRequirement) return openedRequirement;
  if (sendsByKeyboard(input, target)) return { alwaysAsk: true, reason: 'publish' };
  // A form that is sent to a server is a consequential step whatever its button says: "Apply",
  // "Next", an icon. Only a GET form, which is a search or a filter, is routine.
  if (
    (channelOf(toolName) === 'click' ||
      gestureClick ||
      (channelOf(toolName) === 'key' && (pressesEnter(input) || pressesSpace(input))) ||
      typesLineBreak(toolName, input.args)) &&
    input.activation?.submitsForm === true &&
    !['get', 'dialog'].includes((input.activation.method ?? '').toLowerCase()) &&
    // Adding to a cart, applying a coupon and the like are forms too, and reversible.
    !(
      targets.length > 0 &&
      targets.every(
        (e) =>
          e !== null &&
          routineOf(e, entryAllowed || !paymentContext) &&
          !ALERT_OPT_IN.test(targetLabel(e)),
      )
    )
  ) {
    return { alwaysAsk: true, reason: 'publish' };
  }
  // Whatever it is called, a button inside a dialog answers a question the page asked: delete?
  // leave? agree? Closing and declining are the only answers that need no confirmation.
  // A routine step (add to cart, a size, the way into the checkout, a date in a picker) is checked
  // first: a cart drawer, a quick-add and a date picker are all dialogs.
  if (
    (channelOf(toolName) === 'click' ||
      gestureClick ||
      (channelOf(toolName) === 'key' && pressesEnter(input))) &&
    input.activation?.inDialog === true &&
    targets.some((entry) => entry !== null && answersDialog(entry)) &&
    !targets.some((entry) => entry && BENIGN_DIALOG_LABEL.test(targetLabel(entry))) &&
    !targets.every((entry) => entry !== null && (routineOf(entry) || choosesWithinDialog(entry)))
  ) {
    return { alwaysAsk: true, reason: 'publish' };
  }

  // Console and network reads show tokens, cookies and response bodies, so on
  // a sensitive site they ask like every other step. Handing the page to the
  // user is the one tool that never needs a question.
  if (toolName === 'ask_user_to_take_over') return ASK_NOT_REQUIRED;

  const siteClass = classifySensitiveSite(input.pageUrl);
  // Console and network reads show tokens and cookies, so on a sensitive site they ask even
  // when the site is approved.
  if (
    siteClass &&
    (input.sensitiveSiteApproved !== true ||
      toolName === 'read_console' ||
      toolName === 'read_network')
  )
    return { alwaysAsk: true, reason: 'sensitive_site', siteClass };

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
    !(pressesNavigationKey(input) && !navigationKeyNeedsTarget(input, target)) &&
    (targets.some(
      (entry) =>
        (!entry && !nothingFocused) ||
        (entry && !isSearchField(entry) && !targetLabel(entry).trim()),
    ) ||
      !pageUrl ||
      (pageUrl.protocol !== 'https:' && pageUrl.protocol !== 'http:'))
  ) {
    return { alwaysAsk: true, reason: 'unidentified_input' };
  }
  if (channelOf(toolName) === 'select') return { alwaysAsk: true, reason: 'selection' };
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
        ? `This is ${SITE_CLASS_LABEL[requirement.siteClass]}, so this step needs your approval.`
        : 'This is a sensitive or local site, so this step needs your approval.';
    case 'authorization':
      return 'This page grants another app access to an account.';
    case 'authentication':
      return 'Signing in or verifying identity always needs your approval.';
    case 'payment':
      return 'This control may make a payment or move money.';
    case 'publish':
      return 'This sends a form or message to the site, or publishes or deletes content.';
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
    case 'commitment':
      return 'This may start a subscription, a membership, a trial or a donation.';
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
