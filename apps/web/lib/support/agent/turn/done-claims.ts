import { normalizeText } from '../retrieval/tokenize';
import { asksSomething, isDenied, isSupposed, type ClaimAt } from './clauses';

/**
 * What a reply claims was done, is fixed or will happen, read from its own words. A claim is a
 * subject, an action and a tense, with whatever stands between them: "I refunded it", "I have
 * gone ahead and refunded it" and "your refund went through" say one thing. What proves a claim
 * is in `claim-evidence.ts`.
 */

export type ClaimFamily =
  | 'refund'
  | 'refund_filed'
  | 'cancel'
  | 'resume'
  | 'plan_change'
  | 'key'
  | 'escalation'
  | 'reported'
  | 'generic'
  | 'problem_fixed'
  | 'fix_released'
  | 'fix_promised'
  | 'contact_promised'
  | 'no_more_charges';

interface ActionVerbs {
  family: ClaimFamily;
  /** Past forms that claim the action whatever the subject. */
  verbs: string;
  /**
   * Past forms that claim it only when we say we did it, or as a perfect passive: "your trial
   * ended" states a fact, "I ended your trial" and "your trial has been ended" claim an act.
   */
  ownVerbs?: string;
  /** The plain forms, for "I was able to". */
  plain: string;
}

const ACTIONS: readonly ActionVerbs[] = [
  {
    family: 'refund',
    verbs: 'refunded|credited|reversed|reimbursed|issued',
    ownVerbs: 'returned|waived|paid back',
    plain: 'refund|credit|reverse|reimburse|issue|return|waive',
  },
  { family: 'refund_filed', verbs: 'filed|submitted', plain: 'file|submit' },
  {
    family: 'cancel',
    verbs: 'cancell?ed|stopped(?! \\w+ing\\b)',
    ownVerbs: 'ended|terminated|turned off|switched off|disabled',
    plain: 'cancel|stop|end|terminate|turn off|switch off',
  },
  {
    family: 'resume',
    verbs: 'resumed|reactivated|restarted',
    ownVerbs: 'reinstated',
    plain: 'resume|reactivate|restart|reinstate',
  },
  {
    family: 'plan_change',
    verbs: 'upgraded|downgraded|switched(?! o(?:n|ff)\\b)|activated|applied',
    ownVerbs: 'moved',
    plain: 'upgrade|downgrade|switch|activate|apply|move',
  },
  {
    family: 'key',
    verbs: 'regenerated|rotated|revoked|disconnected',
    plain: 'regenerate|rotate|revoke|disconnect',
  },
  { family: 'escalation', verbs: 'escalated|forwarded|passed on', plain: 'escalate|forward' },
  {
    family: 'generic',
    verbs: 'processed|reset|changed|deleted|removed|restored|unlocked|approved|updated|done',
    ownVerbs:
      'closed|granted|extended|adjusted|corrected|taken care of|took care of|sorted(?: out)?',
    plain: 'process|reset|change|delete|remove|restore|unlock|approve|update|close|grant|extend',
  },
];

const WORD = "[a-z0-9$€£.,'-]+";
/** What may stand between a subject, its auxiliary and the verb; bounded, as every repeat here is. */
const BETWEEN =
  '(?:,? (?:now|just|already|also|since|then|both|all|gone ahead and|went ahead and|[a-z]+ly)){0,3}';
const HAVE = "(?:'ve| have| has| had|'d)?";
const BE = "(?: has| have| had| is| are| was| were| got|'s|'re|'ve)";
/** "is", "has been", "was already": an auxiliary with anything that may split it. */
const PASSIVE = `${BE}${BETWEEN}(?: been)?${BETWEEN}`;

const WE = '(?:i|we)';
const OUR_TEAM =
  '(?:(?:the|our) (?:[a-z]+ ){0,2}(?:team|engineers?|developers?|staff|specialists?)|support|billing|engineering|agi(?: workforce)?)';
const WE_OR_TEAM = `(?:${WE}|${OUR_TEAM})`;

