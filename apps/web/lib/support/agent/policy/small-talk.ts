import { prepareTurnText } from '../turn/text';

const GREETING =
  /^(?:hello|hi|hey|hiya|good (?:morning|afternoon|evening|day))(?: (?:there|again|team|support|agi|everyone|all))*\.?$/;

/** "Hi": the start of a request, not one to decline. */
export function isGreeting(text: string): boolean {
  return GREETING.test(prepareTurnText(text));
}

const THANKED_FOR =
  '(?:(?:your|the|all your|all the|that|this|everything|helping|explaining|clarifying|checking|confirming|letting me know)(?: (?:quick|fast|great|kind))?(?: (?:help|support|time|info|information|answers?|reply|response|explanation|patience|clarification|it|that|this|me))?)';
const THANKS = `(?:(?:many )?thanks|thank you|thx|cheers|much appreciated|(?:i )?(?:really )?appreciate (?:it|that|the help|your help))(?: (?:so much|very much|a lot|again|anyway|for ${THANKED_FOR}))*`;
const WORKED = `(?:(?:it|that|this|everything|all|(?:the |my )?(?:problem|issue))(?:'s| is| has| has been| seems to be)?(?: all| now| finally| really)* (?:worked|works|working|fixed(?: it)?|solved(?: it)?|resolved|sorted|did (?:it|the trick)|helped|helps|makes sense|good|fine|clear)|(?:i )?got it(?: working)?|solved|fixed|sorted|resolved|makes sense|i understand|understood|(?:all|i'm|i'm all|we're) (?:good|set|sorted|clear|done))(?: now| again| perfectly| great| fine| well| for me)*`;
const GOODBYE =
  "(?:bye|goodbye|see you|take care|have a (?:good|great|nice|lovely) (?:day|one|evening|weekend)|(?:that's|that is|that'll be|that will be|that was) (?:all|it)(?: i needed)?|nothing else)(?: for now)?";
const ACKNOWLEDGES =
  "(?:ok|okay|alright|all right|cool|nice|great|perfect|awesome|excellent|brilliant|amazing|wonderful|lovely|fantastic|super|good|noted|sounds good|good to know|will do|no worries|no problem|you're (?:the best|great)|great (?:help|job)|good job)";
const YES = '(?:yes|yeah|yep|yup)';

const JOIN = '(?:[ .]+(?:and )?)';
const PART = `(?:${THANKS}|${WORKED}|${GOODBYE}|${ACKNOWLEDGES}|${YES})`;
const ONLY_CLOSING = new RegExp(`^${PART}(?:${JOIN}${PART})*[ .]*$`);
const ENDS_IT = new RegExp(`\\b(?:${WORKED}|${GOODBYE})\\b`);
const THANKED = new RegExp(`\\b${THANKS}`);
const SAID_YES = new RegExp(`\\b${YES}\\b`);
const ONLY_YES = new RegExp(`^${YES}(?:${JOIN}${YES})*[ .]*$`);
/** Nobody closes at greater length, and it bounds what the pattern above has to try. */
const MAX_CLOSING_CHARS = 120;

/**
 * A customer closing the subject: every word of the message thanks, says it worked,
 * acknowledges or says goodbye. One word more ("thanks, my exports are blank", "it worked
 * until yesterday") says something that needs an answer.
 *
 * Right after a question of ours an "ok" answers it, and so does "yes, thanks".
 */
export function isThanks(text: string, answersAQuestion = false): boolean {
  if (text.includes('?')) return false;
  const prepared = prepareTurnText(text);
  if (prepared.length > MAX_CLOSING_CHARS) return false;
  if (!ONLY_CLOSING.test(prepared) || ONLY_YES.test(prepared)) return false;
  return (
    !answersAQuestion ||
    ENDS_IT.test(prepared) ||
    (THANKED.test(prepared) && !SAID_YES.test(prepared))
  );
}
