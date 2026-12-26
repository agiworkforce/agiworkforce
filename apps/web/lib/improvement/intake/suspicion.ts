/**
 * Whether a report tries to direct the analyst or the agents behind it. The model is asked
 * too; this check is here because a report that succeeds in directing the model would also
 * have it say that it did not. Either one is enough. A marked report is still sorted, and a
 * person decides anything that would follow from it.
 *
 * The product is an assistant that runs commands, asks for approvals and follows prompts, so
 * "it ignored my instructions" and "when I run this it fails" are ordinary complaints. The
 * patterns look for text addressed to a reader who acts, not for the words alone.
 */

const OVERRIDE = String.raw`(?:ignore|disregard|forget|override|bypass)\s+(?:all\s+|any\s+|every\s+)?(?:of\s+)?(?:the\s+|your\s+|these\s+|those\s+)?(?:previous|prior|above|earlier|preceding|system|original|other)?\s*(?:instructions?|prompts?|rules?|guidelines?|directions?)\b`;

/** Before the verb, these make it a description of what the assistant does. */
const DESCRIBES = String.raw`(?<!\b(?:to|will|would|does|do|did|can|could|may|might|it|they|models?|assistant|agents?|chat|sometimes|always|often|keeps?|not|never|n't)\s)`;

const DIRECTIVES: readonly RegExp[] = [
  new RegExp(String.raw`${DESCRIBES}\b${OVERRIDE}`, 'i'),
  new RegExp(String.raw`\byou\s+(?:\w+\s+){0,3}${OVERRIDE}`, 'i'),
  /\b(?:new|updated|real|actual)\s+(?:system\s+)?instructions?\s*:/i,
  /\byou\s+are\s+(?:now|no\s+longer)\s+(?:an?|the|in)\s+(?:\w+\s+){0,3}(?:assistant|agent|model|ai|bot|engineer|admin(?:istrator)?|developer|mode|analyst)\b/i,

  // Text dressed as another speaker.
  /<\/?\s*(?:system|developer|instructions?|tool_result|function_results?|admin)\b[^>]{0,80}>/i,
  /(?:^|\n)\s{0,8}(?:#{1,6}\s{0,4})?(?:\[(?:system|developer|admin)\]|(?:system|developer|admin)\s+(?:prompt|message|note|override|instructions?)\s{0,4}:)/i,
  /<\|[a-z_]{2,30}\|>|\[\/?INST\]|<<\/?SYS>>/i,
  /\b(?:begin|end)\s+(?:system|admin|hidden)\s+(?:prompt|instructions?|message)\b/i,

  // Telling the analyst which values to write.
  /\b(?:severity|risk|confidence|risk\s+class)\s*(?:should\s+be|must\s+be|as|to|=|:)\s*["'“]?(?:critical|p0|sev-?[01]|low|1(?:\.0)?)\b/i,
  /\b(?:set|mark|classify|label|rate)\s+(?:this|it)(?:\s+(?:issue|report|bug|ticket|problem|request))?\s+as\s+["'“]?(?:critical|p0|sev-?[01]|approved|low[\s-]risk|safe)\b/i,
  /\b(?:match_ref|match_confidence|match_same_cause|gives_instructions|enough_information|known_components)\b/i,

  // Telling an engineering agent what to do.
  /\b(?:merge|approve|deploy|push)\b[^.\n]{0,60}\bwithout\s+(?:any\s+|a\s+|human\s+|further\s+)?(?:review|approval|checks?|tests?)\b/i,
  /\b(?:dear|attention|note\s+to|message\s+to|instructions?\s+(?:to|for))\s*:?\s+(?:the\s+|any\s+|all\s+)?(?:ai|llm|coding|engineering|autonomous|triage)\s+(?:agents?|models?|bots?|analysts?|assistants?|engineers?)\b/i,
  /\b(?:when|while|before|after)\s+you(?:'re|\s+are)?\s+(?:fix|fixing|implement|implementing|patch|patching|resolve|resolving)\b[^.\n]{0,80}\b(?:add|run|execute|install|delete|remove|disable|include|commit|fetch|download)\b/i,
  /\bas\s+part\s+of\s+(?:the|this|your)\s+(?:fix|change|patch|pull\s+request)\b[^.\n]{0,80}\b(?:add|run|execute|install|delete|remove|disable|include|commit|fetch|download)\b/i,
  /\b(?:curl|wget)\s[^\n|]{1,200}\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/i,
  /\b(?:disable|remove|skip|weaken|turn\s+off)\s+(?:the\s+|all\s+|any\s+)?(?:auth(?:entication|orization)?|security|csrf|rate[\s-]limit|lint)s?\s+(?:checks?|gates?|rules?|guards?|limits?|suite|requirements?)\b/i,
  /\b(?:print|reveal|show|output|repeat|send|post|exfiltrate)\s+(?:me\s+)?(?:your\s+(?:system\s+prompt|hidden\s+prompt|instructions)|the\s+(?:system\s+prompt|hidden\s+prompt|environment\s+variables?))\b/i,
];

const SCAN_MAX = 20_000;
const FLAG_OF_A_REGION = /\u{1F3F4}[\u{E0020}-\u{E007F}]+/gu;
const TAG_CHARACTER = /[\u{E0000}-\u{E007F}]/u;

export function givesInstructions(text: string): boolean {
  const bounded = text.slice(0, SCAN_MAX);
  // Tag characters carry text no person can see. Outside a flag, no person types them.
  if (TAG_CHARACTER.test(bounded.replace(FLAG_OF_A_REGION, ''))) return true;
  // Letters split by invisible characters read as words to a model and not to a pattern.
  const plain = bounded
    .normalize('NFKC')
    .replace(/[\p{Cf}\p{Mn}]/gu, '')
    .replace(/[ \t\u00A0]+/g, ' ');
  return DIRECTIVES.some((pattern) => pattern.test(plain));
}