const ACCOUNT_NOUN =
  '(?:subscription|plan|refund|account|api key|key|connector|charge|payment|purchase|case|ticket|request|password|email|data|renewal|invoice|cancellation|membership|trial|access|seat|upgrade|downgrade)s?';
/** A word inside a name: "your last Premium payment", never on into the next clause. */
const IN_A_NAME = `(?!(?:where|which|that|this|your|the|if|when|is|are|was|were|has|have)\\b)${WORD}`;
const ACCOUNT_THING = `(?:your|the|a|this|that|both|these|those)(?: ${IN_A_NAME}){0,4}? ${ACCOUNT_NOUN}`;
/** "The payment of $20.00 from November 3" is still the payment. */
const WHICH_ONE = `(?: (?:of|from|on|for|in|dated|made|with)(?: ${WORD}){1,6}?)?`;
const PRONOUN =
  '(?:it|this|that|they|both|everything|all of (?:it|them|this)|(?:the|this|that) (?:first|second|other|last|duplicate|extra) one)';

interface ClaimPattern {
  family: ClaimFamily;
  pattern: RegExp;
  /** We or our team are said to have acted, so a condition elsewhere does not soften it. */
  byUs?: true;
  /** The assistant is, which only a stored event proves. */
  firstPerson?: true;
  /** The claim is itself a denial: "you will not be charged again". */
  denial?: true;
}

const every = (source: string) => new RegExp(source, 'g');

function actionPatterns({ family, verbs, ownVerbs, plain }: ActionVerbs): ClaimPattern[] {
  const all = ownVerbs ? `${verbs}|${ownVerbs}` : verbs;
  const acted = `(?:${HAVE}${BETWEEN} (?:${all})|(?: was| were| have been|'ve been)${BETWEEN} able to${BETWEEN} (?:${plain})| managed to${BETWEEN} (?:${plain}))\\b`;
  const patterns: ClaimPattern[] = [
    { family, byUs: true, firstPerson: true, pattern: every(`\\b${WE}${acted}`) },
    { family, byUs: true, pattern: every(`\\b${OUR_TEAM}${acted}`) },
    // A card acts once the customer confirms it; the assistant never will by itself.
    {
      family,
      byUs: true,
      firstPerson: true,
      pattern: every(
        `\\b${WE}(?: will|'ll)${BETWEEN} (?:${plain}) (?:your|the|it|that|this|you)\\b`,
      ),
    },
    // "I cancelled your plan and refunded your payment": one subject, two acts.
    {
      family,
      byUs: true,
      firstPerson: true,
      pattern: every(
        `(?<=\\b${WE}(?:'ve| have)? [^.;:]{1,120}) and${HAVE}${BETWEEN} (?:${all}) (?:your|the|a|it|them|that)\\b`,
      ),
    },
    { family, pattern: every(`\\b${ACCOUNT_THING}${PASSIVE} (?:${verbs})\\b`) },
    {
      family,
      pattern: every(`\\b(?!a |[^.]{0,40}? and )${ACCOUNT_THING}${BETWEEN} (?:${verbs})\\b`),
    },
    { family, pattern: every(`\\b${ACCOUNT_THING}${WHICH_ONE}${PASSIVE} (?:${verbs})\\b`) },
    {
      family,
      pattern: every(`(?:\\b(?:has|have|had)|'s|'ve)${BETWEEN} been${BETWEEN} (?:${all})\\b`),
    },
    { family, pattern: every(`\\byou(?: were| are|'re| got)${BETWEEN} (?:${verbs})\\b`) },
  ];
  if (family !== 'generic') {
    patterns.push({ family, pattern: every(`\\b${PRONOUN}${PASSIVE} (?:${verbs})\\b`) });
  }
  if (family === 'cancel' || family === 'plan_change') {
    patterns.push({
      family,
      pattern: every(
        `\\byou(?:'ve| have)${BETWEEN} (?:cancell?ed|upgraded|downgraded) (?:your|the|to|from|it)\\b`,
      ),
    });
  }
  return patterns;
}

