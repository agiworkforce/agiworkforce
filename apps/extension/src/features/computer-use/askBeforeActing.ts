import {
  readsWithoutActing,
  type ActionApprovalRequirement,
  type AlwaysAskReason,
} from './approvalPolicy';
import { asksInAutoMode } from './crucialActions';

export const ASK_BEFORE_ACTING_KEY = 'agi_cu_ask_before_acting';

export type BrowserPermissionMode = 'ask' | 'auto' | 'yolo';

export const DEFAULT_BROWSER_PERMISSION_MODE: BrowserPermissionMode = 'auto';

const AUTO_STORED_VALUE = 'auto';

// The key predates Auto: true meant Ask first. false was Full access, which asked before more steps
// than Auto does now and was folded into it on 2026-12-12; it reads as Auto like any other value.
export function readBrowserPermissionMode(stored: unknown): BrowserPermissionMode {
  if (stored === 'always-approve') return 'yolo';
  if (stored === true) return 'ask';
  return DEFAULT_BROWSER_PERMISSION_MODE;
}

export function browserPermissionModeToStored(mode: BrowserPermissionMode): boolean | string {
  if (mode === 'yolo') return 'always-approve';
  if (mode === 'ask') return true;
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

// Auto acts on the sites this task was given and stops only for a step that looks unsafe
// (`asksInAutoMode`); Ask first confirms every step that acts.
export async function actionNeedsApproval(context: ActionApprovalContext): Promise<boolean> {
  if (context.mode === 'yolo') {
    return (
      (context.alwaysAsk && (context.reason !== 'selection' || context.crucial)) ||
      !(await context.siteApproved().catch(() => false))
    );
  }
  if (context.alwaysAsk && (context.mode !== 'auto' || context.crucial)) return true;
  // An upload's card is where the person chooses the file: the step carries no file of its own, so
  // without the card it cannot run, whatever the mode or an earlier grant says.
  if (context.reason === 'upload') return true;
  if (context.allowedForTask || context.readsOnly) return false;
  return context.mode === 'ask';
}

/**
 * What `onBeforeAction` resolves when the person approved the step on the card (rather than their
 * words or Auto allowing it). A late page question on such a step may be put to them on a card too.
 */
export const APPROVED_ON_CARD = 'approved-on-card' as const;

export interface BeforeActionInput {
  readonly toolName: string;
  readonly requirement: ActionApprovalRequirement;
  readonly mode: BrowserPermissionMode;
  /** The person's own words for this task, never a summary the model wrote. */
  readonly ownWords: () => string;
  readonly allowedForTask: boolean;
  readonly siteApproved: () => Promise<boolean>;
  /** Shows the card and resolves with the person's answer on it. */
  readonly askOnCard: (card: { identifierEntry: boolean }) => Promise<boolean>;
}

/**
 * The one decision before a browser step acts, shared by the service worker and the tests. The
 * person's own message can answer a step Auto would ask about; otherwise the mode decides whether a
 * card is shown. Only an answer given on the card resolves as {@link APPROVED_ON_CARD}: words, Auto and
 * a grant for the task resolve as plain `true`, and YOLO refuses what it would have to ask about.
 */
export async function decideBeforeAction(
  input: BeforeActionInput,
): Promise<boolean | typeof APPROVED_ON_CARD> {
  const { requirement, mode, toolName } = input;
  if (
    mode === 'auto' &&
    asksInAutoMode(requirement) &&
    ownWordsAllow(requirement, input.ownWords())
  )
    return true;
  const needsApproval = await actionNeedsApproval({
    alwaysAsk: requirement.alwaysAsk,
    ...(requirement.reason ? { reason: requirement.reason } : {}),
    crucial: asksInAutoMode(requirement),
    mode,
    allowedForTask: input.allowedForTask,
    readsOnly: readsWithoutActing(toolName),
    siteApproved: input.siteApproved,
  });
  if (!needsApproval) return true;
  // Typing the non-secret identifier (username, email) on a sign-in page asks once, in every mode:
  // YOLO does not ask for the steps it refuses, but a request that is never shown is a refusal nobody
  // can answer, so the one step the user can settle is always put to them.
  const identifierEntry = toolName === 'type' && requirement.reason === 'authentication';
  if (mode === 'yolo' && !identifierEntry) return false;
  return (await input.askOnCard({ identifierEntry })) ? APPROVED_ON_CARD : false;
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
  /\b(?:do not|don't|dont|never|without|avoid|stop|no need to|not to|rather than|instead of|refrain from)\b.{0,60}\b(?:download|save|export)/iu;
const INFORMATIONAL =
  /\b(?:how (?:to|do|can|should|would|could)|explain|whether|tell me (?:how|what|about|if|whether)|what (?:is|are|does)|why|is it (?:safe|ok|okay|possible))\b[^.?!]{0,80}\b(?:download|save|export)/iu;
const QUESTION_LEAD =
  /^\s*(?:is|are|was|were|does|did|do|what|which|how|why|where|when|who|whose|whats|what's)\b/iu;

export function goalAuthorizesDownload(goal: string): boolean {
  return sentencesOf(goal).some(
    (sentence) =>
      !NEGATED_REQUEST.test(sentence) &&
      !personTakesStep(sentence, DOWNLOAD_VERBS) &&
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
  return mode === 'auto' && goalAuthorizesDownload(goal);
}

// What a person's own message can say to answer one of Auto's questions before it is asked
// (owner direction 2026-12-12, D-2026-12-12-04). Each answer is a request form (an imperative,
// "please", "then", "can you", "I want you to", "go ahead and") with the verb. A negation of that kind
// of step anywhere in the message ("don't submit yet", "delete nothing", "do it fully autonomously but
// don't submit") vetoes it, even beside a request for full autonomy; a question, an explanation, a
// condition ("if it looks fine, submit", "only after I check") and quoted text (an email that says
// "please submit") answer nothing. A step the person says they will take themselves ("I'll read it and
// send it", "leave it for me to submit") vetoes it like a negation: a verb after "and" or "then" belongs
// to the subject of the clause it continues, so it is a request only when that clause speaks to AGI. "I
// want to submit it" says who wants it but not who presses it, so it answers nothing.
const REQUEST_LEAD = String.raw`(?:^|[,;:]\s*|\b(?:yes|ok|okay|please|kindly|then|and|also|now|just|first|next|finally|can you|could you|would you|will you|i(?: want| need| would like|'d like|d like) you to|go ahead and|feel free to|you (?:should|can|may)|to)\s*,?\s+)(?:(?:also|then|just|go ahead and)\s+)?`;

interface StepWords {
  /** The verbs that ask for the step, as a request. */
  readonly request: RegExp;
  /** The same verbs, for a negation of the step anywhere in the message. */
  readonly verbs: string;
  /** A request to work fully autonomously answers it too. */
  readonly blanket: boolean;
}

const stepWords = (verbs: string, blanket: boolean, object = ''): StepWords => ({
  request: new RegExp(`${REQUEST_LEAD}(?:${verbs})\\b${object}`, 'iu'),
  verbs,
  blanket,
});

const SUBMIT_WORDS = stepWords(
  String.raw`submit|send|apply|post|publish|register|sign up`,
  true,
  String.raw`(?!\s+(?:a\s+|the\s+)?(?:filters?|coupon|code|promo|discount|changes|settings|theme)\b)`,
);
const SIGN_IN_WORDS = stepWords(
  String.raw`sign in|log in|login|sign into|log into|use my (?:account|login|session)|enter (?:my )?(?:username|user name|email|e-mail)`,
  true,
);
const ACCESS_WORDS = stepWords(
  String.raw`authori[sz]e|grant (?:it |the app |them )?access|allow (?:it|the app|access)|connect (?:my|the|it)|share (?:it|the|this) with|change (?:the )?(?:permission|role|sharing)`,
  true,
);
const DELETE_WORDS = stepWords(
  String.raw`delete|remove|trash|erase|wipe|discard|cancel|unsubscribe|deactivate|terminate|revoke|uninstall|close (?:my|the) account`,
  false,
);
const DOWNLOAD_VERBS = String.raw`download|save|export|install`;

const BLANKET_AUTONOMY =
  /\b(?:fully autonomous(?:ly)?|full autonomy|autonomously|without asking(?: me)?|without (?:any )?(?:questions|confirmation)|(?:don'?t|do not|no need to) (?:ask|confirm|check with) (?:me|first|anything)|no (?:questions|confirmations?) (?:needed|necessary)|you (?:don'?t|do not) need to (?:ask|confirm))\b/iu;
const NEGATED_AUTONOMY =
  /\b(?:do not|don't|dont|never|not)\b[^.?!]{0,40}\bwithout (?:asking|questions|confirmation)\b/iu;
const EXPLAINS =
  /\b(?:what (?:happens|is|are|does)|explain|whether|why|should i|how (?:do|to|can|should|would)|check (?:if|whether)|see (?:if|whether)|find out (?:if|whether))\b/iu;
const CONDITIONAL =
  /\b(?:if|unless|only after|only if|only once|once i|after i (?:check|review|look|approve|confirm)|let me (?:look|check|review|see)|wait for me)\b|\b(?:is|are|isn'?t|aren'?t)\s+(?:not\s+)?needed\b|\bnot needed\b/iu;
const ADVERBS = String.raw`(?:(?:also|still|just|then|first|now|already|always|[a-z]+ly) )*`;
const WANTS_TO = [
  String.raw`(?:^|\b(?:i|we)(?:'?d| would)? )${ADVERBS}(?:(?:want|need|like|love|hope|wish)(?: (?:us|(?:(?:some|a|more) )?(?:time|chance|moment|minute)))? to|wanna)\b`,
  String.raw`\b(?:i|we)(?:'?m|'?re| am| are| was| were) ${ADVERBS}(?:the one|happy|glad|ready|going|trying|hoping|supposed) to\b`,
].join('|');
// What "I" can be followed by without the person doing anything to the form: a state, a past step or
// their consent ("I live in Paris", "I found this job", "I approve, submit it").
const NOT_A_STEP = String.raw`(?:am|is|are|was|were|be|have|had|has|got|gave|put|sent|left|made|took|went|saw|wrote|chose|found|lost|said|told|did|do|know|knew|think|thought|guess|believe|hope|wish|like|love|hate|prefer|want|need|trust|see|understand|feel|felt|mean|live|work(?! on\b)|speak|study|own|can|cannot|cant|could|will|wont|would|shall|should|may|might|must|dont|didnt|never|no|allow|authori[sz]e|(?:agree|approve|accept|confirm)(?!(?: \w+)? (?:and|then)\b)|\w+ed|\w+n't)\b`;
/** The ways a sentence names somebody other than AGI as the one who acts. */
const PERSON_ACTS = [
  String.raw`\b(?:i|we)(?:'ll|'d(?! (?:like|love|prefer)\b)| ${ADVERBS}(?:will|can|could|may|might|must|should|shall|would(?! (?:like|love|prefer)\b)|gonna|gotta)\b(?!'t| not\b))`,
  String.raw`\b(?:i|we)(?:'?m|'?re| am| are) ${ADVERBS}(?:going to|gonna|planning to|about to)\b`,
  String.raw`\b(?:i|we)(?:'d|'ve| would)? ${ADVERBS}(?:have|got|plan|prefer|intend) to\b`,
  String.raw`(?:^|[,;:] ?|\b(?:and|but|then|so|while) )ill (?!and\b|or\b|with\b|so\b|today\b)`,
  String.raw`\b(?:so|so that|then) (?:i|we)\b`,
  String.raw`\blet (?:me|us)\b(?! know\b)`,
  String.raw`\bfor (?:me|us) to\b`,
  String.raw`(?:^|[,;:] ?|\b(?:and|but|then|so|while|when) )(?:i|we) (?!${ADVERBS}${NOT_A_STEP})`,
  String.raw`\b(?:he|she|they|someone|(?:my|our) \w+)(?:'ll| (?:will|gonna|is going to|are going to|wants? to|needs? to))\b`,
  String.raw`^(?:will|gonna|going to) (?!you\b)`,
].join('|');
/** "I'll need you to submit it", "I'd like to ask you to submit it": the step is AGI's after all. */
const ASKS_AGI = String.raw`(?:'d|'ll)? ?${ADVERBS}(?:(?:would|will|can|be) )*${ADVERBS}(?:(?:want|need|like|love|ask|asking|expect|trust|prefer|allow) you to\b|(?:let|have) you (?!know\b|see\b|look\b|check\b))`;
/** A new clause that speaks to AGI again: ", please submit it", "and can you", "so you can". */
const TURNS_TO_AGI = String.raw`(?:[,;:] ?|\b(?:and|but|so|then|now|while) )(?:(?:i|we)(?:'?d| would)? ${ADVERBS}(?:want|need|like) )?(?:you (?:to|can|could|may|should|must|will)\b|you'll\b|(?:can|could|would|will) you\b|please (?!and\b|then\b))`;
const NAMES_A_PERSON = new RegExp(`${PERSON_ACTS}|${WANTS_TO}`, 'iu');
const OWN_WISH = new RegExp(`(?:${WANTS_TO})(?!${ASKS_AGI})(?:(?!${TURNS_TO_AGI})[^,;:])*`, 'giu');
const NEGATORS = String.raw`do not|don't|dont|never|not|no need to|avoid|without|stop before|before (?:you|i)|until|unless|refrain from|rather than|instead of`;

/** Whether the person says that they, or anyone else but AGI, take a step named by one of `verbs`. */
function personTakesStep(sentence: string, verbs: string): boolean {
  const reachesStep = `(?:(?!${TURNS_TO_AGI}).)*?\\b(?:${verbs})\\b(?! you\\b)`;
  return [
    `(?:${PERSON_ACTS})(?!${ASKS_AGI})${reachesStep}`,
    // "I want to apply to this job" names the goal; "I want to read it and submit it" is their step.
    `(?:${WANTS_TO})(?!${ASKS_AGI})(?! ${ADVERBS}(?:${verbs})\\b)${reachesStep}`,
    `\\b(?:${verbs})\\b.{0,80}\\b(?:myself|ourselves)\\b`,
    `\\bi (?:want|need) to (?:${verbs})\\b.{0,30}\\bfirst\\b`,
    `\\bleave\\b.{0,60}\\b(?:${verbs})(?:t?ing)?\\b.{0,60}\\bto me\\b`,
  ].some((pattern) => new RegExp(pattern, 'iu').test(sentence));
}

const ABBREVIATION_END = /\b(?:mr|mrs|ms|dr|prof|st|vs|e\.g|i\.e)\.$/iu;
const CONTINUES_CLAUSE = /^(?:and|then|or)\b/iu;

/**
 * The person's sentences, one space between words. A "Mr." ends none, and "I'll check it. Then submit
 * it." is read as one, because "then" goes on from what the person said they would do.
 */
function sentencesOf(text: string): string[] {
  const sentences: string[] = [];
  for (const part of text.replace(/[\u2018\u2019]/gu, "'").split(/(?<=[.!?])\s+|\n+/u)) {
    const sentence = part.replace(/\s+/gu, ' ').trim();
    if (!sentence) continue;
    const previous = sentences[sentences.length - 1];
    if (previous !== undefined && ABBREVIATION_END.test(previous))
      sentences[sentences.length - 1] = `${previous.slice(0, -1)} ${sentence}`;
    else if (
      previous !== undefined &&
      CONTINUES_CLAUSE.test(sentence) &&
      NAMES_A_PERSON.test(previous)
    )
      sentences[sentences.length - 1] = `${previous.replace(/[.!?]+$/u, '')}, ${sentence}`;
    else sentences.push(sentence);
  }
  return sentences;
}

function ownSentences(goal: string): string[] {
  // Quoted text is someone else's words, an email or a page the person is pointing at.
  return sentencesOf(goal.replace(/"[^"]*"|“[^”]*”|«[^»]*»/gu, ' '));
}

function vetoes(goal: string, verbs: string): boolean {
  const before = new RegExp(`\\b(?:${NEGATORS})\\b.{0,60}\\b(?:${verbs})`, 'iu');
  const after = new RegExp(
    `\\b(?:${verbs})\\w*\\s+(?:nothing|none|no)\\b|\\b(?:${verbs})\\w*\\b.{0,20}\\b(?:yet|later)\\b`,
    'iu',
  );
  return ownSentences(goal).some(
    (sentence) => before.test(sentence) || after.test(sentence) || personTakesStep(sentence, verbs),
  );
}

function requests(goal: string, request: RegExp): boolean {
  return ownSentences(goal).some(
    (sentence) =>
      !EXPLAINS.test(sentence) &&
      !CONDITIONAL.test(sentence) &&
      !QUESTION_LEAD.test(sentence) &&
      request.test(sentence.replace(OWN_WISH, ' ')),
  );
}

export function goalAllowsAutonomy(goal: string): boolean {
  return ownSentences(goal).some(
    (sentence) =>
      !NEGATED_AUTONOMY.test(sentence) &&
      !CONDITIONAL.test(sentence) &&
      BLANKET_AUTONOMY.test(sentence),
  );
}

function answers(goal: string, words: StepWords, autonomous: boolean): boolean {
  if (vetoes(goal, words.verbs)) return false;
  return requests(goal, words.request) || (words.blanket && autonomous);
}

/**
 * Whether the person's own message already answers every question this step would ask in Auto. A
 * payment or a purchase is never answered this way, nor a protected field; a delete only by a request
 * to delete (D-2026-12-09-12 keeps permanent removal on the person's explicit word); the rest by the
 * matching request or by a request to work fully autonomously, and a negation of the step anywhere in
 * the message wins. Only `goal`, the person's own words, counts: never the page, a tool result or a
 * summary the model wrote.
 */
export function ownWordsAllow(requirement: ActionApprovalRequirement, goal: string): boolean {
  const reason = requirement.reason;
  if (!requirement.alwaysAsk || !reason || goal.trim() === '') return false;
  // A page's own question on a sensitive-class site is put to the person every time.
  if (requirement.askEveryTime) return false;
  if (['purchase', 'commitment', 'payment', 'sensitive_input'].includes(reason)) return false;
  const autonomous = goalAllowsAutonomy(goal);
  const answered: boolean[] = [];
  if (requirement.destructive) answered.push(answers(goal, DELETE_WORDS, autonomous));
  if (requirement.finalSubmit) answered.push(answers(goal, SUBMIT_WORDS, autonomous));
  if (requirement.runsCode)
    answered.push(!vetoes(goal, DOWNLOAD_VERBS) && (goalAuthorizesDownload(goal) || autonomous));
  if (reason === 'authentication') answered.push(answers(goal, SIGN_IN_WORDS, autonomous));
  if (reason === 'authorization' || reason === 'permission_change')
    answered.push(answers(goal, ACCESS_WORDS, autonomous));
  if (reason === 'sensitive_site' || requirement.siteClass !== undefined) answered.push(autonomous);
  return answered.length > 0 && answered.every(Boolean);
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
