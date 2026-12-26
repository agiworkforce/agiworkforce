/**
 * How a sentence of a reply hedges, denies or supposes what it says, read clause by clause: a
 * word counts only where it governs the claim, never because it is somewhere in the sentence.
 */

/** "No refund has been issued" denies the action; it claims nothing was done. */
const NEGATED = /\b(?:no|not|never|nothing|none|neither)\b|n't\b/;
/** "No need to worry, your refund has been issued" denies something else. */
const DENIES_SOMETHING_ELSE =
  /\b(?:no (?:doubt|question|need|worries|problem|longer)|not (?:only|to worry)|nothing (?:else|more|further) (?:to|for|is|you)|(?:don't|do not|needn't|doesn't|does not|won't|will not) (?:need|have|worry|mind))\b/g;

/** What may have happened, which claims nothing. "May 3" and "3 May" are a date, not a doubt. */
const MAY_HAVE =
  /\b(?:(?<!\b(?:\d|\d\d|\dst|\dnd|\drd|\dth|in|since|last) )may(?! \d)(?! of\b)|might|could|possibly|perhaps)\b/;

/**
 * Words that only suppose what follows them ("if you're on Max", "once it has been refunded").
 * A guess ("you're probably on Max") is still a claim about this customer.
 */
export const CONDITIONAL = /\b(?:if|whether|when|once|after you|unless|until|as soon as)\b/;
/** A condition the whole sentence hangs on. "When I checked" is not one: it reports a look. */
export const LEADING_CONDITION =
  /^(?:and |but |so |then )?(?:if|unless|whether|once|when|after|until|as soon as)\b(?! (?:i|we)\b)/;

const SUPPOSES = /\b(?:if|whether|unless|in case)\b/;
/** Times a thing at whatever moment it happens; "after 5 days" and "once more" time nothing. */
const TIMES =
  /\b(?:when|whenever|once|until|till|after|before|by the time|as soon as)\b(?! (?:\d|one|two|three|a few|that|this|more|\w+ing)\b)/;
const LEADING_TIME =
  /^(?:and |but |so |then )?(?:when|whenever|once|until|after|before|as soon as)\b(?! (?:i|we)\b)/;
/** A present passive that a condition completes: "is cancelled once you confirm". */
const CONDITION_FOLLOWS = /^[^,;:]*?\b(?:if|when|once|after|until|unless|as soon as)\b/;
/** "Make sure the extension has been updated" sends the customer to look. */
const SENDS_TO_CHECK = /(?:^|\b(?:to|and|then|please|can|should) )(?:make sure|ensure|check)\b/;
/** "Choose Talk to a person and someone will reply": what follows hangs on doing it. */
const AFTER_AN_INSTRUCTION =
  /(?:^|\b(?:to|then|please|can|or) )(?:ask|choose|select|press|tap|click|open|confirm|submit|reload|update|sign|use|request|pick|leave|write|reply|send|review)\b[^.]*\band (?:then )?$/;

const CLAUSE_BOUNDARY =
  /[,;:]| - | but | so | because | since | although | though | while | whereas | which means /;

/** The words before a claim that belong to its own clause. */
export function ownClause(sentence: string, at: number): { clause: string; tight: string } {
  const clause = sentence.slice(0, at).split(CLAUSE_BOUNDARY).at(-1) ?? '';
  return { clause, tight: clause.split(/ and | then /).at(-1) ?? '' };
}

/** "Which files have been deleted" and "how many were refunded" ask; they do not tell. */
const ASKED_ABOUT = /\b(?:which|what|who|whose|how (?:many|much))\b(?: \S+){0,3}\s*$/;
/**
 * "Payments that have been refunded show a label" says what such payments do. With "the" or
 * "your" the same words name a payment that was: "the payment that has been refunded".
 */
const KIND_OF_THING =
  /(?:\b(?:a|an|any|each|every|all|some|no|most|many) (?:\S+ ){1,3}|\b(?:anything|everything|something|anyone|everyone|those|ones|people|data|content) |(?:^|\s)(?!(?:yes|this|is|was|has|does|says|shows|means|seems|appears|reads)\b)[a-z]+s )(?:that|which|who) $/;
const NAMES_ONE = /\b(?:the|your|this|these|my|our) (?:\S+ ){1,3}(?:that|which|who) $/;
const SAYS_THAT =
  /\b(?:confirm|confirmed|see|saw|say|says|said|show|shows|showed|know|mean|means|tell|told|sure|note|believe|think|clear|happy|glad|found|noticed|seems|appears|verified|reads|reports|promise|is|was) (?:that|which) $/;
const STARTS_ON_ITS_VERB = /^(?:has|have|had|is|are|was|were|got)\b/;