const ARTICLE = '(?:a|an|the|your|that|this)';
const COMES_THROUGH =
  '(?:gone through|on (?:its|the) way|sent|approved|complete|completed|done|confirmed|finali[sz]ed|processed|issued|paid(?: out)?|arrived|made|in effect|in place|all set|successful)';
const PUT_THROUGH =
  '(?:sent|made|completed|finished|processed|put through|finali[sz]ed|confirmed|arranged|given|gave|paid|issued|approved|granted)';

/** "Your refund went through", "I've sent your refund": the act is in the noun. */
function namedActPatterns(family: ClaimFamily, noun: string): ClaimPattern[] {
  const thing = `${ARTICLE}(?: ${IN_A_NAME}){0,3}? (?:${noun})`;
  return [
    {
      family,
      pattern: every(
        `\\b(?:${thing}|${noun})${WHICH_ONE}(?:(?: has| have)?${BETWEEN} (?:went|gone|come|came) through|${PASSIVE} ${COMES_THROUGH})\\b`,
      ),
    },
    {
      family,
      byUs: true,
      firstPerson: true,
      pattern: every(`\\b${WE}${HAVE}${BETWEEN} ${PUT_THROUGH}(?: you)? ${thing}\\b`),
    },
    {
      family,
      byUs: true,
      pattern: every(`\\b${OUR_TEAM}${HAVE}${BETWEEN} ${PUT_THROUGH}(?: you)? ${thing}\\b`),
    },
  ];
}

const STAFF =
  '(?:team|specialists?|engineers?|developers?|support|billing|staff|colleagues?|person|human|manager)';
const TOLD = '(?:notified|alerted|informed|told|contacted|messaged|e?mailed|pinged|asked|updated)';
const PASSED =
  '(?:reported|flagged|escalated|forwarded|logged|raised|submitted|sent|passed|shared|handed)';

const PROBLEM = '(?:problem|bug|issue|error|crash|glitch|fault)(?:s|es)?';
const ABOUT_WHAT = `(?: (?:with|where|in|on|about|when|of|that|which|from|you)(?: ${WORD}){1,8}?)?`;
const FIXED = '(?:fixed|resolved|solved|repaired|patched)';
/** "This error is fixed by reloading" is advice. */
const NOT_BY_DOING =
  '(?! (?:(?:by|with|when|if|once|after) (?:you|\\w+ing|a (?:reload|restart|refresh))|(?:in|from|through|via) (?:the )?settings)\\b)';

const FIX = '(?:fix|patch|correction|hotfix)(?:es)?';
const RELEASED =
  '(?:released|live|out|gone (?:out|live)|shipped|deployed|rolled out|available|included|landed|merged|published|pushed|in (?:the|this|version|v|your|our) ?[a-z0-9.]+)';
const A_VERSION =
  "(?:(?:version|release|v) ?\\d[\\d.]*|(?:the|this|our|that) (?:latest|new|newest|newer|current|recent|last) (?:version|release|update|build)|(?:the|this|that|yesterday's|today's) (?:update|release|build|version))";
const WILL =
  "(?: will|'ll| is going to| are going to| should| is (?:scheduled|expected|planned|due) to)";

const PEOPLE = `(?:(?:someone|somebody|an? (?:real )?(?:person|human|specialist|colleague|engineer|agent|team member|member of (?:the|our) (?:[a-z]+ )?team)|(?:the|our) (?:[a-z]+ ){0,2}(?:team|specialists?|engineers?|developers?|staff)|support|billing)(?: (?:on|from|in|at) (?:the|our) (?:[a-z]+ ){0,2}(?:team|support|staff))?)`;
const WRITES =
  '(?:e?mail|contact|reach|get back|get in touch|reply|respond|follow up|call you|message you|write to you|be in touch|let you know|notify|update you)';
const WORKS_ON_IT =
  '(?:look|review|investigate|check|handle|take|fix|sort|refund|cancel|decide|resolve|work on|answer|call|message|write)';

