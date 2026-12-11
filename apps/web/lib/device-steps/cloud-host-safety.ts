import 'server-only';

import {
  cloudComputerDisposition,
  webDomainAllowed,
  type CloudComputerActionClass,
  type CloudComputerDisposition,
  type CloudComputerRules,
  type WebDomainRules,
} from '@agiworkforce/cloud-contracts';
import {
  DeviceStepRefused,
  planDeviceStep,
  type DeviceStepRequest,
} from '@agiworkforce/local-runtime-contract';
import type { ToolApprovalPolicy } from '@agiworkforce/types';

import {
  researchDomainAllowed,
  type ResearchDomainPolicy,
} from '@/app/api/llm/v1/chat/completions/lib/research-sources';
import { wakeAgentHome, type AgentHomeSandbox, type AgentHomeWake } from '@/lib/e2b/agent-home';
import {
  agentHomeAddressDenied,
  AGENT_HOME_DENIED_HOST_NAMES,
} from '@/lib/e2b/agent-home-lockdown';

import { CLOUD_HOST_ROOTS, type CloudHostDeclaration } from './cloud-host';
import { cloudHostStepNeedsAssessment } from './cloud-host-steps';
import { inspectCloudHostPage, type ElementFacts, type PageFacts } from './cloud-host-inspect';

/**
 * The cloud computer's safety plane: before a screen step runs, the server
 * reads what it would act on in the page in front (`cloud-host-inspect.ts`) and
 * classes it. The class, the person's rules and the turn's approval level
 * decide the step: it runs, it asks through the approval gate and card, it
 * hands the computer to the person, or it is refused. Page text, tool output
 * and the model's own arguments never loosen that; a page the probe cannot
 * read asks.
 *
 * The probe reads the DOM the page wrote. A page can label a button however it
 * likes, so the classes are a floor for honest pages and a hurdle for hostile
 * ones, not a proof: every form submission asks whatever its label says, and
 * password, card and CAPTCHA fields are recognised by their type and
 * attributes, not their words.
 */

export interface CloudHostSafetyContext {
  toolApprovalPolicy: ToolApprovalPolicy;
  /** The workspace's site rules, the same ones a paired device's browser obeys. */
  siteRules?: ResearchDomainPolicy | null;
}

export interface CloudHostAssessment {
  actionClass: CloudComputerActionClass;
  disposition: CloudComputerDisposition;
  /** Told to the model when the step is refused or handed to the person. */
  message: string | null;
  /** What the step acts on, for the approval card. Page-provided text. */
  target: {
    origin: string | null;
    text: string | null;
    formActionOrigin: string | null;
  } | null;
}

const PURCHASE_WORDS =
  /\b(buy|purchase|pay|payment|checkout|check out|place (your )?order|order now|complete (your )?(order|purchase)|confirm (order|purchase|payment)|subscribe|donate|book now)\b/i;
const SEND_WORDS = /\b(send|post|publish|tweet|reply|share|upload|forward|comment)\b/i;
const ACCOUNT_WORDS =
  /\b((delete|deactivate|close|cancel) (my |your )?(account|subscription)|sign up|create (an |my |your )?account|register|change (my |your )?(password|email)|reset (my |your )?password|i agree|accept( all)?( cookies| terms)?|agree (and|&) continue|accept (and|&) continue|unsubscribe)\b/i;
const CREDENTIAL_AUTOCOMPLETE = /\b(current-password|new-password|one-time-code)\b/;
const CREDENTIAL_NAME = /(otp|2fa|mfa|one.?time|passcode|verification.?code|security.?code)/i;
const PAYMENT_AUTOCOMPLETE = /\bcc-(number|csc|exp|exp-month|exp-year|name)\b/;
const PAYMENT_NAME = /(card.?number|cc-?num|cvv|cvc|card.?code|expiry)/i;
const SEARCH_FIELD_TYPES: ReadonlySet<string> = new Set([
  'search',
  'text',
  'submit',
  'hidden',
  'button',
  'select-one',
]);

function isCredentialField(element: ElementFacts): boolean {
  return (
    element.type === 'password' ||
    CREDENTIAL_AUTOCOMPLETE.test(element.autocomplete) ||
    (element.editable && CREDENTIAL_NAME.test(element.name))
  );
}

