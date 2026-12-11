import { asksForWebSearch } from '@agiworkforce/search';

/**
 * Did the user ask for a web search in so many words? The rule is shared with
 * mobile (`asksForWebSearch` in `@agiworkforce/search`): a search verb, a
 * request for sources or a request for news counts, a time word alone does not.
 */
export function webSearchAskedInText(text: string): boolean {
  return asksForWebSearch(text);
}
