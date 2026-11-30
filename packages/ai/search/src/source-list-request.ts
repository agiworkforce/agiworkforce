/**
 * Did the user ask, in so many words, for the sources to be listed in the
 * answer itself, such as "list every source with its URL at the end"?
 *
 * The app lists a turn's sources under the answer, so by default the answer
 * adds no list of its own and a renderer drops a trailing one as a duplicate.
 * A user who asked for the list gets it in the text they copy, as both
 * leaders do. A request to cite sources inline is not a request for a list.
 *
 * English phrasings only; another language falls back to the default.
 *
 * @module search/source-list-request
 */

import { withoutQuotedRequestMaterial } from './quoted-request-material';

const LIST_NOUN = String.raw`(?:sources?|references?|citations?|bibliography|works cited|links|urls)`;
const PLACE = String.raw`(?:at the (?:end|bottom|close)|afterwards|below|underneath|after (?:the|your) (?:answer|report|reply|summary))`;
const LIST_VERB = String.raw`(?:list|include|add|give|provide|put|append|attach|show|end with|finish with|close with)`;
const GAP = String.raw`[^.?!\n]{0,60}?`;

const SOURCE_LIST_REQUESTS: readonly RegExp[] = [
  // "list every source with its URL at the end", "add the links below"
  new RegExp(String.raw`\b${LIST_VERB}\b${GAP}\b${LIST_NOUN}\b${GAP}${PLACE}`, 'iu'),
  // "sources at the end", "references at the bottom"
  new RegExp(String.raw`\b${LIST_NOUN}\b[^.?!\n]{0,20}?${PLACE}`, 'iu'),
  // "list every source with its URL", "give all the sources and their links"
  new RegExp(
    String.raw`\b${LIST_VERB}\b[^.?!\n]{0,30}?\b(?:every|all|each)\b[^.?!\n]{0,20}?\bsources?\b[^.?!\n]{0,30}?\b(?:urls?|links?)\b`,
    'iu',
  ),
  // "a sources section", "a reference list", "a bibliography"
  /\b(?:a|with|the)\s+(?:sources?|references?|citations?)\s+(?:section|list)\b/iu,
  /\bbibliography\b|\bworks cited\b/iu,
];

export function asksForSourceList(text: string): boolean {
  const request = withoutQuotedRequestMaterial(text);
  if (!request.trim()) return false;
  return SOURCE_LIST_REQUESTS.some((pattern) => pattern.test(request));
}