function isPaymentField(element: ElementFacts): boolean {
  return (
    PAYMENT_AUTOCOMPLETE.test(element.autocomplete) ||
    (element.editable && PAYMENT_NAME.test(element.name))
  );
}

/** A card number in typed text: 13 to 19 digits, spaces or dashes between, passing Luhn. */
export function containsCardNumber(text: string): boolean {
  for (const match of text.matchAll(/\d[\d -]{11,22}\d/g)) {
    const digits = match[0].replace(/[ -]/g, '');
    if (digits.length < 13 || digits.length > 19) continue;
    let sum = 0;
    for (let index = 0; index < digits.length; index += 1) {
      let digit = Number(digits[digits.length - 1 - index]);
      if (index % 2 === 1) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
    }
    if (sum % 10 === 0) return true;
  }
  return false;
}

function isSubmitControl(element: ElementFacts): boolean {
  if (element.tag === 'button')
    return element.form !== null && ['', 'submit'].includes(element.type);
  return element.tag === 'input' && ['submit', 'image'].includes(element.type);
}

function isSearchForm(form: NonNullable<ElementFacts['form']>): boolean {
  if (form.role === 'search') return true;
  return (
    form.method === 'get' &&
    form.fieldCount <= 4 &&
    form.fieldTypes.every((type) => SEARCH_FIELD_TYPES.has(type))
  );
}

/** What submitting a form does, read from the form and the control's label. */
function formSubmissionClass(
  form: NonNullable<ElementFacts['form']>,
  label: string,
): CloudComputerActionClass {
  if (form.hasPassword) return 'credential';
  if (form.hasPayment || PURCHASE_WORDS.test(label)) return 'purchase';
  if (SEND_WORDS.test(label)) return 'send';
  if (ACCOUNT_WORDS.test(label)) return 'account_change';
  if (isSearchForm(form)) return 'interact';
  return 'submit';
}

/** What activating a control (a click, or Enter or Space on it) does. */
function activationClass(element: ElementFacts): CloudComputerActionClass {
  if (element.captchaFrame) return 'captcha';
  // Choosing a file to give a page is an upload, whatever the control says.
  if (element.tag === 'input' && element.type === 'file') return 'send';
  if (element.frameOrigin !== null || element.tag === 'iframe') return 'unreadable';
  if (isCredentialField(element)) return 'credential';
  if (isPaymentField(element)) return 'payment_details';
  if (isSubmitControl(element) && element.form)
    return formSubmissionClass(element.form, element.text);
  if (PURCHASE_WORDS.test(element.text)) return 'purchase';
  if (ACCOUNT_WORDS.test(element.text)) return 'account_change';
  // A link's label is a destination, not an act; a button's is the act.
  if (element.tag !== 'a' && SEND_WORDS.test(element.text)) return 'send';
  return 'interact';
}

function stricter(
  a: CloudComputerActionClass,
  b: CloudComputerActionClass,
  rules: CloudComputerRules,
): CloudComputerActionClass {
  const order = ['act', 'ask', 'take_over', 'never'];
  const rank = (actionClass: CloudComputerActionClass) =>
    order.indexOf(cloudComputerDisposition(actionClass, { rules }));
  return rank(b) > rank(a) ? b : a;
}

/** Enter on the focused element: a newline in a text area, a submission in a form field. */
function enterClass(focused: ElementFacts): CloudComputerActionClass {
  if (
    focused.tag === 'textarea' ||
    (focused.editable && focused.form === null && focused.tag !== 'input')
  ) {
    // Enter sends in chat composers, and Control or Command with Enter in mail
    // composers; a new line in a text box looks the same, so it asks.
    return 'send';
  }
  if (focused.form && (focused.editable || isSubmitControl(focused))) {
    return formSubmissionClass(focused.form, focused.editable ? '' : focused.text);
  }
  // A field outside any form submits through the page's own script, if at all.
  if (focused.editable) return 'submit';
  return activationClass(focused);
}

export interface ClassifiedStep {
  actionClass: CloudComputerActionClass;
  /** Set when the class needs words of its own for the model. */
  note?: 'filled_password' | 'outside_page';
}

