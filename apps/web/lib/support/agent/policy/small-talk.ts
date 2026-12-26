import { prepareTurnText } from '../turn/text';

const GREETING =
  /^(?:hello|hi|hey|hiya|good (?:morning|afternoon|evening|day))(?: (?:there|again|team|support|agi|everyone|all))*\.?$/;

/** "Hi": the start of a request, not one to decline. */
export function isGreeting(text: string): boolean {
  return GREETING.test(prepareTurnText(text));
}

const THANKS =
  /\b(?:thanks|thank you|thx|cheers|much appreciated)\b|\b(?:that|it|this) (?:worked|works now|is working now|fixed it|solved it|did it|helped|helps)\b|^(?:solved|fixed|sorted|resolved|got it|understood|perfect|great|ok|okay|alright|cool|nice)(?: now| it)?\.?$/;
/** Anything that carries on: a "but", a question, a new request. */
const CARRIES_ON =
  /\b(?:but|not|still|however|except|although|how|what|why|where|when|which|who|can|could|would|please|also|need|want|again)\b|n't\b|\?/;
const MAX_THANKS_CHARS = 80;

/** A customer closing the subject: they thank or say it worked, and ask for nothing. */
export function isThanks(text: string): boolean {
  if (text.includes('?')) return false;
  const prepared = prepareTurnText(text);
  return prepared.length <= MAX_THANKS_CHARS && THANKS.test(prepared) && !CARRIES_ON.test(prepared);
}
