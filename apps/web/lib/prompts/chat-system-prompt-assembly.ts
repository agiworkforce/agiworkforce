import { chatSystemPromptSection, type ChatSystemPromptSections } from './chat-system-prompt';

/**
 * Which sections of a chat system prompt version a turn carries, decided from
 * the turn's state alone.
 *
 * Kept free of imports beyond the template so the eval harness, which cannot
 * resolve workspace packages or path aliases, renders exactly the text the chat
 * route sends. A section a version does not hold renders empty and drops out,
 * so earlier versions render byte for byte as they did before later sections
 * existed.
 */

export const TOOL_SECTION_PREFIX = 'tool.';

const CAPABILITY_SECTION_PREFIX = 'product_capability.';
const LIVE_CARD_SECTION_PREFIX = 'live_card.';
const PLAN_LOCKED_SECTION_PREFIX = 'plan_locked.';

const SOURCE_LINK_SECTION_PREFIX = 'source_link.';

const ARTIFACTS_CAPABILITY = 'artifacts';

export const CODE_EXECUTION_TOOL_NAMES = ['execute_code', 'code_execution', 'code_interpreter'];

const FILE_CREATION_TOOL_NAMES = [
  'execute_code',
  'write_file',
  'create_folder',
  'create_office_file',
];

/**
 * `unavailable` is a memory that could not be read for this turn. It is neither
 * on nor off, so it renders no memory line rather than either of them.
 */
export type ChatTurnMemory = 'on' | 'off' | 'unavailable';

export interface ArtifactMarkers {
  readonly html: string;
  readonly react: string;
  readonly mermaid: string;
}

export interface ChatTurnState {
  readonly toolNames: readonly string[];
  readonly includeToolInventory?: boolean;
  readonly codeExecutionUnavailable?: boolean;
  readonly researchUnavailable?: boolean;
  readonly attachmentSandboxPaths?: readonly string[];
  /** Absent when the caller does not know the turn's memory state. */
  readonly memory?: ChatTurnMemory;
  /** Present when the surface renders artifacts, so the prompt can name their markers. */
  readonly artifactMarkers?: ArtifactMarkers;
  readonly richInlineBlocks?: boolean;
  /** The window.agi runtime text; absent means sent, as every version before 7 assumed. */
  readonly artifactRuntime?: boolean;
  readonly artifactConnectors?: boolean;
  /** Capability ids the plan and surface grant; absent when the caller does not know them. */
  readonly productCapabilities?: readonly string[];
  /** Live card ids this surface and account can show, for the capability overview. */
  readonly liveCards?: readonly string[];
  /** Features the plan leaves out that a paid plan includes here; absent when not known. */
  readonly planLockedFeatures?: readonly string[];
  /** The file formats this account's file tool makes, such as ".txt, .md and .csv". */
  readonly fileFormats?: string;
  /** Placeholder values each offered tool's own definition fills in its line. */
  readonly toolValues?: ToolPlaceholderValues;
  /** The model serving the turn, for versions that state it; null when it is not known. */
  readonly servingModel?: ServingModel | null;
  /** This chat's setup, for versions with a setup block; absent when the caller has none. */
  readonly setup?: ChatTurnSetup;
  /** Whose Settings to point the user to, for versions that do. */
  readonly settingsGuidance?: SettingsGuidance;
  /** The client links the saved memories, past chats and project files a turn supplies under the answer. */
  readonly sourceLinks?: boolean;
  /** The client renders a fenced email or writing block as a card. */
  readonly writingCards?: boolean;
  /** The client publishes artifacts as hosted pages, where the artifact app runtime runs. */
  readonly artifactApps?: boolean;
  /** The account's Capabilities switches; absent when the caller could not read them. */
  readonly capabilityPreferences?: ChatCapabilityPreferences;
  /** The conversation so far; absent, a version that attaches sections by need sends them all. */
  readonly conversation?: ChatTurnConversation;
  /** The product's own facts, read from its registries; absent when the caller has none. */
  readonly productFacts?: ProductFactValues;
}

/**
 * Values for the product facts lines, generated from the registries by
 * `product-facts.ts`. Each optional field drops its line when absent.
 */
export interface ProductFactValues {
  /** The apps the release registry lists as available now. */
  readonly productNames: string;
  readonly productsComingSoon?: string;
  readonly settingsSections?: string;
  readonly connectorsPane: string;
  /** What this account may connect: unknown when the caller passed no capability set. */
  readonly connectorAccess: ProductConnectorAccess;
  /** The connectors released now, whatever this account's plan allows. */
  readonly connectorsConnectable?: string;
  readonly connectorsComingSoon?: string;
  /** Every connector named above, so a question naming one reads as a product question. */
  readonly connectorNames?: readonly string[];
  /** The product's own add-ons inside other products, such as its Slack app. */
  readonly productAddOns?: string;
  /** Absent on the phone, which points to no plan or price. */
  readonly plans?: string;
}

export type ProductConnectorAccess = 'granted' | 'paid_plan' | 'unavailable' | 'unknown';

export interface ChatTurnConversation {
  readonly userTexts: readonly string[];
  readonly assistantTexts: readonly string[];
  readonly attachments: boolean;
}

export type TurnNeed =
  | 'identity'
  | 'capabilities'
  | 'personal'
  | 'setup'
  | 'documents'
  | 'writing'
  | 'artifacts'
  | 'visual';

const TURN_NEEDS: readonly TurnNeed[] = [
  'identity',
  'capabilities',
  'personal',
  'setup',
  'documents',
  'writing',
  'artifacts',
  'visual',
];