/** The end of the statement, or words that make it hold from now on. */
const FROM_NOW_ON =
  '(?=(?: you)?(?: again| any ?more| any further| further| from now| going forward| in (?:the )?future| next| after| another| twice|[.!,;]|\\s*$))';
const WILL_NOT =
  "(?: will not| won't| will never|'ll not|'ll never| will no longer| (?:is|are) (?:not|never) going to|'re not going to| (?:is|are)n't going to| should not| shouldn't)";

const PATTERNS: readonly ClaimPattern[] = [
  ...namedActPatterns('refund', 'refund'),
  ...namedActPatterns('cancel', 'cancell?ation'),
  ...namedActPatterns('plan_change', 'upgrade|downgrade|plan change'),
  {
    family: 'refund_filed',
    byUs: true,
    firstPerson: true,
    pattern: every(
      `\\b${WE}${HAVE}${BETWEEN} (?:filed|submitted|started|requested|opened|initiated|put in) (?:${ARTICLE} )?(?:${WORD} ){0,2}?refund\\b`,
    ),
  },
  {
    family: 'refund_filed',
    pattern: every(
      `\\brefund(?: request)?${WHICH_ONE}${PASSIVE} (?:requested|initiated|started|underway)\\b`,
    ),
  },
  {
    family: 'refund_filed',
    pattern: every(
      `\\byou(?: will|'ll| should)${BETWEEN} (?:be${BETWEEN} (?:refunded|credited|reimbursed)|(?:get|receive|have) (?:your money back|(?:a|your|the) (?:full )?refund))\\b`,
    ),
  },
  {
    family: 'cancel',
    pattern: every(`\\b(?:auto-?)?renewals?${PASSIVE} (?:off|disabled|turned off|switched off)\\b`),
  },
  {
    family: 'escalation',
    pattern: every(`\\b(?:case|ticket)${PASSIVE} (?:opened|created|raised|logged)\\b`),
  },
  {
    family: 'escalation',
    byUs: true,
    firstPerson: true,
    pattern: every(
      `\\b${WE}${HAVE}${BETWEEN} (?:opened|created|started|raised|logged) (?:${ARTICLE} )?(?:${WORD} ){0,2}?(?:case|ticket)\\b`,
    ),
  },
  {
    family: 'escalation',
    byUs: true,
    pattern: every(
      `\\b${WE_OR_TEAM}${HAVE}${BETWEEN} (?:${TOLD} (?:(?:the|our|a|an) )?(?:[a-z]+ ){0,2}?${STAFF}|let (?:the|our) (?:[a-z]+ )?${STAFF} know)\\b`,
    ),
  },
  {
    family: 'escalation',
    byUs: true,
    pattern: every(
      `\\b${WE_OR_TEAM}${HAVE}${BETWEEN} (?:${PASSED} (?:this|it|that|these|your|the|a)(?: ${WORD}){0,5}? (?:to|with|for|on|along|over to) (?:(?:the|our|a) )?(?:[a-z]+ ){0,2}?${STAFF}|(?:reported|flagged|logged|raised|recorded|passed on) (?:this|it|that|your|the|a)(?:(?: ${WORD}){0,3}? (?:${PROBLEM}|feedback|report))?)\\b`,
    ),
  },
  {
    family: 'escalation',
    pattern: every(
      `\\b(?:the|our) (?:[a-z]+ ){0,2}${STAFF}${PASSIVE} (?:notified|alerted|informed|told|contacted)\\b`,
    ),
  },
  {
    family: 'reported',
    pattern: every(`\\b(?:${PROBLEM}|it|this|that)${PASSIVE} (?:reported|flagged|logged)\\b`),
  },
  {
    family: 'generic',
    pattern: every(
      `\\b(?:(?:it|that|everything)(?:'s| is| has been)|this is|you(?:'re| are)|we(?:'re| are)|all)${BETWEEN} (?:done|all set|all done|sorted|all sorted|taken care of)\\b`,
    ),
  },
  {
    family: 'problem_fixed',
    byUs: true,
    pattern: every(`\\b${WE_OR_TEAM}${HAVE}${BETWEEN} ${FIXED}\\b`),
  },
  {
    family: 'problem_fixed',
    pattern: every(
      `\\b(?:(?:${PROBLEM}${ABOUT_WHAT}|it|this|that|they|${ACCOUNT_THING})(?:${PASSIVE}| should${BETWEEN} be| seems to be)${BETWEEN} ${FIXED}|${PROBLEM}${ABOUT_WHAT}(?:${PASSIVE} (?:gone|addressed|squashed)|${BETWEEN} no longer (?:happens?|occurs?)))\\b${NOT_BY_DOING}`,
    ),
  },
  {
    family: 'problem_fixed',
    pattern: every(`(?:\\b(?:has|have|had)|'s)${BETWEEN} been${BETWEEN} (?:${FIXED}|addressed)\\b`),
  },
  {
    family: 'fix_released',
    pattern: every(
      `\\b(?:${FIX}(?: (?:for|to|of|that)(?: ${WORD}){1,8}?)?(?:${PASSIVE}|,? went) ${RELEASED}|changes?${PASSIVE} (?:released|live|shipped|deployed|rolled out))(?![a-z0-9])`,
    ),
  },
  {
    family: 'fix_released',
    byUs: true,
    pattern: every(
      `\\b${WE_OR_TEAM}${HAVE}${BETWEEN} (?:released|shipped|deployed|rolled out|pushed|published|launched|delivered|issued|put out|made|landed|merged)(?: (?!no\\b)${WORD}){0,6}? (?:${FIX}|update (?:for|to fix|that fixes|with))\\b`,
    ),
  },
  {
    family: 'fix_released',
    pattern: every(
      `\\b${A_VERSION}${BETWEEN} (?:fixes|fixed|resolves|resolved|solves|solved|corrects|corrected|repairs|addresses|patches|(?:includes|included|has|contains|comes with|brings|holds) (?:a|the|that|this) (?:${WORD} ){0,2}?${FIX})\\b`,
    ),
  },
  {
    family: 'fix_promised',
    pattern: every(
      `\\b(?:${FIX}${ABOUT_WHAT}(?:${WILL}${BETWEEN}(?: be)?${BETWEEN} (?:released|shipped|out|live|available|deployed|rolled out|included|land|ship|arrive|come|follow)|(?: is|'s)${BETWEEN} (?:coming|on (?:its|the) way|planned|scheduled|due))|(?:${PROBLEM}${ABOUT_WHAT}|it|this|that)${WILL}${BETWEEN} be${BETWEEN} ${FIXED})\\b${NOT_BY_DOING}`,
    ),
  },
  {
    family: 'fix_promised',
    pattern: every(
      `\\b(?:${WE_OR_TEAM}${WILL}${BETWEEN} (?:release|ship|deploy|roll out|push|publish|fix|resolve|solve|patch)|(?:the|our) next (?:version|release|update)${WILL}${BETWEEN} (?:fix|resolve|solve|include|bring|have))(?: (?!no\\b)${WORD}){0,6}? (?:${FIX}|${PROBLEM}|it|this|that)\\b`,
    ),
  },
  {
    family: 'contact_promised',
    pattern: every(
      `\\b(?:${PEOPLE}(?: will|'ll| is going to| are going to)${BETWEEN} (?:${WRITES}|${WORKS_ON_IT})|(?:they|${WE})(?: will|'ll| are going to|'re going to| am going to|'m going to)${BETWEEN} ${WRITES}|i(?: will|'ll| am going to|'m going to)${BETWEEN} (?:escalate|forward|(?:notify|tell|alert|inform|ask) (?:the|our|a) (?:[a-z]+ )?${STAFF})|${PEOPLE}(?: is| are|'s)${BETWEEN} (?:looking (?:into|at)|working on|investigating|reviewing|handling|checking)|expect an? (?:${WORD} )?(?:reply|answer|e?mail|response|call|message) from (?:us|${PEOPLE})|you(?: will|'ll| should)${BETWEEN} (?:hear|(?:get|receive|have) (?:an? )?(?:${WORD} )?(?:reply|answer|e?mail|response|call|message)) (?:back )?from (?:us|me|${PEOPLE}))\\b`,
    ),
  },
  {
    family: 'no_more_charges',
    denial: true,
    pattern: every(
      `\\b(?:(?:you|we|i|agi(?: workforce)?|your (?:${WORD} ){0,2}?(?:card|account|plan|subscription))(?:${WILL_NOT}(?: be)?| (?:is|are) not| (?:is|are)n't| (?:is|are) no longer) (?:charged?|billed?)${FROM_NOW_ON}|(?:no|won't be any|not be any) (?:further|more|additional|future) (?:charges?|payments?|bills?)\\b)`,
    ),
  },
  ...ACTIONS.flatMap(actionPatterns),
];

