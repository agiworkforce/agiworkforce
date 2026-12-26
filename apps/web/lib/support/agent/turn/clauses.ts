/**
 * How a sentence of a reply hedges, denies or supposes what it says, read clause by clause: a
 * word counts only where it governs the claim, never because it is somewhere in the sentence.
 */

/** "No refund has been issued" denies the action; it claims nothing was done. */
export const NEGATED = /\b(?:no|not|never|nothing|none|neither)\b|n't\b/;

/** What may have happened, which claims nothing. "May 3" and "3 May" are a date, not a doubt. */
export const HEDGE =
  /\b(?:(?<!\b(?:\d|\d\d|\dst|\dnd|\drd|\dth|in|since|last) )may(?! \d)(?! of\b)|might|could|possibly|perhaps|probably|likely)\b/;

/**
 * Words that only suppose what follows them ("if you're on Max", "once it has been refunded").
 * A guess ("you're probably on Max") is still a claim about this customer.
 */
export const CONDITIONAL = /\b(?:if|whether|when|once|after you|unless|until|as soon as)\b/;
/** A condition the whole sentence hangs on. "When I checked" is not one: it reports a look. */
export const LEADING_CONDITION =
  /^(?:and |but |so |then )?(?:if|unless|whether|once|when|after|until|as soon as)\b(?! (?:i|we)\b)/;
/** A present passive that a condition completes: "is cancelled once you confirm". */
export const CONDITION_FOLLOWS = /^[^,;:]*?\b(?:if|when|once|after|unless|as soon as)\b/;

/** The words before a claim that belong to its own clause. */
export function ownClause(sentence: string, at: number): { clause: string; tight: string } {
  const clause =
    sentence
      .slice(0, at)
      .split(/[,;:]| - | but | so /)
      .at(-1) ?? '';
  return { clause, tight: clause.split(/ and | then /).at(-1) ?? '' };
}