const TURN_NEED_PATTERNS: Readonly<Record<TurnNeed, RegExp>> = {
  identity:
    /\b(?:(?:who|what)\s+(?:are|r)\s+(?:you|u)|who\s+(?:made|built|created|trained|owns|developed|designed)\s+(?:you|this)|(?:which|what)\s+(?:model|llm|ai|version)|your\s+name|are\s+you\s+(?:an?\s+)?(?:ai|human|bot|robot|person|real)|introduce\s+yourself)\b/iu,
  capabilities:
    /\b(?:what\s+(?:else\s+)?(?:can|could|do)\s+you|what\s+are\s+you\s+(?:able|good)|how\s+can\s+you\s+help|your\s+(?:features|capabilities|abilities|limits)|what\s+(?:features|tools|cards)|what(?:'?s|\s+is)\s+(?:available|included|possible)|can\s+you\s+(?:render|show|access|see|use))\b/iu,
  personal:
    /\b(?:do\s+i\s+have|did\s+(?:anyone|anybody|someone)|have\s+i\s+got|e-?mail(?:ed)?\s+me|my\s+(?:\w+\s+){0,2}(?:e-?mails?|inbox|mail|calendar|schedule|meetings?|interviews?|appointments?|files?|folders?|drive|documents?|docs|contacts?|tasks?|to-?dos?|notes|accounts?|devices?|spreadsheets?|budget))\b/iu,
  setup:
    /\b(?:remember|forget|memor(?:y|ies)|past\s+chats?|previous\s+(?:chats?|conversations?)|chat\s+history|settings?|turn\s+(?:on|off)|enable|disable|personali[sz]\w*|custom\s+instructions|projects?|connect(?:ed|or|ors)?|integrations?|plans?|billing|usage|subscri\w*|upgrade|pricing|prices?|account|privacy|training|temporary\s+chat|incognito)\b/iu,
  documents:
    /(?:<document\b|\b(?:resume|résumé|cv|curriculum|cover\s+letter|attach(?:ed|ment|ments)?|upload(?:ed)?|this\s+(?:file|document|pdf|doc))\b)/iu,
  writing:
    /\b(?:e-?mails?|draft|write|rewrite|reword|rephrase|respond\s+to|messages?|posts?|bio|letter|announcement|caption|tweet|newsletter|memo|proposal|report|invitation|invite|slogan|tagline|prompt|snippet|script|speech|poem|story|essay|blurb)\b/iu,
  artifacts:
    /\b(?:apps?|application|game|calculator|tracker|planner|converter|timer|tool|page|website|landing|dashboard|widget|component|html|css|react|jsx|svg|artifacts?|mock-?up|prototype|interactive|simulator|visuali[sz]ation|ui|interface|build\s+(?:me\s+)?an?)\b/iu,
  visual:
    /\b(?:show|draw|sketch|diagrams?|flow\s*-?charts?|charts?|graphs?|plot|visuali[sz]e|timeline|mind\s*-?maps?|tables?|maps?|cards?|forms?|quiz|flashcards?|checklist|carousel|gallery|render\w*|ui|layout|sequence|stats|statistics|compare|comparison|versus|steps|process|workflow|pipeline|architecture|hierarchy|equation|formula)\b/iu,
};

/**
 * A message about this product itself: its apps, Settings, connecting apps,
 * plans, usage or billing. The product facts ride only on these turns (and on
 * questions about the user's own data, which may need an app connected), so an
 * ordinary turn pays nothing for them. Words that also describe other software
 * count only with a cue that they mean ours: "settings" right after "my",
 * "the", "in" or a verb, so "Windows settings" or "my iPhone settings" do not
 * count, and "this app" or "your app", never "the app" of the user's own code.
 * A request is one user turn, so "the end of a request" below is the end of
 * the text or of a line (turns are joined with newlines).
 */
const PRODUCT_QUESTION_PATTERNS: readonly RegExp[] = [
  /\b(?:(?:this|your)\s+(?:app|apps|site|website|product|platform|service)|the\s+(?:product|platform)|agi\b|(?<=(?:^|\b(?:the|your|my|our|app|account|chat|in|open|change|find|check|under|to)\s+))settings?|connectors?|connected\s+apps?|connect(?:ing)?\s+(?:an?\s+|my\s+|your\s+|other\s+|more\s+)?apps?|apps?\s+(?:are\s+|can\s+(?:i|you|be)\s+)?connect(?:ed)?|integrations?|plugins?|(?:my|your|which|what|free|paid|current)\s+plans?|plans?\s+(?:include|includes|cover|covers|limits?)|usage|billing|subscri\w*|upgrade|pricing|prices?)\b/iu,
  // "Where is Settings?", "What settings do you have?", "Which settings can I change?"
  /\bwhere\s+(?:is|are|do\s+i\s+find|can\s+i\s+find)\s+(?:the\s+)?settings?\b|\b(?:what|which)\s+settings?\s+(?:do|does|can|could|are|is)\s+(?:you|i|we|there|this)\b/iu,
  // "What can you connect to?", "Can I connect other tools?": connecting asked of
  // the assistant, ending there or naming other apps or services, never "connect
  // to a database".
  /\b(?:can|could|do|does|will|may)\s+(?:i|you|we|it)\s+connect(?:\s+(?:to|with))?(?:(?:\s+(?:other|more|any|some|new|my|our|external|third[-\s]party))?\s+(?:apps?|services?|tools?|accounts?|sources?|things)\b|\s*[?.!]*\s*(?:$|\n))/iu,
  // "Does the app work offline?": "the app" as the subject of a question, not
  // "when the app starts" in a report about the user's own code.
  /(?:^|[.?!\n])\s*(?:does|do|can|is|will|why\s+(?:does|is|won't|can't|doesn't))\s+the\s+(?:app|site|website)\b/iu,
  // "How do I change my password?": a how-to about an account or app setting
  // that ends the request, so "...in Windows settings?" or "...on my iPhone?"
  // stays with that product.
  /\bhow\s+(?:do|can|should)\s+(?:i|we)\s+(?:turn\s+(?:on|off)|enable|disable|change|reset|set\s*up|find|switch(?:\s+(?:on|off|to))?|update|delete|clear|export)\s+(?:my\s+|the\s+|a\s+)?(?:password|e-?mail(?:\s+address)?|(?:display\s+)?name|profile(?:\s+(?:picture|photo))?|language|theme|dark\s+mode|light\s+mode|appearance|(?:font|text)\s+size|notifications?|memory|memories|(?:default\s+)?model|voice|personali[sz]ation|custom\s+instructions|data\s+controls|(?:chat\s+)?history|chats|conversations|account|two[-\s]factor(?:\s+authentication)?|2fa|passkeys?|(?:keyboard\s+)?shortcuts)\s*[?.!]*\s*(?:$|\n)/iu,
];

function escapeForPattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * What may follow a named app: the end of the sentence, a joining word, or a
 * noun about the app ("my Gmail inbox"). Several names are ordinary words
 * (Box, Square, Linear), so a name followed by any other word, as in "my linear
 * algebra homework", is a sentence about something else.
 */
const NAMED_APP_FOLLOW = String.raw`(?=\s*(?:$|[?.!,;:)\n]|(?:for|to|and|or|with|from|in|on|at|about|so|into|account|accounts|inbox|mail|emails?|messages?|workspace|boards?|files?|docs?|calendar|events?|data|app|integration|connector|connected|here|now|please|too|yet|today|this|that)\b))`;

/**
 * What may follow a name after "add" or "use": only the end of the request or
 * a word about this assistant, so "Can you add Gmail?" and "add Google Drive
 * so you can..." count, and "add Stripe to my React app" or "use Notion for
 * project management", a question about the user's own work, does not.
 */
const NAMED_APP_ADD_FOLLOW = String.raw`(?=\s*(?:$|[?.!,;:)\n]|(?:so|as\s+an?\s+(?:app|connector|integration)|here|now|please|too|for\s+me|to\s+(?:you|this\s+chat|my\s+(?:account|connectors|apps))|account|connector|integration)\b))`;

/**
 * Cues that put a named app in the user's hands, each with what may follow it.
 * Only "connect", "link", "sync", "integrate", "enable", "install", "set up"
 * and reading verbs act on a name in any context. Place words ("in Gmail")
 * count only after a reading verb, and the name must then be written as the
 * product writes it, since "in neon", "to linear" or "from box" are words.
 */
function namedAppPatterns(name: string): RegExp[] {
  return [
    // "connect Gmail", "integrate with Notion", "set up the Slack app"
    new RegExp(
      String.raw`\b(?:connect|link|sync|integrate|enable|install|set\s*up|configure)\s+(?:(?:to|with|my|our|in|into|the)\s+)?${name}${NAMED_APP_FOLLOW}`,
      'iu',
    ),
    // "Search Gmail for the invoice", "Can you read my Gmail?", "access to Gmail"
    new RegExp(
      String.raw`\b(?:read|check|access|open|search|summari[sz]e|scan|supports?)\s+(?:(?:to|my|our|in|into|from)\s+)?${name}${NAMED_APP_FOLLOW}`,
      'iu',
    ),
    // "Summarize my latest Gmail messages"
    new RegExp(
      String.raw`\b(?:my|our)\s+(?:[\p{L}\p{N}]+\s+){0,2}?${name}${NAMED_APP_FOLLOW}`,
      'iu',
    ),
    // "Can you add Gmail?", "Can you use Gmail?"
    new RegExp(String.raw`\b(?:add|use)\s+${name}${NAMED_APP_ADD_FOLLOW}`, 'iu'),
    // "How do I add you to Slack?"
    new RegExp(
      String.raw`\b(?:add|install|invite|bring|put)\s+(?:you|this\s+(?:assistant|bot|app))\s+(?:to|in|into|on)\s+(?:my\s+|our\s+|the\s+)?${name}`,
      'iu',
    ),
    // "Is Gmail supported?", "When will Gmail be available?", "Does Gmail work here?"
    new RegExp(
      String.raw`${name}\s+(?:supported|available|integration|connector)\b|\b(?:will|is|are|does|do|can)\s+${name}\s+(?:be\s+)?(?:available|supported|coming|connect(?:ed|able)?\b|work(?:s|ing)?\s+(?:here|now|yet|with\s+(?:you|this)))`,
      'iu',
    ),
  ];
}

/** "Find the invoice in Gmail": a place word after a reading verb, in the same sentence. */
function namedAppPlacePattern(name: string): RegExp {
  return new RegExp(
    String.raw`\b(?:find|search|look|get|pull|fetch|read|check|summari[sz]e|scan|list|show)\b[^.?!\n]{0,60}?\b(?:in|from|on|inside)\s+(?:my\s+|our\s+)?(?<name>${name})${NAMED_APP_FOLLOW}`,
    'giu',
  );
}

/**
 * A message about this product, or one asking to use an app or connector the
 * facts list ("can you read my Gmail?", "add Gmail"), which the wording
 * patterns alone miss. A bare name is not enough: the name has to follow a cue
 * and be followed by the end of the request, a joining word or a noun about
 * the app, or be asked about as available.
 */
export function asksAboutProduct(
  conversation: ChatTurnConversation,
  facts?: Pick<ProductFactValues, 'connectorNames' | 'productNames' | 'productsComingSoon'>,
): boolean {
  const text = conversation.userTexts.join('\n');
  if (PRODUCT_QUESTION_PATTERNS.some((pattern) => pattern.test(text))) return true;
  const names = [
    ...(facts?.connectorNames ?? []),
    ...(facts?.productNames?.split(', ') ?? []),
    ...(facts?.productsComingSoon?.split(', ') ?? []),
  ].filter((name) => name.trim().length > 0);
  if (names.length === 0) return false;
  const name = String.raw`(?<![\p{L}\p{N}])(?:${names.map(escapeForPattern).join('|')})(?![\p{L}\p{N}])`;
  if (namedAppPatterns(name).some((pattern) => pattern.test(text))) return true;
  for (const match of text.matchAll(namedAppPlacePattern(name))) {
    if (match.groups?.['name'] !== undefined && names.includes(match.groups['name'])) return true;
  }
  return false;
}

function connectLineFor(
  section: SectionReader,
  facts: ProductFactValues,
  guidance: SettingsGuidance | undefined,
): string {
  // `connectorsAvailable` is the placeholder chat.system@32 names; later
  // versions say `connectorsConnectable`. Both carry the same list.
  const values = {
    connectorsPane: facts.connectorsPane,
    connectorsAvailable: facts.connectorsConnectable ?? '',
    connectorsConnectable: facts.connectorsConnectable ?? '',
  };
  switch (facts.connectorAccess) {
    case 'granted':
      return facts.connectorsConnectable
        ? section('product_facts_connect_now', values)
        : section('product_facts_connect_none');
    case 'paid_plan':
      if (!facts.connectorsConnectable) return section('product_facts_connect_none');
      // The phone names no plan: a version with a phone line lists the apps
      // without one, and an earlier version says nothing there.
      if (guidance === 'mobile') return section('product_facts_connect_paid_mobile', values);
      return section('product_facts_connect_paid', values) || section('product_facts_connect_none');
    case 'unknown':
      return '';
    case 'unavailable':
      return section('product_facts_connect_none');
  }
}

function productFactsBlock(
  section: SectionReader,
  facts: ProductFactValues,
  guidance: SettingsGuidance | undefined,
): string {
  const heading = section('product_facts_heading');
  if (heading.length === 0) return '';
  const lines = [
    heading,
    section('product_facts_apps', { productNames: facts.productNames }),
    facts.productsComingSoon
      ? section('product_facts_apps_coming_soon', {
          productsComingSoon: facts.productsComingSoon,
        })
      : '',
    facts.settingsSections
      ? section('product_facts_settings', { settingsSections: facts.settingsSections })
      : '',
    connectLineFor(section, facts, guidance),
    facts.connectorsComingSoon
      ? section('product_facts_coming_soon', { connectorsComingSoon: facts.connectorsComingSoon })
      : '',
    facts.productAddOns
      ? section('product_facts_add_ons', { productAddOns: facts.productAddOns })
      : '',
    facts.plans ? section('product_facts_plans', { plans: facts.plans }) : '',
  ].filter((line) => line.length > 0);
  return `${lines.join('\n')}\n${section('product_facts_rule')}`;
}

const UNASKED_VISUAL_PATTERN =
  /\b(?:invest\w*|compound\w*|interest|grow(?:s|th|ing)?|savings?|loans?|mortgages?|returns?|over\s+(?:\d+|the\s+next)\s+(?:years?|months?)|per\s+(?:year|month)|trends?|how\s+(?:does|do|did|is|are)|step[\s-]*by[\s-]*step|explain\w*|protocols?|handshake|vs\.?|versus|differences?|pros\s+and\s+cons|plan(?:s|ning|ned)?|itinerar(?:y|ies)|trips?|budgets?|(?:should\s+i|which\s+(?:is|one|should))\b[^?\n]{0,80}\bor)\b/iu;

const ENGLISH_FUNCTION_WORDS =
  /\b(?:the|a|an|is|are|was|be|you|your|i|my|me|we|what|how|why|can|could|please|to|of|and|for|in|on|it|this|that|with)\b/iu;

/**
 * The sections a version that attaches by need sends on this turn, read from
 * the whole conversation so a section stays once a request called for it. A
 * message the patterns cannot read, such as one with no English words, gets
 * every section. A version that draws visuals unasked also sends the visual
 * sections for a calculation, process, comparison or plan the user did not ask
 * to see drawn.
 */
export function turnNeeds(
  conversation: ChatTurnConversation,
  options: { readonly unaskedVisuals?: boolean } = {},
): ReadonlySet<TurnNeed> {
  const latest = conversation.userTexts[conversation.userTexts.length - 1] ?? '';
  if (!ENGLISH_FUNCTION_WORDS.test(latest)) return new Set(TURN_NEEDS);
  const text = conversation.userTexts.join('\n');
  const needs = new Set<TurnNeed>(TURN_NEEDS.filter((need) => TURN_NEED_PATTERNS[need].test(text)));
  if (options.unaskedVisuals === true && UNASKED_VISUAL_PATTERN.test(text)) needs.add('visual');
  if (conversation.attachments) needs.add('documents');
  if (needs.has('personal')) needs.add('setup');
  if (conversation.assistantTexts.some((reply) => reply.includes('```'))) {
    needs.add('artifacts');
    needs.add('visual');
    needs.add('writing');
  }
  if (needs.has('artifacts')) needs.add('visual');
  return needs;
}

export interface ChatCapabilityPreferences {
  readonly artifacts: boolean;
  readonly inlineVisualizations: boolean;
  readonly cloudCodeExecution: boolean;
}

/** Code execution produces artifacts of its own, so it keeps artifacts on while it is on. */
export function artifactsSwitchedOff(preferences: ChatCapabilityPreferences | undefined): boolean {
  return preferences !== undefined && !preferences.artifacts && !preferences.cloudCodeExecution;
}

export function inlineVisualizationsSwitchedOff(
  preferences: ChatCapabilityPreferences | undefined,
): boolean {
  return preferences !== undefined && !preferences.inlineVisualizations;
}

function inlineBlocksSectionKey(
  sections: ChatSystemPromptSections,
  richInlineBlocks: boolean | undefined,
  artifactsOff: boolean,
  visualizationsOff: boolean,
): string {
  const variant = (key: string): string | null => (sections[key] !== undefined ? key : null);
  if (richInlineBlocks === false && sections['inline_blocks_unavailable'] !== undefined) {
    return (
      (artifactsOff ? variant('inline_blocks_unavailable_without_artifacts') : null) ??
      'inline_blocks_unavailable'
    );
  }
  if (artifactsOff && visualizationsOff) {
    return variant('inline_blocks_without_artifacts_or_visualizations') ?? 'inline_blocks';
  }
  if (artifactsOff) return variant('inline_blocks_without_artifacts') ?? 'inline_blocks';
  if (visualizationsOff) return variant('inline_blocks_without_visualizations') ?? 'inline_blocks';
  return 'inline_blocks';
}

export interface ChatTurnClock {
  readonly utc: string;
  readonly timeZone?: string;
  readonly localInstant?: string | null;
}

export type ModelChoice =
  | { readonly kind: 'selected' }
  | { readonly kind: 'auto'; readonly label: string }
  | { readonly kind: 'workspace_default'; readonly label: string }
  | { readonly kind: 'substituted' }
  | { readonly kind: 'assigned' };

export type ServingModel =
  | {
      readonly kind: 'model';
      readonly name: string;
      readonly developer: string;
      readonly knowledgeCutoff: string | null;
      readonly choice: ModelChoice;
    }
  | { readonly kind: 'router'; readonly name: string; readonly developer: string }
  | { readonly kind: 'unattributed'; readonly name: string };

export interface ChatSetup {
  readonly savedChat: boolean;
  readonly temporaryChat: boolean;
  readonly memory: 'on' | 'off' | 'off_for_chat' | 'off_by_workspace' | 'unavailable';
  readonly pastChats: boolean;
  readonly project: 'none' | 'with_files' | 'without_files';
  readonly projectChats: boolean;
  readonly personalization: 'applied' | 'none' | 'off' | 'unavailable';
  readonly toolsSupported: boolean;
  readonly connectors: 'on' | 'off' | 'unavailable' | 'locked_down';
  readonly skills: 'on' | 'off' | 'none';
}

export type TextOnlyChatSetup = (
  | { readonly temporaryChat: boolean; readonly personalContext: 'not_used' }
  | {
      readonly temporaryChat: boolean;
      readonly personalContext: 'read_only' | 'memory_off_for_chat' | 'off_for_chat';
      readonly inProject: boolean;
    }
) & { readonly projectContext?: 'with_files' | 'without_files' };

export type SettingsGuidance = 'web' | 'mobile' | 'account';

/** Which tools the chat setup lines may point the model to. */
export interface ChatSetupTools {
  readonly memoryTools: boolean;
  readonly fileSearchTools: boolean;
}

export type ChatTurnSetup =
  | {
      readonly chat: ChatSetup;
      readonly tools: ChatSetupTools;
      readonly temporaryChatRetentionDays: number;
    }
  | { readonly textOnly: TextOnlyChatSetup; readonly temporaryChatRetentionDays: number };

export type SectionReader = (key: string, values?: Readonly<Record<string, string>>) => string;

const KNOWLEDGE_CUTOFF = /^(\d{4})-(\d{2})(?:-\d{2})?$/u;

export function formatKnowledgeCutoff(value: string | undefined): string | null {
  const match = value ? KNOWLEDGE_CUTOFF.exec(value) : null;
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(Number(match[1]), month - 1, 1)));
}

export function servingModelBlocks(section: SectionReader, model: ServingModel | null): string[] {
  if (!model) return [section('model_unknown')];
  if (model.kind === 'unattributed') {
    const values = { modelName: model.name };
    return [section('model_unattributed', values), section('model_rules_unattributed', values)];
  }
  if (model.kind === 'router') {
    const values = { modelName: model.name, modelDeveloper: model.developer };
    return [section('model_router', values), section('model_rules_router', values)];
  }
  const values = {
    modelName: model.name,
    modelDeveloper: model.developer,
    knowledgeCutoff: model.knowledgeCutoff ?? '',
    ...('label' in model.choice ? { autoLabel: model.choice.label } : {}),
  };
  const serving = [
    section(`model_${model.choice.kind}`, values),
    model.knowledgeCutoff ? section('model_knowledge_cutoff', values) : '',
  ]
    .filter((text) => text.length > 0)
    .join(' ');
  return [serving, section('model_rules', values)];
}

function chatSetupLines(
  section: SectionReader,
  setup: ChatSetup,
  tools: ChatSetupTools,
  temporaryChatRetentionDays: number,
  connectorsNotOnPlan = false,
): string[] {
  const lines: string[] = [];
  const outsideProject = (key: string): string =>
    (setup.projectChats ? section(`${key}_in_project`) : '') || section(key);
  if (setup.temporaryChat) {
    lines.push(
      section('chat_temporary', {
        temporaryChatRetentionDays: String(temporaryChatRetentionDays),
      }),
    );
  } else {
    if (setup.savedChat) lines.push(section('chat_saved'));
    if (setup.memory !== 'on' && setup.memory !== 'off') {
      lines.push(outsideProject(`memory_${setup.memory}`));
    } else {
      lines.push(section(setup.memory === 'on' ? 'memory_on' : 'memory_off'));
      if (setup.memory === 'on' && tools.memoryTools) {
        lines.push(section('memory_tools'));
      }
      lines.push(setup.pastChats ? section('past_chats_on') : outsideProject('past_chats_off'));
    }
  }

  if (setup.project === 'with_files') {
    lines.push(section('project_with_files'));
    if (tools.fileSearchTools) lines.push(section('project_file_tools'));
  } else {
    lines.push(section(setup.project === 'none' ? 'no_project' : 'project_without_files'));
  }
  if (setup.projectChats) lines.push(section('project_chats'));

  lines.push(section(`personalization_${setup.personalization}`));

  if (!setup.toolsSupported) {
    lines.push(section('tools_unsupported'));
  } else {
    const notOnPlan =
      connectorsNotOnPlan && setup.connectors === 'unavailable'
        ? section('connectors_not_on_plan')
        : '';
    lines.push(notOnPlan || section(`connectors_${setup.connectors}`) || section('connectors_off'));
    if (setup.connectors === 'on' && setup.temporaryChat) {
      lines.push(section('connectors_temporary'));
    }
    if (setup.skills !== 'none') {
      lines.push(section(setup.skills === 'on' ? 'skills_on' : 'skills_off'));
    }
  }
  return lines;
}

export function chatSetupBlock(
  section: SectionReader,
  setup: ChatSetup | undefined,
  tools: ChatSetupTools,
  temporaryChatRetentionDays: number,
  connectorsNotOnPlan = false,
): string {
  const heading = section('setup_heading');
  if (!setup || heading.length === 0) return '';
  const lines = chatSetupLines(
    section,
    setup,
    tools,
    temporaryChatRetentionDays,
    connectorsNotOnPlan,
  ).filter((line) => line.length > 0);
  return lines.length > 0 ? [heading, ...lines].join('\n') : '';
}

function textOnlySetupLines(
  section: SectionReader,
  setup: TextOnlyChatSetup,
  temporaryChatRetentionDays: number,
): string[] {
  const lines: string[] = [];
  if (setup.temporaryChat) {
    lines.push(
      section('chat_temporary', {
        temporaryChatRetentionDays: String(temporaryChatRetentionDays),
      }),
    );
  }
  if (setup.personalContext === 'not_used') {
    if (setup.projectContext) {
      lines.push(section('memory_off'), section('past_chats_off'), section('personalization_off'));
    } else {
      lines.push(section('personal_context_not_used'));
    }
  } else {
    if (setup.personalContext === 'off_for_chat') lines.push(section('personalization_off'));
    if (!setup.temporaryChat) {
      lines.push(
        section(setup.personalContext === 'read_only' ? 'memory_read_only' : 'memory_off_for_chat'),
      );
    }
    if (setup.inProject && !setup.projectContext) lines.push(section('project_not_used'));
  }
  if (setup.projectContext) lines.push(section(`project_${setup.projectContext}`));
  lines.push(section('apps_not_used'));
  return lines;
}

export function textOnlySetupBlock(
  section: SectionReader,
  setup: TextOnlyChatSetup | undefined,
  temporaryChatRetentionDays: number,
): string {
  const heading = section('setup_heading');
  if (!setup || heading.length === 0) return '';
  const lines = textOnlySetupLines(section, setup, temporaryChatRetentionDays).filter(
    (line) => line.length > 0,
  );
  return lines.length > 0 ? [heading, ...lines].join('\n') : '';
}

function sourceLinksBlock(
  section: SectionReader,
  setup: ChatTurnSetup | undefined,
  sourceLinks: boolean | undefined,
): string {
  if (!sourceLinks || !setup || !('chat' in setup)) return '';
  const { chat } = setup;
  const personal = !chat.temporaryChat && (chat.memory === 'on' || chat.memory === 'off');
  const linked = [
    personal && chat.memory === 'on' ? 'memory' : '',
    personal && chat.pastChats ? 'past_chats' : '',
    chat.project === 'with_files' ? 'project_files' : '',
  ];
  const lines = linked
    .filter((id) => id.length > 0)
    .map((id) => section(`${SOURCE_LINK_SECTION_PREFIX}${id}`))
    .filter((line) => line.length > 0);
  const heading = section('source_links_heading');
  if (lines.length === 0 || heading.length === 0) return '';
  return [[heading, ...lines].join('\n'), section('source_links_rules')]
    .filter((block) => block.length > 0)
    .join('\n\n');
}

/**
 * The phone points to no plan, upgrade or purchase, so a version with a phone
 * form of the not-on-plan setup line sends that form there.
 */
function phoneSetupSection(
  section: SectionReader,
  guidance: SettingsGuidance | undefined,
): SectionReader {
  if (guidance !== 'mobile') return section;
  return (key, values) =>
    (key === 'connectors_not_on_plan' ? section('connectors_not_on_plan_mobile', values) : '') ||
    section(key, values);
}

function turnSetupBlock(
  section: SectionReader,
  setup: ChatTurnSetup | undefined,
  connectorsNotOnPlan = false,
): string {
  if (!setup) return '';
  return 'chat' in setup
    ? chatSetupBlock(
        section,
        setup.chat,
        setup.tools,
        setup.temporaryChatRetentionDays,
        connectorsNotOnPlan,
      )
    : textOnlySetupBlock(section, setup.textOnly, setup.temporaryChatRetentionDays);
}

export interface AssembledChatSystemPrompt {
  /** Identical on every turn with the same state, so it can sit in the cached prefix. */
  readonly body: string;
  /**
   * The sections this turn's conversation calls for. They follow the user's
   * wording, so they travel after the cache boundary: kept in the body, a
   * turn that first asks for a draft or an app would rewrite the cached
   * system text and every message after it.
   */
  readonly guidance: string;
  /** Changes with the clock, so it belongs after the cache boundary. */
  readonly time: string;
}

export type ToolPlaceholderValues = Readonly<Record<string, Readonly<Record<string, string>>>>;

const UNFILLED_PLACEHOLDER = /\{[a-z][a-zA-Z0-9_]*\}/u;

export function fileFormatList(formats: readonly string[]): string {
  const named = formats.map((format) => `.${format}`);
  if (named.length <= 1) return named.join('');
  return `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}`;
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

/**
 * What an offered tool's own definition says about itself, for the line that
 * describes it: today the file formats a file tool's schema accepts, so a turn
 * is told only the formats it can make.
 */
export function toolPlaceholderValues(
  tools: readonly unknown[] | undefined,
): ToolPlaceholderValues {
  const values: Record<string, Record<string, string>> = {};
  for (const tool of tools ?? []) {
    const record = recordOf(tool);
    const fn = recordOf(record?.['function']);
    const name = fn?.['name'] ?? record?.['name'];
    const schema = recordOf(
      fn?.['parameters'] ?? record?.['parameters'] ?? record?.['inputSchema'],
    );
    const format = recordOf(recordOf(schema?.['properties'])?.['format']);
    const formats = format?.['enum'];
    if (typeof name !== 'string' || !Array.isArray(formats)) continue;
    if (!formats.every((entry): entry is string => typeof entry === 'string')) continue;
    values[name] = { fileFormats: fileFormatList(formats) };
  }
  return values;
}

function filled(
  sections: ChatSystemPromptSections,
  key: string,
  values: Readonly<Record<string, string>> = {},
): string {
  const text = chatSystemPromptSection(sections, key, values);
  return UNFILLED_PLACEHOLDER.test(text) ? '' : text;
}

function productCapabilityBlock(
  sections: ChatSystemPromptSections,
  capabilities: readonly string[] | undefined,
  fileFormats?: string,
): string {
  const values: Readonly<Record<string, string>> = fileFormats === undefined ? {} : { fileFormats };
  const lines = (capabilities ?? [])
    .map((id) => filled(sections, `${CAPABILITY_SECTION_PREFIX}${id}`, values))
    .filter((line) => line.length > 0)
    .map((line) => `- ${line}`);
  const heading = chatSystemPromptSection(sections, 'product_capabilities_heading');
  if (lines.length === 0 || heading.length === 0) return '';
  return [
    [heading, ...lines].join('\n'),
    chatSystemPromptSection(sections, 'product_capabilities_rules'),
  ].join('\n\n');
}

function liveCardBlock(
  sections: ChatSystemPromptSections,
  cards: readonly string[] | undefined,
): string {
  const lines = (cards ?? [])
    .map((id) => chatSystemPromptSection(sections, `${LIVE_CARD_SECTION_PREFIX}${id}`))
    .filter((line) => line.length > 0)
    .map((line) => `- ${line}`);
  const heading = chatSystemPromptSection(sections, 'live_cards_heading');
  if (lines.length === 0 || heading.length === 0) return '';
  return [
    [heading, ...lines].join('\n'),
    chatSystemPromptSection(sections, 'live_cards_rules'),
  ].join('\n\n');
}

function planLockedBlock(
  sections: ChatSystemPromptSections,
  features: readonly string[] | undefined,
  guidance: SettingsGuidance | undefined,
): string {
  const lines = (features ?? [])
    .map((id) => chatSystemPromptSection(sections, `${PLAN_LOCKED_SECTION_PREFIX}${id}`))
    .filter((line) => line.length > 0)
    .map((line) => `- ${line}`);
  const heading = chatSystemPromptSection(sections, 'plan_locked_heading');
  if (lines.length === 0 || heading.length === 0) return '';
  const rules =
    chatSystemPromptSection(sections, `plan_locked_rules_${guidance ?? 'account'}`) ||
    chatSystemPromptSection(sections, 'plan_locked_rules_account');
  return [[heading, ...lines].join('\n'), rules].filter((block) => block.length > 0).join('\n\n');
}

function describeTool(
  sections: ChatSystemPromptSections,
  name: string,
  values?: Readonly<Record<string, string>>,
): string {
  const description = filled(sections, `${TOOL_SECTION_PREFIX}${name}`, values);
  return description ? `- ${name}, ${description}` : `- ${name}`;
}

export function renderChatToolInventory(
  sections: ChatSystemPromptSections,
  toolNames: readonly string[],
  bareToolNames?: ReadonlySet<string>,
  toolValues?: ToolPlaceholderValues,
): string {
  if (toolNames.length === 0) return chatSystemPromptSection(sections, 'no_tools');
  return [
    [
      chatSystemPromptSection(sections, 'tools_heading'),
      ...toolNames.map((name) =>
        bareToolNames?.has(name) ? `- ${name}` : describeTool(sections, name, toolValues?.[name]),
      ),
    ].join('\n'),
    chatSystemPromptSection(sections, 'tools_reality'),
  ]
    .filter((block) => block.length > 0)
    .join('\n\n');
}

/**
 * The chat setup goes with every turn that can act on it: one offered the
 * memory or project file tools, or one whose memory, past chats or project
 * feed it context, whatever the message says.
 */
function withStateNeeds(
  needs: ReadonlySet<TurnNeed>,
  setup: ChatTurnSetup | undefined,
): ReadonlySet<TurnNeed> {
  if (!setup || !('chat' in setup)) return needs;
  const { chat, tools } = setup;
  const acts =
    tools.memoryTools ||
    tools.fileSearchTools ||
    chat.memory === 'on' ||
    chat.pastChats ||
    chat.project !== 'none' ||
    chat.projectChats;
  return acts ? new Set<TurnNeed>([...needs, 'setup']) : needs;
}

function referencesReachTurn(state: ChatTurnState): boolean {
  if (state.conversation?.attachments) return true;
  const setup = state.setup;
  if (!setup) return true;
  if (!('chat' in setup)) return true;
  const { chat } = setup;
  return (
    chat.memory === 'on' ||
    chat.pastChats ||
    chat.project !== 'none' ||
    chat.projectChats ||
    chat.connectors === 'on'
  );
}

function connectorsOn(setup: ChatTurnSetup | undefined): boolean {
  return setup !== undefined && 'chat' in setup && setup.chat.connectors === 'on';
}

export function assembleChatSystemPrompt(
  sections: ChatSystemPromptSections,
  state: ChatTurnState,
  clock: ChatTurnClock,
): AssembledChatSystemPrompt {
  const section: SectionReader = (key, values) => chatSystemPromptSection(sections, key, values);
  const describesSetup = sections['setup_heading'] !== undefined;

  const { toolNames } = state;
  const hasSearch = toolNames.includes('web_search');
  const hasFetch = toolNames.includes('web_fetch') || toolNames.includes('url_fetch');
  const hasFileCreation = toolNames.some((name) => FILE_CREATION_TOOL_NAMES.includes(name));
  const hasCodeExecution =
    !state.codeExecutionUnavailable &&
    toolNames.some((name) => CODE_EXECUTION_TOOL_NAMES.includes(name));
  const stagedAttachmentPaths =
    !state.codeExecutionUnavailable && toolNames.includes('execute_code')
      ? (state.attachmentSandboxPaths ?? [])
      : [];
  const artifactsOff = artifactsSwitchedOff(state.capabilityPreferences);
  const visualizationsOff = inlineVisualizationsSwitchedOff(state.capabilityPreferences);
  const artifactMarkers = artifactsOff ? undefined : state.artifactMarkers;

  const time =
    section('time_utc', { utc: clock.utc }) +
    (clock.localInstant
      ? section('time_local', {
          timeZone: clock.timeZone ?? '',
          localInstant: clock.localInstant,
        })
      : '') +
    section('time_rules');

  const needs =
    sections['turn_guidance'] !== undefined && state.conversation
      ? withStateNeeds(
          turnNeeds(state.conversation, {
            unaskedVisuals: sections['visual_unasked'] !== undefined,
          }),
          state.setup,
        )
      : null;
  // A need the chat's own state raises holds on every turn of it, so its
  // sections stay in the body; only a need the wording raises rides as
  // guidance. A turn that needs every section, such as one in a language the
  // patterns cannot read, keeps them all in the body too: the set cannot grow,
  // so the body stays cached instead of every section being re-sent uncached.
  const stateNeeds = withStateNeeds(new Set<TurnNeed>(), state.setup);
  const allNeeded = needs !== null && TURN_NEEDS.every((need) => needs.has(need));
  const blocks: string[] = [];
  const attached: string[] = [];
  const attach = (need: TurnNeed, ...texts: string[]) => {
    if (needs === null || allNeeded || stateNeeds.has(need)) blocks.push(...texts);
    else if (needs.has(need)) attached.push(...texts);
  };

  blocks.push(section('identity'));
  attach('identity', section('identity_rules'));
  blocks.push(
    ...servingModelBlocks(section, state.servingModel ?? null),
    section('instruction_precedence'),
    section('untrusted_content'),
    section('capability_honesty'),
    section('plain_terms'),
  );
  attach(
    'capabilities',
    productCapabilityBlock(
      sections,
      state.productCapabilities && artifactMarkers
        ? [...state.productCapabilities, ARTIFACTS_CAPABILITY]
        : state.productCapabilities,
      state.fileFormats,
    ),
    state.productCapabilities ? liveCardBlock(sections, state.liveCards) : '',
  );
  blocks.push(
    state.productCapabilities
      ? planLockedBlock(sections, state.planLockedFeatures, state.settingsGuidance)
      : '',
  );

  if (toolNames.length > 0) {
    if (state.includeToolInventory !== false)
      blocks.push(renderChatToolInventory(sections, toolNames, undefined, state.toolValues));

    blocks.push(hasSearch ? section('search') : section('search_unavailable'));
    blocks.push(hasSearch || hasFetch ? section('citations') : section('citations_none'));
    if (hasCodeExecution) blocks.push(section('code_execution'));

    if (stagedAttachmentPaths.length > 0) {
      blocks.push(
        [
          section('staged_attachments_heading'),
          stagedAttachmentPaths.map((path) => `- ${path}`).join('\n'),
          section('staged_attachments_rules'),
        ].join('\n'),
      );
    }

    if (hasFileCreation) blocks.push(section('file_creation'));
  } else {
    if (state.includeToolInventory !== false)
      blocks.push(renderChatToolInventory(sections, toolNames, undefined, state.toolValues));
    blocks.push(section('citations_none'));
  }
  if (needs === null || referencesReachTurn(state)) blocks.push(section('reference_sources'));
  // Connector tools join the turn after this prompt is built, so the chat's
  // connectors switch is the signal; it holds for the whole chat, which keeps
  // the line in the cached body whatever the wording asks.
  if (connectorsOn(state.setup)) blocks.push(section('connector_reads'));
  attach('personal', section('personal_data'));

  attach(
    'setup',
    turnSetupBlock(
      phoneSetupSection(section, state.settingsGuidance),
      state.setup,
      state.planLockedFeatures?.includes('canUseConnectors') === true,
    ),
    sourceLinksBlock(section, state.setup, state.sourceLinks),
  );
  if (state.settingsGuidance) {
    attach(
      'setup',
      section(`settings_help_${state.settingsGuidance}`),
      section(`account_help_${state.settingsGuidance}`),
    );
  }
  if (state.productFacts) {
    const facts = productFactsBlock(section, state.productFacts, state.settingsGuidance);
    if (needs === null || allNeeded) blocks.push(facts);
    else if (
      needs.has('personal') ||
      (state.conversation !== undefined && asksAboutProduct(state.conversation, state.productFacts))
    ) {
      attached.push(facts);
    }
  }
  blocks.push(section('disclosure'), section('response_language'));

  attach('documents', section('user_documents'));
  blocks.push(
    section('people_and_privacy'),
    section('safety_limits'),
    section('refusal_style'),
    section('wellbeing'),
    section('professional_advice'),
    section('evenhandedness'),
    section('copyright'),
  );
  // In a version with a setup block, memory_on and memory_off are lines of that block.
  if (!describesSetup && state.memory === 'on') blocks.push(section('memory_on'));
  if (!describesSetup && state.memory === 'off') blocks.push(section('memory_off'));
  attach('setup', section('memory_outcomes'));
  blocks.push(section('action_receipts'));
  if (toolNames.length > 0) blocks.push(section('consequential_actions'), section('opening'));
  blocks.push(
    section('tone'),
    section('mistakes'),
    section('format_and_length'),
    section('sourcing'),
  );
  if (hasSearch || hasFetch) blocks.push(section('sourcing_lookups'));
  attach('writing', section('email_and_writing_blocks'));
  if (state.writingCards) attach('writing', section('email_and_writing_cards'));
  if (state.artifactMarkers) {
    if (artifactMarkers) {
      attach(
        'artifacts',
        section('artifacts', {
          htmlMarker: artifactMarkers.html,
          reactMarker: artifactMarkers.react,
          mermaidMarker: artifactMarkers.mermaid,
        }),
      );
    }
    attach(
      'visual',
      section(
        inlineBlocksSectionKey(sections, state.richInlineBlocks, artifactsOff, visualizationsOff),
      ),
    );
    if (state.richInlineBlocks !== false && !visualizationsOff) {
      attach('visual', section('visual_unasked'));
    }
  }
  if (state.artifactRuntime !== false && !artifactsOff) {
    attach('artifacts', section('artifact_runtime'));
    if (state.artifactConnectors) attach('artifacts', section('artifact_runtime_connectors'));
  }
  if (state.artifactApps && !artifactsOff) {
    attach('artifacts', section('artifact_apps'));
    if (state.artifactConnectors) attach('artifacts', section('artifact_apps_connectors'));
  }
  if (
    artifactsOff &&
    (state.artifactMarkers || state.artifactRuntime !== false || state.artifactApps)
  ) {
    blocks.push(section('artifacts_off'));
  }
  if (visualizationsOff) blocks.push(section('inline_visualizations_off'));

  if (state.codeExecutionUnavailable) blocks.push(section('code_execution_unavailable'));
  if (state.researchUnavailable) blocks.push(section('research_unavailable'));
  const attachedText = attached.filter((block) => block.length > 0);
  const guidance =
    attachedText.length > 0
      ? [section('turn_guidance'), ...attachedText].filter((block) => block.length > 0).join('\n\n')
      : '';

  return { body: blocks.filter((block) => block.length > 0).join('\n\n'), guidance, time };
}
