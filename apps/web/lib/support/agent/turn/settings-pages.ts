/**
 * The settings pages a text points at, so a reply that sends the customer to a page no source
 * names is caught, and a specialist's description that an article contradicts is noticed.
 */

import { tokenize } from '../retrieval/tokenize';
import type { RetrievedChunk } from '../types';
import type { SupportTurnThreadMessage } from '../turn-types';

const SETTINGS_SECTION = /\bsettings(?:\s*(?:,\s*)?then\s+|\s*,\s*|\s*>\s*|\s*->\s*)([a-z]+)/g;

/** "Settings, the Billing page": the page is the word between the article and the noun. */
const ARTICLE_THEN_SECTION = /^\s+([a-z]+)\s+(?:page|tab|section|menu|panel|screen|area)\b/;

/**
 * Words that follow "Settings," in ordinary prose and name no page: "In
 * Settings, you can see your usage" points at Settings, not at a page called
 * "you". A real page name is never one of these.
 */
const NOT_A_SECTION: ReadonlySet<string> = new Set([
  'a',
  'also',
  'an',
  'and',
  'as',
  'at',
  'but',
  'choose',
  'click',
  'find',
  'for',
  'from',
  'go',
  'i',
  'if',
  'in',
  'is',
  'it',
  'look',
  'no',
  'not',
  'on',
  'open',
  'or',
  'press',
  'scroll',
  'select',
  'so',
  'tap',
  'that',
  'the',
  'then',
  'there',
  'these',
  'this',
  'those',
  'to',
  'under',
  'we',
  'where',
  'which',
  'with',
  'you',
  'your',
]);

/** The settings pages a text points at ("Settings, Billing", "Settings, then Usage"), lowercased. */
export function settingsSections(text: string): Set<string> {
  const sections = new Set<string>();
  const lower = text.toLowerCase();
  for (const match of lower.matchAll(SETTINGS_SECTION)) {
    const word = match[1];
    if (!word) continue;
    if (!NOT_A_SECTION.has(word)) {
      sections.add(word);
      continue;
    }
    if (word === 'the' || word === 'your') {
      const after = lower.slice((match.index ?? 0) + match[0].length);
      const named = ARTICLE_THEN_SECTION.exec(after)?.[1];
      if (named && !NOT_A_SECTION.has(named)) sections.add(named);
    }
  }
  return sections;
}

/**
 * A specialist's general product statement that a help article contradicts:
 * today, the place a control lives ("Settings, Account" where the article on
 * the same subject says "Settings, Privacy"). Case statements are never
 * checked; they are about this customer, not the product. A positive result is
 * a knowledge-gap signal for the desk and makes the reply offer the team.
 */
export function specialistProductConflict(
  thread: readonly SupportTurnThreadMessage[],
  chunks: readonly RetrievedChunk[],
): boolean {
  for (const message of thread) {
    if (message.author !== 'agent' || message.kind !== 'message') continue;
    // Every sentence that names a settings page is a product statement, even
    // inside a case update ("I've checked: open Settings, then Account").
    const claimed = settingsSections(message.body);
    if (claimed.size === 0) continue;
    const subject = new Set(
      tokenize(message.body).filter((token) => token !== 'setting' && token !== 'settings'),
    );
    for (const item of chunks) {
      const documented = settingsSections(item.chunk.text);
      if (documented.size === 0) continue;
      const shared = tokenize(item.chunk.text).filter((token) => subject.has(token)).length;
      if (shared < 2) continue;
      if (![...claimed].some((section) => documented.has(section))) return true;
    }
  }
  return false;
}
