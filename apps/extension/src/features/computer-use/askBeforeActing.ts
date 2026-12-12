import type { AlwaysAskReason } from './approvalPolicy';

export const ASK_BEFORE_ACTING_KEY = 'agi_cu_ask_before_acting';

export type BrowserPermissionMode = 'ask' | 'auto' | 'full' | 'yolo';

export const DEFAULT_BROWSER_PERMISSION_MODE: BrowserPermissionMode = 'auto';

const AUTO_STORED_VALUE = 'auto';

// The key predates Auto: true meant Ask first and false meant Full access, so
// those stored values keep their meaning and anything else is the Auto default.
export function readBrowserPermissionMode(stored: unknown): BrowserPermissionMode {
  if (stored === 'always-approve') return 'yolo';
  if (stored === true) return 'ask';
  if (stored === false) return 'full';
  return DEFAULT_BROWSER_PERMISSION_MODE;
}

export function browserPermissionModeToStored(mode: BrowserPermissionMode): boolean | string {
  if (mode === 'yolo') return 'always-approve';
  if (mode === 'ask') return true;
  if (mode === 'full') return false;
  return AUTO_STORED_VALUE;
}

export interface ActionApprovalContext {
  alwaysAsk: boolean;
  reason?: AlwaysAskReason;
  crucial: boolean;
  mode: BrowserPermissionMode;
  allowedForTask: boolean;
  readsOnly: boolean;
  siteApproved: () => Promise<boolean>;
}

// Full access promises to act without asking on approved sites only; a page
// reached through a one-time grant or a navigation still asks. Auto acts on the
// sites this task was given and stops only for a crucial action.
export async function actionNeedsApproval(context: ActionApprovalContext): Promise<boolean> {
  if (context.mode === 'yolo') {
    return (
      (context.alwaysAsk && (context.reason !== 'selection' || context.crucial)) ||
      !(await context.siteApproved().catch(() => false))
    );
  }
  if (context.alwaysAsk && (context.mode !== 'auto' || context.crucial)) return true;
  if (context.allowedForTask || context.readsOnly) return false;
  if (context.mode === 'ask') return true;
  if (context.mode === 'auto') return false;
  return !(await context.siteApproved().catch(() => false));
}

import { isDangerousDownloadUrl } from '../browser-tools/downloadKind';

export { isDangerousDownloadUrl };

/**
 * A download the user's own message asks for is authorized by that message. Only the request
 * counts: a file the agent decides to fetch by itself still asks.
 */
