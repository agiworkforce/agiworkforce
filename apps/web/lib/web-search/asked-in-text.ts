import { explicitWebSearchSignals } from '@agiworkforce/search';
import { isSelfContainedResponseRequest } from '@agiworkforce/routing';

import { withoutNonLookupTimeWords } from './non-lookup-time-words';
import { isPersonalDataQuestion } from './personal-data-intent';

/**
 * Did the user ask for a web search in so many words? A search verb or a request
 * for sources always counts. A time word alone ("fix the heater this week") does
 * not when the request is writing the answer needs no lookup for, so a drafted
 * email is not told that it used the model's own knowledge.
 */
export function webSearchAskedInText(text: string): boolean {
  const signals = explicitWebSearchSignals(text);
  if (signals.includes('search_verb') || signals.includes('sources')) return true;
  // "This week" in a question about the user's own calendar is not a web question,
  // and neither is "today" in a riddle, a date question or a question about the assistant.
  return (
    signals.includes('recency') &&
    explicitWebSearchSignals(withoutNonLookupTimeWords(text)).includes('recency') &&
    !isSelfContainedResponseRequest(text) &&
    !isPersonalDataQuestion(text)
  );
}