/** The claim has no subject of its own and describes the things named before it. */
function describesAKind(before: string, text: string): boolean {
  const pronoun = /^(?:that|which|who) /.exec(text);
  const lead = pronoun ? `${before}${pronoun[0]}` : before;
  const verb = pronoun ? text.slice(pronoun[0].length) : text;
  if (!STARTS_ON_ITS_VERB.test(verb)) return false;
  return !SAYS_THAT.test(lead) && !NAMES_ONE.test(lead) && KIND_OF_THING.test(lead);
}

export interface ClaimAt {
  sentence: string;
  /** Where the claim starts and the words that make it. */
  at: number;
  text: string;
  /** "I", "we" or the team says it acted, so a doubt elsewhere does not soften it. */
  byUs: boolean;
}

export function isDenied(claim: ClaimAt): boolean {
  const before = ownClause(claim.sentence, claim.at).tight;
  return NEGATED.test(`${before}${claim.text}`.replace(DENIES_SOMETHING_ELSE, ' '));
}

/**
 * Whether the sentence supposes, times, asks about or describes the thing instead of saying it
 * happened. What governs is read from the claim's own clause, and the tense decides for a time:
 * "after it has been updated" and "when a plan is cancelled" fit any day, while "when your plan
 * was cancelled" says that it was.
 */
export function isSupposed(claim: ClaimAt): boolean {
  const { sentence, at, text, byUs } = claim;
  const { clause, tight } = ownClause(sentence, at);
  const future = /\b(?:will|won't|'ll|going to|should)\b/.test(text);
  const perfect = !future && (/\b(?:has|have)\b|'ve\b/.test(text) || /'s\b.* been\b/.test(text));
  const present = !perfect && !future && /\b(?:is|are|am)\b|'(?:s|re|m)\b/.test(text);
  const after = sentence.slice(at + text.length);

  if (SUPPOSES.test(byUs ? tight : clause)) return true;
  const timed = TIMES.test(tight.trim() ? tight : clause);
  if (timed && (perfect || present || future)) return true;
  if (
    future &&
    (/^(?:and |but |so |then )?(?:if|unless)\b/.test(sentence) || LEADING_TIME.test(sentence))
  ) {
    return true;
  }
  if (byUs) return false;

  if (MAY_HAVE.test(tight)) return true;
  if (!perfect && /^(?:and |but |so |then )?(?:if|unless|whether)\b/.test(sentence)) return true;
  if ((present || future) && LEADING_TIME.test(sentence)) return true;
  if (present && CONDITION_FOLLOWS.test(after)) return true;
  if ((present || future) && AFTER_AN_INSTRUCTION.test(sentence.slice(0, at))) return true;
  if ((present || perfect) && SENDS_TO_CHECK.test(tight)) return true;
  const before = sentence.slice(0, at);
  if (STARTS_ON_ITS_VERB.test(text) && ASKED_ABOUT.test(before)) return true;
  return describesAKind(before, text);
}

/** "These are the usual causes:" and "this can have several reasons:" open a list of what may be. */
const LISTS_POSSIBILITIES =
  /\b(?:usual|common|possible|typical|frequent|likely|other) (?:causes|reasons|explanations)\b|\b(?:causes|reasons|explanations) (?:can|may|might|could)\b|\b(?:can|may|might|could) (?:be|have|mean|come|happen)\b/;
const LIST_ITEM = /^\s*(?:[-*•]|\d+[.)])\s/;

/** The sentences of a reply. `possible` marks those of a list that is said to name possibilities. */
export function sentencesOf(text: string): { sentence: string; possible: boolean }[] {
  let possible = false;
  return text.split(/\n+/).flatMap((line) => {
    const item = LIST_ITEM.test(line);
    const sentences = line.split(/(?<=[.!?])\s+/).filter((sentence) => sentence.trim());
    const found = sentences.map((sentence) => ({ sentence, possible: item && possible }));
    if (!item && line.trim()) possible = /:\s*$/.test(line) && LISTS_POSSIBILITIES.test(line);
    return found;
  });
}

const NOT_FOUND =
  /\b(?:can't|cannot|can not|couldn't|could not|don't|do not|didn't|did not)(?: \S+){0,2}? (?:see|find|match|confirm|verify)\b/;

/** "I can't see the two charges" speaks of what was not found, so it counts nothing. */
export function isNotFound(sentence: string, at: number): boolean {
  return NOT_FOUND.test(ownClause(sentence, at).clause);
}

/** A sentence that asks: "Has your refund been issued?" */
export function asksSomething(sentence: string): boolean {
  return (
    /\?\s*$/.test(sentence) &&
    /^\W*(?:and |but |so |or )?(?:did|do|does|is|are|was|were|has|have|had|when|which|what|why|who|where|how|can|could|would|will|should|if)\b/.test(
      sentence,
    )
  );
}