// A sentence in which the person asks for a file to be downloaded, saved or exported: a request form (an
// imperative, "please", "can you", "I want to", "go and") with the verb and its object. A noun
// ("the download page", "a safe download", "the download size"), a question about downloading, a
// negation ("do not download anything") and an explanation ("how to export the data") do not ask.
const DOWNLOAD_REQUEST =
  /(?:^|[,;:]\s*|\b(?:please|kindly|then|and|also|now|just|first|next|finally|can you|could you|would you|will you|i (?:want|need|would like|wish|'d like|d like) (?:you )?to|help me|go ahead and|make sure (?:you|to)|you (?:should|must|can|may)|to)\s+)(?:(?:also|then|just)\s+)?(?:download\b(?!\s+(?:page|button|link|folder|manager|history|speed|bar|size|time|count|progress|status|error|rate|url|location|options?|section|area|menu|tab|icon)\b)|save (?:a |the |this |that |my |these |those )?(?:copy|file|files|pdf|report|statement|invoice|receipt|document|documents|attachment|attachments)\b|export (?:it|this|that|the|my|a)\b)/iu;
const NEGATED_REQUEST =
  /\b(?:do not|don't|dont|never|without|avoid|stop|no need to|not to|rather than|instead of|refrain from)\b[^.?!]{0,60}\b(?:download|save|export)/iu;
const INFORMATIONAL =
  /\b(?:how (?:to|do|can|should|would|could)|explain|whether|tell me (?:how|what|about|if|whether)|what (?:is|are|does)|why|is it (?:safe|ok|okay|possible))\b[^.?!]{0,80}\b(?:download|save|export)/iu;
const QUESTION_LEAD =
  /^\s*(?:is|are|was|were|does|did|do|what|which|how|why|where|when|who|whose|whats|what's)\b/iu;

export function goalAuthorizesDownload(goal: string): boolean {
  return goal
    .split(/(?<=[.!?])\s+|\n+/u)
    .some(
      (sentence) =>
        !NEGATED_REQUEST.test(sentence) &&
        !INFORMATIONAL.test(sentence) &&
        !QUESTION_LEAD.test(sentence) &&
        DOWNLOAD_REQUEST.test(sentence),
    );
}

/**
 * Whether the person's own message asked for this download, so it proceeds without a question
 * (D-2026-12-09-12). Only `download_file` is read here: its address is the model's argument and is
 * checked by the same type rule as the file it ends in. Never in Ask first, never in YOLO (which does
 * not ask, so it does not download), never for a file that can run code, and never from a summary the
 * model wrote: `goal` is the person's own words.
 */
export function downloadsAskedFor(mode: BrowserPermissionMode, goal: string): boolean {
  return (mode === 'auto' || mode === 'full') && goalAuthorizesDownload(goal);
}

export function downloadAskedFor(input: {
  readonly reason: AlwaysAskReason | undefined;
  readonly toolName: string;
  readonly mode: BrowserPermissionMode;
  readonly url: unknown;
  readonly goal: string;
}): boolean {
  return (
    input.reason === 'download' &&
    input.toolName === 'download_file' &&
    downloadsAskedFor(input.mode, input.goal) &&
    !isDangerousDownloadUrl(input.url)
  );
}

// A sentence in which the person tells AGI to agree to a page's terms or consent on their behalf: a
// request form with tick, check, select, accept or agree and what is agreed to. A question, a negation
// ("do not accept the cookies") and an explanation ("what does the consent box mean") do not agree.
const CONSENT_REQUEST =
  /(?:^|[,;:]\s*|\b(?:yes|please|kindly|then|and|also|now|just|first|next|finally|can you|could you|would you|will you|i (?:want|need|would like|'d like|d like) (?:you )?to|go ahead and|you (?:should|can|may)|to)\s*,?\s+)(?:(?:also|then|just)\s+)?(?:tick|check|select|accept|agree to|give)\b[^.?!]{0,40}\b(?:consent|terms|conditions|agreement|privacy (?:policy|notice)|data (?:policy|notice)|acknowledg\w*|declaration|certif\w*)\b/iu;
const NEGATED_CONSENT =
  /\b(?:do not|don't|dont|never|without|avoid|no need to|not to|rather than|instead of|refrain from|leave)\b[^.?!]{0,60}\b(?:tick|check|select|accept|agree|consent)/iu;
const CONSENT_QUESTION =
  /\b(?:what (?:is|are|does)|explain|whether|why|should i|is it (?:safe|ok|okay))\b[^.?!]{0,80}\b(?:consent|terms|agree|accept)/iu;

export function goalAuthorizesConsent(goal: string): boolean {
  return goal
    .split(/(?<=[.!?])\s+|\n+/u)
    .some(
      (sentence) =>
        !NEGATED_CONSENT.test(sentence) &&
        !CONSENT_QUESTION.test(sentence) &&
        !QUESTION_LEAD.test(sentence) &&
        CONSENT_REQUEST.test(sentence),
    );
}

/**
 * Whether the person's own message already agreed to a terms or consent control, so ticking it asks no
 * second time. Like a requested download: only in Auto and Full access, only for the `terms` reason,
 * and only from `goal`, the person's own words, never from the page or a summary the model wrote.
 */
export function consentAskedFor(input: {
  readonly reason: AlwaysAskReason | undefined;
  readonly mode: BrowserPermissionMode;
  readonly goal: string;
}): boolean {
  return (
    input.reason === 'terms' &&
    (input.mode === 'auto' || input.mode === 'full') &&
    goalAuthorizesConsent(input.goal)
  );
}

// A sentence in which the person tells AGI to send the form it is working on: a request form with
// submit, send or apply and what is sent ("submit the application", "send it", "apply for me"). A
// negation ("don't submit yet"), a question and an explanation do not ask.
const SUBMIT_REQUEST =
  /(?:^|[,;:]\s*|\b(?:yes|please|kindly|then|and|also|now|just|finally|can you|could you|would you|will you|i (?:want|need|would like|'d like|d like) (?:you )?to|go ahead and|you (?:should|can|may)|to)\s*,?\s+)(?:(?:also|then|just)\s+)?(?:submit|send|apply)\b(?:\s+(?:for|to)\s+(?:me|it|this|the job|this job|the role))?(?:\s+(?:it|this|that|the|my|your)\b[^.?!]{0,40})?/iu;
const NEGATED_SUBMIT =
  /\b(?:do not|don't|dont|never|without|avoid|no need to|not to|rather than|instead of|refrain from|before (?:you|i)|until)\b[^.?!]{0,60}\b(?:submit|send|apply)|\b(?:submit|send|apply)\w*\b[^.?!]{0,20}\b(?:yet|later)\b/iu;
const SUBMIT_QUESTION =
  /\b(?:what (?:happens|is|does)|explain|whether|why|should i|how (?:do|to|can))\b[^.?!]{0,80}\b(?:submit|send|apply)/iu;

export function goalAuthorizesSubmit(goal: string): boolean {
  return goal
    .split(/(?<=[.!?])\s+|\n+/u)
    .some(
      (sentence) =>
        !NEGATED_SUBMIT.test(sentence) &&
        !SUBMIT_QUESTION.test(sentence) &&
        !QUESTION_LEAD.test(sentence) &&
        SUBMIT_REQUEST.test(sentence),
    );
}

/**
 * Whether the person's own message already asked AGI to send this form, so pressing its send button
 * asks no second time. Only a plain form submission (`formSubmission`: no payment, no delete, no
 * sign-in, no dialog answer), only in Auto and Full access, and only from the person's own words.
 */
export function submitAskedFor(input: {
  readonly reason: AlwaysAskReason | undefined;
  readonly formSubmission: boolean;
  readonly mode: BrowserPermissionMode;
  readonly goal: string;
}): boolean {
  return (
    input.reason === 'publish' &&
    input.formSubmission &&
    (input.mode === 'auto' || input.mode === 'full') &&
    goalAuthorizesSubmit(input.goal)
  );
}

export function unattendedComposerTask(text: string): string | undefined {
  const command = /^(?:-yolo|--always-approve)(?:\s+|$)/u.exec(text.trimStart());
  return command ? text.trimStart().slice(command[0].length).trim() : undefined;
}

export interface BrowserPermissionModeStorage {
  get(key: string): Promise<Record<string, unknown>>;
  onChanged: {
    addListener(
      listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void,
    ): void;
    removeListener(
      listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void,
    ): void;
  };
}

export interface LiveBrowserPermissionMode {
  readonly current: BrowserPermissionMode;
  /** Reads the stored choice again; a read that fails settles on Ask, never on a looser mode. */
  refresh(): Promise<BrowserPermissionMode>;
  stop(): void;
}

/**
 * The approval mode a running task obeys. The preference can change while the
 * task runs, and a stricter choice must apply to the very next action, not to
 * the next task.
 */
export function trackBrowserPermissionMode(
  initial: BrowserPermissionMode,
  storage: BrowserPermissionModeStorage,
): LiveBrowserPermissionMode {
  let mode = initial;
  let version = 0;
  const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string): void => {
    if (area !== 'local' || !(ASK_BEFORE_ACTING_KEY in changes)) return;
    version += 1;
    mode = readBrowserPermissionMode(changes[ASK_BEFORE_ACTING_KEY]?.newValue);
  };
  storage.onChanged.addListener(onChanged);
  return {
    get current() {
      return mode;
    },
    async refresh() {
      const started = version;
      try {
        const stored = await storage.get(ASK_BEFORE_ACTING_KEY);
        if (version === started) mode = readBrowserPermissionMode(stored[ASK_BEFORE_ACTING_KEY]);
      } catch {
        if (version === started) mode = 'ask';
      }
      return mode;
    },
    stop() {
      storage.onChanged.removeListener(onChanged);
    },
  };
}
