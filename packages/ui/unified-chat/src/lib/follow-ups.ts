export type FollowUpType = 'deeper' | 'alternative' | 'apply' | 'discover';

/**
 * How long the reader stays idle on a settled answer before its follow-up
 * questions are asked for and shown, on every surface. Typing in the composer
 * first drops them for that answer.
 */
export const FOLLOW_UP_SUGGESTIONS_IDLE_DELAY_MS = 30_000;

export interface FollowUp {
  id: string;
  text: string;
  type: FollowUpType;
}

interface TopicEntry {
  pattern: RegExp;
  followUps: Array<{ text: string; type: FollowUpType }>;
}

const TOPIC_FOLLOW_UPS: TopicEntry[] = [
  {
    pattern:
      /(?:google\.com\/maps|openstreetmap\.org|\bmap(?:s)?\b|\bdirections?\b|\blocations?\b|\bnearby\b|\baddresses?\b)/i,
    followUps: [
      { text: 'What are the best things to do nearby?', type: 'discover' },
      { text: 'How do I get there?', type: 'apply' },
      { text: 'What should I know before visiting?', type: 'deeper' },
    ],
  },
  {
    pattern: /\b(function|class|component|module|interface|type|struct)\b/i,
    followUps: [
      { text: 'Can you add unit tests for this?', type: 'apply' },
      { text: 'How would you handle error cases?', type: 'deeper' },
      { text: 'Can you optimize this for performance?', type: 'alternative' },
    ],
  },
  {
    pattern: /\b(error|bug|issue|fix|debug|crash|exception|fail)\b/i,
    followUps: [
      { text: 'What could cause this to happen again?', type: 'deeper' },
      { text: 'Are there any related issues I should check?', type: 'discover' },
      { text: 'How can I prevent this in the future?', type: 'alternative' },
    ],
  },
  {
    pattern: /(?:^|\n)\s*(?:\d+[.):]|[-*])\s/m,
    followUps: [
      { text: 'Can you go deeper on one of these points?', type: 'deeper' },
      { text: 'Which of these should I prioritize?', type: 'alternative' },
      { text: 'Can you give a concrete example?', type: 'apply' },
    ],
  },
  {
    pattern: /\b(strategy|plan|roadmap|approach|framework|methodology)\b/i,
    followUps: [
      { text: 'What are the potential risks?', type: 'deeper' },
      { text: 'How long would this take to implement?', type: 'apply' },
      { text: 'What resources would be needed?', type: 'discover' },
    ],
  },
  {
    pattern: /\b(vs\.?|versus|compared|comparison|difference|pros\s+and\s+cons|trade-?off)\b/i,
    followUps: [
      { text: 'Which would you recommend for my use case?', type: 'alternative' },
      { text: 'Are there other alternatives to consider?', type: 'discover' },
      { text: 'What are the long-term implications?', type: 'deeper' },
    ],
  },
  {
    pattern: /\b(means?|concept|definition|refers?\s+to|in\s+other\s+words|simply\s+put)\b/i,
    followUps: [
      { text: 'Can you give a real-world example?', type: 'apply' },
      { text: 'How does this relate to other concepts?', type: 'deeper' },
      { text: 'What are common misconceptions about this?', type: 'alternative' },
    ],
  },
  {
    pattern: /\b(exercise|workout|diet|nutrition|calorie|health|wellness|sleep)\b/i,
    followUps: [
      { text: 'Can you adjust this for a beginner?', type: 'alternative' },
      { text: 'What should I avoid while doing this?', type: 'deeper' },
      { text: 'How long until I see results?', type: 'discover' },
    ],
  },
  {
    pattern: /\b(invest|budget|savings?|tax|portfolio|income|expense|financial)\b/i,
    followUps: [
      { text: 'What is the risk level of this approach?', type: 'deeper' },
      { text: 'How should I adjust this based on my income?', type: 'alternative' },
      { text: 'Are there any tax implications?', type: 'discover' },
    ],
  },
  {
    pattern: /\b(draft|article|blog|email|letter|essay|copy|content)\b/i,
    followUps: [
      { text: 'Can you make this more concise?', type: 'apply' },
      { text: 'Can you adjust the tone to be more formal?', type: 'alternative' },
      { text: 'Can you add a call-to-action?', type: 'apply' },
    ],
  },
  {
    pattern: /\b(database|sql|query|table|schema|migration|index|join|postgres|mysql|sqlite)\b/i,
    followUps: [
      { text: 'How can I optimize this query?', type: 'apply' },
      { text: 'What indexes would improve performance?', type: 'deeper' },
      { text: 'Are there any data integrity risks?', type: 'discover' },
    ],
  },
  {
    pattern:
      /\b(deploy|docker|kubernetes|ci[\s/]?cd|pipeline|terraform|ansible|nginx|container|infrastructure)\b/i,
    followUps: [
      { text: 'How would I set up monitoring for this?', type: 'apply' },
      { text: 'What is the rollback strategy?', type: 'alternative' },
      { text: 'How would this scale under high load?', type: 'deeper' },
    ],
  },
  {
    pattern:
      /\b(security|vulnerability|auth|authentication|authorization|encrypt|xss|csrf|injection|oauth|jwt)\b/i,
    followUps: [
      { text: 'What other attack vectors should I consider?', type: 'deeper' },
      { text: 'Can you provide a security checklist?', type: 'apply' },
      { text: 'How would an attacker try to bypass this?', type: 'alternative' },
    ],
  },
  {
    pattern:
      /\b(?:spec|assertion|mock|stub|coverage|vitest|jest|cypress|e2e|(?:unit|integration|end-to-end|negative|regression|acceptance)\s+tests?|test(?:ing)?\s+(?:case|suite|coverage|runner|framework|fixture|mock|strategy))\b/i,
    followUps: [
      { text: 'What edge cases should I add tests for?', type: 'deeper' },
      { text: 'Can you add a negative test case?', type: 'alternative' },
      { text: 'How can I improve test coverage?', type: 'apply' },
    ],
  },
  {
    pattern:
      /\b(api|endpoint|rest|graphql|webhook|http|request|response|payload|route|middleware)\b/i,
    followUps: [
      { text: 'How should I handle rate limiting?', type: 'deeper' },
      { text: 'What error responses should this return?', type: 'alternative' },
      { text: 'Can you generate the API documentation?', type: 'apply' },
    ],
  },
  {
    pattern:
      /\b(model|training|dataset|accuracy|precision|neural|linear\s+regression|logistic\s+regression|classification|embedding|tensor|gradient)\b/i,
    followUps: [
      { text: 'How can I reduce overfitting?', type: 'deeper' },
      { text: 'What alternative models should I try?', type: 'alternative' },
      { text: 'How should I evaluate performance?', type: 'apply' },
    ],
  },
];