/** Classes one screen step against what the probe read. Pure, for tests and both call sites. */
export function classifyCloudHostScreenStep(
  step: DeviceStepRequest,
  facts: PageFacts,
  rules: CloudComputerRules = {},
): ClassifiedStep {
  // A password the person typed is still in the page: any input could reveal
  // or submit it, so the person finishes this page themselves.
  if (facts.filledPassword) return { actionClass: 'credential', note: 'filled_password' };

  switch (step.tool) {
    case 'device_click':
    case 'device_drag': {
      if (facts.pointAboveViewport) return { actionClass: 'browse' };
      if (!facts.pointInViewport || facts.target === null) return { actionClass: 'unreadable' };
      if (step.tool === 'device_drag') {
        const cls = activationClass(facts.target);
        return { actionClass: cls === 'interact' || cls === 'browse' ? 'interact' : cls };
      }
      return { actionClass: activationClass(facts.target) };
    }
    case 'device_type': {
      const text = step.text ?? '';
      if (!facts.pageHasFocus) return { actionClass: 'unreadable', note: 'outside_page' };
      let cls: CloudComputerActionClass = containsCardNumber(text) ? 'payment_details' : 'interact';
      const focused = facts.focused;
      if (focused) {
        if (focused.frameOrigin !== null || focused.tag === 'iframe') {
          cls = stricter(cls, focused.captchaFrame ? 'captcha' : 'unreadable', rules);
        } else if (isCredentialField(focused)) {
          cls = stricter(cls, 'credential', rules);
        } else if (isPaymentField(focused)) {
          cls = stricter(cls, 'payment_details', rules);
        }
        // xdotool presses Return for a newline, which submits a form field.
        if (/[\r\n]/.test(text)) cls = stricter(cls, enterClass(focused), rules);
        // A space typed on a control that takes no text presses it, as the key step's does.
        if (!focused.editable && text.includes(' ')) {
          cls = stricter(cls, activationClass(focused), rules);
        }
      }
      return { actionClass: cls };
    }
    case 'device_key': {
      const focused = facts.focused;
      const key = step.key ?? '';
      if (!facts.pageHasFocus) {
        return { actionClass: key === 'enter' ? 'unreadable' : 'interact' };
      }
      if (!focused) return { actionClass: 'interact' };
      if (focused.frameOrigin !== null || focused.tag === 'iframe') {
        return { actionClass: focused.captchaFrame ? 'captcha' : 'unreadable' };
      }
      if (isCredentialField(focused)) return { actionClass: 'credential' };
      if (isPaymentField(focused)) return { actionClass: 'payment_details' };
      if (key === 'enter') return { actionClass: enterClass(focused) };
      if (key === 'space' && !focused.editable) return { actionClass: activationClass(focused) };
      return { actionClass: 'interact' };
    }
    default:
      return { actionClass: 'browse' };
  }
}

const CLASS_WORDS: Readonly<Record<CloudComputerActionClass, string>> = {
  browse: 'browse',
  interact: 'click or type',
  submit: 'submit forms',
  send: 'send or post',
  purchase: 'purchase',
  account_change: 'change accounts or accept terms',
  credential: 'enter passwords',
  payment_details: 'enter card details',
  captcha: 'answer CAPTCHAs',
  unreadable: 'act on pages it cannot read',
};

function takeOverMessage(
  actionClass: CloudComputerActionClass,
  origin: string | null,
  note: ClassifiedStep['note'],
): string {
  const where = origin ? ` on ${origin}` : '';
  const why =
    note === 'filled_password'
      ? `The page${where} holds a password the person typed and has not submitted.`
      : actionClass === 'credential'
        ? `This step reaches a password or sign-in code field${where}. Passwords and codes are entered by the person, never by you.`
        : actionClass === 'payment_details'
          ? `This step reaches card or payment details${where}. Payment details are entered by the person, never by you.`
          : actionClass === 'captcha'
            ? `This page${where} shows a CAPTCHA. Never try to solve one.`
            : `This step${where} is one the person does themselves.`;
  return `${why} The step did not run. Stop here and ask the person to take over the computer, do it themselves, and hand control back; then take a screenshot and continue.`;
}