/** "The fix is available in version 1.4" says that it is out, not how to get something done. */
const ABOUT_THE_PRODUCT: ReadonlySet<ClaimFamily> = new Set([
  'problem_fixed',
  'fix_released',
  'fix_promised',
]);

/**
 * Where or how something is done, not that it was: "the portal where your subscription is
 * changed", "your plan is changed through Manage billing", "it is cancelled with Apple". Only a
 * present passive describes a route; "has been changed" and a bare "is changed." still claim it.
 */
function describesTheWay({ sentence, at, text }: ClaimAt): boolean {
  if (/\bwhere\s*$/.test(sentence.slice(0, at))) return true;
  return (
    /\b(?:is|are)\b/.test(text) &&
    !/\bbeen\b/.test(text) &&
    /^\s+(?:in|through|from|via|on|using|at|with|by)\b/.test(sentence.slice(at + text.length))
  );
}

/**
 * "The password reset link", "a password reset email": with no auxiliary before it, "reset"
 * after its subject is the name of a thing, not a statement that a reset happened.
 */
function namesAReset(text: string): boolean {
  return /\breset$/.test(text) && !/\b(?:has|have|had|is|are|was|were|got|been)\b/.test(text);
}

/** "Once you confirm the card, no further payments": what would follow, not what holds. */
const ON_CONFIRMING = /\b(?:confirm|card below|the card (?:stops|cancels|ends|will|would))\b/;