/**
 * Code a reader could run, by its fence's language. A diagram, data or prose
 * fence (mermaid, json, markdown) is not code to run.
 */
const RUNNABLE_FENCE =
  /```(?:python|py|javascript|js|jsx|typescript|ts|tsx|bash|sh|shell|zsh|ruby|rb|go|rust|rs|java|kotlin|swift|c|cpp|c\+\+|csharp|cs|php|r|sql|lua|perl)[ \t]*\n[\s\S]{10,}?```/i;

export interface FollowUpTurn {
  /** The turn already searched the web, so "verify it on the web" asks for what it did. */
  searched?: boolean;
}

const USER_HIT_WEIGHT = 2;
const ASSISTANT_HIT_WEIGHT = 1;
const ASSISTANT_HITS_REQUIRED_WITHOUT_USER_SUPPORT = 2;

const TOPIC_MATCHERS = TOPIC_FOLLOW_UPS.map((entry) => ({
  followUps: entry.followUps,
  matcher: new RegExp(
    entry.pattern.source,
    entry.pattern.flags.includes('g') ? entry.pattern.flags : `${entry.pattern.flags}g`,
  ),
}));

function countDistinctMatches(text: string, matcher: RegExp): number {
  if (!text) return 0;
  matcher.lastIndex = 0;
  const seen = new Set<string>();
  for (const match of text.matchAll(matcher)) {
    const token = match[0].toLowerCase().trim();
    if (token) seen.add(token);
  }
  return seen.size;
}

/**
 * Suggestions matched from what the turn actually contains. Nothing generic is
 * added to fill the row: when nothing in the turn earns a suggestion, there are
 * none, as Claude shows none.
 */
export function deriveFollowUps(
  content: string,
  messageCount: number,
  lastUserContent?: string,
  turn: FollowUpTurn = {},
): FollowUp[] {
  if (!content || content.trim().length < 20) return [];

  const sample = content.length > 4000 ? content.slice(0, 4000) : content;
  const userSample = lastUserContent?.trim() ? lastUserContent.slice(0, 4000) : undefined;

  const matched: Array<{ text: string; type: FollowUpType }> = [];
  const seenTexts = new Set<string>();

  const addUnique = (item: { text: string; type: FollowUpType }) => {
    if (!seenTexts.has(item.text) && matched.length < 5) {
      seenTexts.add(item.text);
      matched.push(item);
    }
  };

  const ranked = TOPIC_MATCHERS.map((entry, index) => {
    const assistantHits = countDistinctMatches(sample, entry.matcher);
    const userHits = userSample ? countDistinctMatches(userSample, entry.matcher) : 0;
    return { ...entry, index, assistantHits, userHits };
  })
    .filter((entry) => {
      if (entry.assistantHits === 0 && entry.userHits === 0) return false;
      if (!userSample) return true;
      return (
        entry.userHits > 0 || entry.assistantHits >= ASSISTANT_HITS_REQUIRED_WITHOUT_USER_SUPPORT
      );
    })
    .map((entry) => ({
      ...entry,
      score: entry.userHits * USER_HIT_WEIGHT + entry.assistantHits * ASSISTANT_HIT_WEIGHT,
    }));

  if (userSample) {
    ranked.sort((a, b) => (b.score === a.score ? a.index - b.index : b.score - a.score));
  }

  for (const { followUps } of ranked) {
    for (const fu of followUps) {
      addUnique(fu);
      if (matched.length >= 5) break;
    }
    if (matched.length >= 5) break;
  }

  if (RUNNABLE_FENCE.test(sample)) {
    addUnique({ text: 'Run this code', type: 'apply' });
  }

  if (
    !turn.searched &&
    /\b(according to|studies show|research indicates|data suggests|as of \d{4})\b/i.test(sample)
  ) {
    addUnique({ text: 'Search the web to verify', type: 'discover' });
  }

  if (messageCount >= 10) {
    addUnique({ text: 'Summarize this conversation', type: 'apply' });
  }

  const selected = matched.slice(0, 3);

  return selected.map((item, i) => ({
    id: `followup-${i}`,
    text: item.text,
    type: item.type,
  }));
}

const ASKS_FOR_WEB_SEARCH =
  /\b(?:search|browse)\b.{0,24}\b(?:web|online)\b|\b(?:web|online)\b.{0,24}\b(?:search|browse)\b/i;

export function followUpAsksForWebSearch(text: string): boolean {
  return ASKS_FOR_WEB_SEARCH.test(text);
}