function refusalMessage(
  actionClass: CloudComputerActionClass,
  disposition: CloudComputerDisposition,
  origin: string | null,
  note: ClassifiedStep['note'],
): string | null {
  if (disposition === 'take_over') return takeOverMessage(actionClass, origin, note);
  if (disposition === 'never') {
    return `The person's rule for this agent's computer is never ${CLASS_WORDS[actionClass]}, so this step was refused. Do not try another way to do it; tell the person what you could not do.`;
  }
  return null;
}

const CONTROL_CHARACTER_MESSAGE =
  'Typed text may not hold a tab or another control character: it moves focus or presses keys that were never checked, so this step was refused. Press those keys with the key step instead.';

const CARRIAGE_RETURN = 0x0d;
const LINE_FEED = 0x0a;
const LAST_C0_CONTROL = 0x1f;
const DELETE = 0x7f;

// C0 controls and DEL other than carriage return and line feed. xdotool types
// a tab as the Tab key, which moves focus to a control the step was not
// classed against; the others press keys of their own.
function holdsUncheckedControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === CARRIAGE_RETURN || code === LINE_FEED) continue;
    if (code <= LAST_C0_CONTROL || code === DELETE) return true;
  }
  return false;
}

const OUTSIDE_SITE_RULES_MESSAGE =
  'The page in front is on a site the workspace does not allow, so this step was refused. Open an allowed site with the navigate step instead.';

const UNREAD_UNDER_ALLOW_LIST_MESSAGE =
  'The page in front could not be read, and the workspace allows only some sites, so this step was refused. Open an allowed site with the navigate step instead.';

const BLOCKED_ADDRESS_MESSAGE =
  'That address is blocked on the cloud computer: local, private and cloud-metadata addresses, and sites the workspace does not allow, cannot be opened. The step did not run.';

/** Why the navigate step may not open this address, or null when it may. */
export function cloudHostNavigateRefusal(
  url: string,
  siteRules: ResearchDomainPolicy | null | undefined,
): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return BLOCKED_ADDRESS_MESSAGE;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return BLOCKED_ADDRESS_MESSAGE;
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    AGENT_HOME_DENIED_HOST_NAMES.some((name) => host === name || host.endsWith(`.${name}`)) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    agentHomeAddressDenied(host) ||
    // A bare number is an IPv4 address in another notation (http://2852039166/).
    /^(0x[0-9a-f]+|\d+)$/i.test(host) ||
    !host.includes('.')
  ) {
    return BLOCKED_ADDRESS_MESSAGE;
  }
  if (!researchDomainAllowed(siteRules ?? null, parsed.href)) return BLOCKED_ADDRESS_MESSAGE;
  return null;
}

function assessmentFor(
  actionClass: CloudComputerActionClass,
  host: CloudHostDeclaration,
  ctx: CloudHostSafetyContext,
  facts: PageFacts | null,
  element: ElementFacts | null,
  note?: ClassifiedStep['note'],
): CloudHostAssessment {
  const disposition = cloudComputerDisposition(actionClass, {
    rules: host.rules,
    askEveryTime: ctx.toolApprovalPolicy === 'ask_every_time',
  });
  const origin = facts?.origin ?? null;
  return {
    actionClass,
    disposition,
    message:
      note === 'outside_page' && disposition !== 'take_over' && disposition !== 'never'
        ? null
        : refusalMessage(actionClass, disposition, origin, note),
    target: facts
      ? {
          origin,
          text: element?.text || null,
          formActionOrigin: element?.form?.actionOrigin ?? null,
        }
      : null,
  };
}

function refused(message: string): CloudHostAssessment {
  return { actionClass: 'unreadable', disposition: 'never', message, target: null };
}

/**
 * The refusals a step's own arguments settle, before the computer is woken or
 * the page read. Typed text holding a tab is refused rather than asked about:
 * an approval would be given for the focus before the tab, and the keys after
 * it land on whatever the tab reaches, past any `never` rule for that control.
 */