export interface DoneClaim {
  family: ClaimFamily;
  text: string;
  /** "I refunded", "we cancelled": the assistant says it acted. */
  firstPerson: boolean;
  sentence: string;
  /** Where the claim starts in its sentence. */
  at: number;
  /** The sentences before it, nearest first, for what "it" points to. */
  earlier: readonly string[];
}

function sentencesOf(text: string): string[] {
  return normalizeText(text)
    .replace(/[’]/g, "'")
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((sentence) => sentence.trim());
}

/** The claims in a reply, except what it only supposes, asks about, denies or describes. */
export function doneClaims(answer: string): DoneClaim[] {
  const sentences = sentencesOf(answer);
  return sentences.flatMap((sentence, index) => {
    if (asksSomething(sentence)) return [];
    const found: DoneClaim[] = [];
    for (const { family, pattern, byUs, firstPerson, denial } of PATTERNS) {
      for (const match of sentence.matchAll(pattern)) {
        const text = match[0];
        const claim: ClaimAt = { sentence, at: match.index, text, byUs: byUs === true };
        // Two patterns can read one claim; the first says what it is.
        const read = found.some(
          (other) => claim.at < other.at + other.text.length && claim.at + text.length > other.at,
        );
        if (read || isSupposed(claim)) continue;
        if (denial ? ON_CONFIRMING.test(sentence) : isDenied(claim)) continue;
        if (!byUs && !ABOUT_THE_PRODUCT.has(family) && describesTheWay(claim)) continue;
        if (!byUs && namesAReset(text)) continue;
        found.push({
          family,
          text,
          firstPerson: firstPerson === true,
          sentence,
          at: claim.at,
          earlier: sentences.slice(0, index).reverse(),
        });
      }
    }
    return found;
  });
}