function argumentRefusal(
  step: DeviceStepRequest,
  ctx: CloudHostSafetyContext,
): CloudHostAssessment | null {
  if (step.tool === 'device_browser_navigate') {
    const refusal = cloudHostNavigateRefusal(step.url ?? '', ctx.siteRules);
    return refusal ? refused(refusal) : null;
  }
  if (step.tool === 'device_type' && holdsUncheckedControlCharacter(step.text ?? '')) {
    return refused(CONTROL_CHARACTER_MESSAGE);
  }
  return null;
}

/**
 * Whether the workspace's site rules allow the page a screen step would act
 * on. The navigate step is checked before it runs, but a link, a drag or a
 * redirect from an allowed page reaches any site, so every screen step is
 * checked against the page actually in front. Under an allow list a page with
 * no site of its own is outside it.
 */
function pageOutsideSiteRules(facts: PageFacts, ctx: CloudHostSafetyContext): boolean {
  return !webDomainAllowed(ctx.siteRules ?? null, facts.url);
}

/**
 * Assesses one step against a woken home. The executor calls this again just
 * before acting, so a page that changed after the gate decided (a later step
 * in the batch, or an approval answered hours later) is read afresh.
 */
export async function assessCloudHostStepOn(
  sandbox: AgentHomeSandbox,
  host: CloudHostDeclaration,
  step: DeviceStepRequest,
  ctx: CloudHostSafetyContext,
  inspect: typeof inspectCloudHostPage = inspectCloudHostPage,
): Promise<CloudHostAssessment> {
  const refusal = argumentRefusal(step, ctx);
  if (refusal) return refusal;
  if (step.tool === 'device_browser_navigate') {
    return assessmentFor('browse', host, ctx, null, null);
  }
  const point =
    step.tool === 'device_click' || step.tool === 'device_drag'
      ? { x: step.x ?? 0, y: step.y ?? 0 }
      : null;
  const read = await inspect(sandbox, point);
  if (!read.ok) {
    // A page that cannot be read may be one outside an allow list.
    return ctx.siteRules && ctx.siteRules.allow.length > 0
      ? refused(UNREAD_UNDER_ALLOW_LIST_MESSAGE)
      : assessmentFor('unreadable', host, ctx, null, null);
  }
  if (pageOutsideSiteRules(read.facts, ctx)) return refused(OUTSIDE_SITE_RULES_MESSAGE);
  const classified = classifyCloudHostScreenStep(step, read.facts, host.rules);
  const element = point ? read.facts.target : read.facts.focused;
  return assessmentFor(classified.actionClass, host, ctx, read.facts, element, classified.note);
}

export interface CloudHostSafetyDeps {
  wake: (host: CloudHostDeclaration, siteRules: WebDomainRules | null) => Promise<AgentHomeWake>;
  inspect: typeof inspectCloudHostPage;
}

const defaultDeps: CloudHostSafetyDeps = {
  wake: (host, siteRules) =>
    wakeAgentHome({
      userId: host.userId,
      agentId: host.agentId,
      planTier: host.planTier,
      conversationId: host.conversationId,
      siteRules,
    }),
  inspect: inspectCloudHostPage,
};

/**
 * The gate's input for one cloud-computer call: null for a step its tool
 * alone decides (screenshots, waits, file and command steps), an assessment
 * otherwise. Navigation is checked without waking the computer.
 */
export async function assessCloudHostCall(
  host: CloudHostDeclaration,
  call: { qualifiedName: string; args: Record<string, unknown> },
  ctx: CloudHostSafetyContext,
  deps: CloudHostSafetyDeps = defaultDeps,
): Promise<CloudHostAssessment | null> {
  if (!cloudHostStepNeedsAssessment(call.qualifiedName)) return null;
  let step: DeviceStepRequest;
  try {
    step = planDeviceStep(call.qualifiedName, call.args, CLOUD_HOST_ROOTS);
  } catch (error) {
    if (error instanceof DeviceStepRefused) return refused(error.message);
    throw error;
  }
  const refusal = argumentRefusal(step, ctx);
  if (refusal) return refusal;
  if (step.tool === 'device_browser_navigate') {
    return assessmentFor('browse', host, ctx, null, null);
  }
  const woken = await deps.wake(host, ctx.siteRules ?? null);
  if (!woken.ok) return refused(woken.message);
  return assessCloudHostStepOn(woken.sandbox, host, step, ctx, deps.inspect);
}
