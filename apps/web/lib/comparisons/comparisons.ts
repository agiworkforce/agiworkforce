import {
  COMPANY_SITE_NAME,
  BILLING_PLAN_PRICING,
  MIN_PURCHASABLE_SEATS,
} from '@agiworkforce/types';

import { CLI_LOCAL_RUNTIMES, BYOK_SURFACES } from '@/lib/marketing-constants';
import { surfaceAvailabilitySummary } from '@/lib/surface-status';

import { reviewedYear } from './reviewed-label';

/**
 * Facts for the comparison pages. Our own column is computed from the code that
 * enforces it. Every other column was read on the product's own page on
 * `COMPARISONS_REVIEWED` and carries that page's address. A fact that could not
 * be read there says so; it is never filled in from a third party or from
 * memory, and never written as "No" when it is only unknown.
 *
 * Change a fact and its date together. No verdict here says one product is
 * better: nothing has measured that.
 */
export const COMPARISONS_REVIEWED = '2027-01-01';

/** The year a title names is the year its facts were read, so no title outlives its check. */
export const COMPARISONS_YEAR = reviewedYear(COMPARISONS_REVIEWED);

export const COMPARISON_CRITERIA = [
  { id: 'models', label: 'Whose models you can use' },
  { id: 'price', label: 'Price for one person' },
  { id: 'team', label: 'Price for a team' },
  { id: 'key', label: 'Your own provider API key' },
  { id: 'local', label: 'Models on your own computer' },
  { id: 'platforms', label: 'Where you can use it' },
] as const;

export type ComparisonCriterion = (typeof COMPARISON_CRITERIA)[number]['id'];

export interface ComparisonSource {
  readonly label: string;
  readonly href: string;
}

export interface ComparisonProduct {
  readonly name: string;
  readonly maker: string;
  readonly facts: Readonly<Record<ComparisonCriterion, string>>;
  readonly sources: readonly ComparisonSource[];
}

const NOT_CONFIRMED = 'Not confirmed on an official page';

const GEMINI_LIMITS =
  'The limit refreshes every 5 hours until a weekly limit is reached. AI Plus has twice the standard limit and AI Pro four times. Google gives no number of messages.';

const CODEX_ALLOWANCE =
  'OpenAI is moving Plus, Pro and Business to one allowance for ChatGPT and Codex, starting in December 2026. Text chats on Instant do not count toward it. Plus has a 5-hour and a weekly limit.';

/** How each maker limits its own plans, for pages that compare what a plan buys. */
export const OFFICIAL_PLAN_LIMITS: readonly {
  readonly product: string;
  readonly limits: string;
  readonly source: ComparisonSource;
}[] = [
  {
    product: 'ChatGPT',
    limits: CODEX_ALLOWANCE,
    source: {
      label: 'OpenAI on shared limits',
      href: 'https://help.openai.com/en/articles/20001625',
    },
  },
  {
    product: 'Claude',
    limits:
      'Pro and Max have a 5-hour and a weekly limit. Ultra has no 5-hour limit for verified accounts. On Pro, the Fable model is paid with usage credits.',
    source: { label: 'Claude pricing', href: 'https://claude.com/pricing' },
  },
  {
    product: 'Gemini',
    limits: GEMINI_LIMITS,
    source: {
      label: 'Google on Gemini limits',
      href: 'https://support.google.com/gemini/answer/16275805',
    },
  },
];

const { free, premium, max, ultra, team, team_premium: teamPremium } = BILLING_PLAN_PRICING;
const MONTHS_PER_YEAR = 12;
const perMonthPaidYearly = (plan: { readonly yearlyPriceUsd: number }) =>
  plan.yearlyPriceUsd / MONTHS_PER_YEAR;

export const OUR_PRODUCT: ComparisonProduct = {
  name: COMPANY_SITE_NAME,
  maker: 'AGI Automation LLC',
  facts: {
    models: 'OpenAI, Anthropic, Google, xAI and open-weight developers, chosen per chat',
    price: `${free.label} at $${free.monthlyPriceUsd}; ${premium.label} $${premium.monthlyPriceUsd}, ${max.label} $${max.monthlyPriceUsd} and ${ultra.label} $${ultra.monthlyPriceUsd} a month`,
    team: `Standard seat $${team.monthlyPriceUsd} and Premium seat $${teamPremium.monthlyPriceUsd} a month, or $${perMonthPaidYearly(team)} and $${perMonthPaidYearly(teamPremium)} when billed yearly, from ${MIN_PURCHASABLE_SEATS} seats`,
    key: `Yes, on ${BYOK_SURFACES.label}. ${BYOK_SURFACES.exclusion}`,
    local: `Yes, through ${CLI_LOCAL_RUNTIMES.label} in the CLI. The web app is cloud only`,
    platforms: surfaceAvailabilitySummary(),
  },
  sources: [
    { label: 'Pricing', href: '/pricing' },
    { label: 'AI models', href: '/ai-models' },
    { label: 'Download', href: '/download' },
  ],
};

const CHATGPT: ComparisonProduct = {
  name: 'ChatGPT',
  maker: 'OpenAI',
  facts: {
    models: "OpenAI's",
    price: 'Free at $0; Go $8, Plus $20 and Pro from $100 a month',
    team: 'Business for up to 200 seats, and Enterprise; the seat price was not on the page read',
    key: 'Plus does not include API use, which OpenAI bills separately. Codex accepts a key from another provider',
    local: 'In Codex, through Ollama or LM Studio. Not confirmed for chats in the app',
    platforms: 'Web, iOS and Android on every plan, plus a desktop app and a Chrome extension',
  },
  sources: [
    { label: 'ChatGPT pricing', href: 'https://chatgpt.com/pricing' },
    { label: 'ChatGPT downloads', href: 'https://chatgpt.com/download/' },
    {
      label: 'What is ChatGPT Plus',
      href: 'https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus',
    },
    {
      label: 'ChatGPT and Codex usage limits',
      href: 'https://help.openai.com/en/articles/20001625',
    },
    {
      label: 'Codex providers and local models',
      href: 'https://learn.chatgpt.com/docs/config-file/config-advanced',
    },
  ],
};

const CLAUDE: ComparisonProduct = {
  name: 'Claude',
  maker: 'Anthropic',
  facts: {
    models: "Anthropic's",
    price: 'Free at $0; Pro $20, Max $100 and Ultra $200 a month. Pro is $200 a year paid up front',
    team: 'Standard seat $25 and Premium seat $125 a month, or $20 and $100 when billed yearly, for 2 to 150 people',
    key: NOT_CONFIRMED,
    local: NOT_CONFIRMED,
    platforms:
      'Web, desktop and mobile on every plan; Claude Code, Chrome, Microsoft 365 and Google Workspace on paid plans',
  },
  sources: [{ label: 'Claude pricing', href: 'https://claude.com/pricing' }],
};

const GEMINI: ComparisonProduct = {
  name: 'Gemini',
  maker: 'Google',
  facts: {
    models:
      "Google's on personal plans. On its Team seats, Google says people can also choose Claude models",
    price:
      'Free at $0; AI Plus $4.99, AI Pro $19.99 and AI Ultra $99.99 or $199.99 a month. AI Pro is $199.99 a year',
    team: 'Team Standard seat $25 and Premium seat $125 a month, or $20 and $100 when billed yearly. Google Workspace plans with Gemini start at $7 a person a month',
    key: 'Gemini CLI accepts a Gemini API key. Not confirmed for the app',
    local: NOT_CONFIRMED,
    platforms: 'Web, Android, iPhone and iPad, and desktop apps for Mac and Windows',
  },
  sources: [
    { label: 'Gemini plans', href: 'https://gemini.google/subscriptions/' },
    { label: 'Google AI plans', href: 'https://one.google.com/about/google-ai-plans/' },
    { label: 'Google Workspace pricing', href: 'https://workspace.google.com/pricing' },
    {
      label: 'Google on Gemini limits',
      href: 'https://support.google.com/gemini/answer/16275805',
    },
    { label: 'Gemini for desktop', href: 'https://gemini.google/desktop/' },
    {
      label: 'Import chats into Gemini',
      href: 'https://support.google.com/gemini/answer/16868299',
    },
    { label: 'Gemini CLI', href: 'https://github.com/google-gemini/gemini-cli' },
  ],
};

const TYPINGMIND: ComparisonProduct = {
  name: 'TypingMind',
  maker: 'TypingMind',
  facts: {
    models:
      'More than 20 providers, through the keys you hold, including OpenAI, Anthropic and Google',
    price:
      'One payment of $39, $79 or $198 at list price, plus what each provider charges your key. The largest was on sale at $99 on the day we read it',
    team: 'From $99 a month for 5 seats, then $8 a seat, plus API use',
    key: 'Yes, for hosted models. A model on your own computer needs none',
    local: 'Yes, Ollama and LM Studio',
    platforms: 'A web app you can add to a computer or phone. Buyers can also host it themselves',
  },
  sources: [
    {
      label: 'TypingMind plans and pricing',
      href: 'https://docs.typingmind.com/quickstart/typingmind-license-plans',
    },
    {
      label: 'TypingMind for teams',
      href: 'https://www.typingmind.com/blog/ai-workspace-for-teams',
    },
    { label: 'TypingMind purchase page', href: 'https://www.typingmind.com/buy' },
    {
      label: 'TypingMind on local models',
      href: 'https://docs.typingmind.com/resources/open-webui-alternatives',
    },
  ],
};

const OPEN_WEBUI: ComparisonProduct = {
  name: 'Open WebUI',
  maker: 'Open WebUI',
  facts: {
    models: 'Whatever you connect: Ollama, OpenAI, Anthropic or a compatible server',
    price: 'Free to install; you pay for the machine it runs on and any API you connect',
    team: 'Enterprise plan by contact',
    key: 'Yes, you connect provider APIs yourself',
    local: 'Yes, through Ollama',
    platforms: 'A web app on a server you run, installed with pip or Docker, and a desktop app',
  },
  sources: [
    { label: 'Open WebUI', href: 'https://openwebui.com/' },
    { label: 'Open WebUI documentation', href: 'https://docs.openwebui.com/' },
    { label: 'Open WebUI license', href: 'https://docs.openwebui.com/license/' },
  ],
};

export interface ComparisonQuestion {
  readonly question: string;
  readonly answer: string;
}

export interface Comparison {
  readonly slug: string;
  readonly product: ComparisonProduct;
  readonly title: string;
  readonly heading: string;
  readonly description: string;
  readonly reviewed: string;
  /** The answer in two sentences, before anything else on the page. */
  readonly answer: string;
  readonly pickThem: readonly string[];
  readonly pickUs: readonly string[];
  readonly questions: readonly ComparisonQuestion[];
}

export const COMPARISONS: readonly Comparison[] = [
  {
    slug: 'chatgpt',
    product: CHATGPT,
    title: `${COMPANY_SITE_NAME} vs ChatGPT in ${COMPARISONS_YEAR}`,
    heading: `${COMPANY_SITE_NAME} and ChatGPT compared`,
    description: `ChatGPT runs OpenAI's models. ${COMPANY_SITE_NAME} runs models from several developers. Prices, platforms, API keys and local models, checked against official pages.`,
    reviewed: COMPARISONS_REVIEWED,
    answer: `ChatGPT is OpenAI's own app for OpenAI's models. ${COMPANY_SITE_NAME} is one workspace where each chat can use a model from OpenAI, Anthropic, Google or another developer, so the choice is mostly between depth with one maker and choice across several.`,
    pickThem: [
      "You only use OpenAI's models and want its newest features as they arrive.",
      'You need a phone or desktop app today. Ours are not released yet.',
      'Your chats, custom setups and habits already live there.',
    ],
    pickUs: [
      'You switch between models from different developers and want one history, one memory and one bill.',
      'You want to answer the same question with a second model without a second subscription.',
      'You want a chat and a coding agent that offer models from several developers under one account.',
    ],
    questions: [
      {
        question: `Does ${COMPANY_SITE_NAME} include a ChatGPT subscription?`,
        answer: `No. It gives you OpenAI's models through OpenAI's API, not a ChatGPT account. Features that belong to the ChatGPT app stay in the ChatGPT app.`,
      },
      {
        question: 'Do ChatGPT and Codex share one limit?',
        answer: CODEX_ALLOWANCE,
      },
      {
        question: 'Does ChatGPT Plus include an API key?',
        answer:
          'No. OpenAI says API use is separate and billed independently of Plus. If you want to use your own key in another app, you set up API billing with OpenAI first.',
      },
      {
        question: 'Can I bring my ChatGPT history?',
        answer:
          'You can export it from ChatGPT and keep it. Check the help center for what can be imported before you cancel anything.',
      },
    ],
  },
  {
    slug: 'claude',
    product: CLAUDE,
    title: `${COMPANY_SITE_NAME} vs Claude in ${COMPARISONS_YEAR}`,
    heading: `${COMPANY_SITE_NAME} and Claude compared`,
    description: `Claude runs Anthropic's models. ${COMPANY_SITE_NAME} runs models from several developers. Plans, seats, platforms and API keys, checked against official pages.`,
    reviewed: COMPARISONS_REVIEWED,
    answer: `Claude is Anthropic's own app for Anthropic's models, with Claude Code for developers. ${COMPANY_SITE_NAME} offers Anthropic's models next to models from OpenAI, Google and others, at the same prices for its main individual plans and Team seats. Claude Pro includes Opus; here Opus and the other flagship models start at ${max.label}, $${max.monthlyPriceUsd} a month.`,
    pickThem: [
      "You only use Anthropic's models and want its newest features as they arrive.",
      'You need desktop and mobile apps today. Ours are not released yet.',
      'Your team already works in Claude Code or the Microsoft 365 and Google Workspace add-ins.',
    ],
    pickUs: [
      'You want Claude models for some work and another model for the rest, in the same project.',
      'You want to run a coding agent on a local model or on an API key from any supported provider.',
      'You want one workspace policy that covers models from several developers.',
    ],
    questions: [
      {
        question: 'Are the plans the same price?',
        answer: `The monthly prices match at three levels: $${premium.monthlyPriceUsd}, $${max.monthlyPriceUsd} and $${ultra.monthlyPriceUsd}. Claude also sells Pro by the year at a discount. What each plan includes differs, so compare the limits, not only the price.`,
      },
      {
        question: 'Are the usage limits the same?',
        answer:
          'Both use a short window and a weekly window rather than a fixed number of messages. Claude Ultra has no short window for verified accounts. Neither publishes a message count, so test with your own work before you switch.',
      },
      {
        question: `Does ${COMPANY_SITE_NAME} include Claude Code?`,
        answer: `No. Claude Code is Anthropic's product. ${COMPANY_SITE_NAME} has its own coding agent for the terminal and VS Code, which can use Anthropic's models.`,
      },
    ],
  },
  {
    slug: 'gemini',
    product: GEMINI,
    title: `${COMPANY_SITE_NAME} vs Gemini in ${COMPARISONS_YEAR}`,
    heading: `${COMPANY_SITE_NAME} and Gemini compared`,
    description: `Gemini is Google's app for Google's models. ${COMPANY_SITE_NAME} puts Google's models beside OpenAI's and Anthropic's. Plans, seats, apps and keys, from official pages.`,
    reviewed: COMPARISONS_REVIEWED,
    answer: `Gemini is Google's own app, and its personal plans run Google's models. ${COMPANY_SITE_NAME} offers Google's models next to models from OpenAI, Anthropic and others, and you can change the model inside a chat.`,
    pickThem: [
      "You mostly use Google's models and work in Gmail, Docs and Meet all day.",
      'You need a phone or desktop app today. Ours are not released yet.',
      'You also want the storage and the other Google services that come with its plans.',
    ],
    pickUs: [
      'You want a Gemini model for one question and a GPT or Claude model for the next, in the same chat.',
      'You want a coding agent in the terminal or VS Code that takes a key from any supported provider.',
      'You want research, files and projects to stay in place when you move to another maker’s model.',
    ],
    questions: [
      {
        question: "Can Gemini use other companies' models?",
        answer:
          "Its personal plans run Google's models. Google's page for its Team seats says people there can choose Gemini and Claude models. We found no official page that names OpenAI's models.",
      },
      {
        question: 'How does Google limit Gemini?',
        answer: GEMINI_LIMITS,
      },
      {
        question: 'Can I take my chats from one app to the other?',
        answer:
          'Gemini can import an export file from ChatGPT or Claude on a personal account, outside the European Economic Area, Switzerland and the United Kingdom. We found no official page on exporting from Gemini. Our help center says what we can import.',
      },
    ],
  },
  {
    slug: 'typingmind',
    product: TYPINGMIND,
    title: `TypingMind alternative in ${COMPARISONS_YEAR}: plan or own keys`,
    heading: `${COMPANY_SITE_NAME} as a TypingMind alternative`,
    description: `TypingMind is a one-time license that runs on your API keys. ${COMPANY_SITE_NAME} is a hosted plan with models included, plus own keys in the CLI. Cost and limits compared.`,
    reviewed: COMPARISONS_REVIEWED,
    answer: `TypingMind sells the interface once and you pay every model provider yourself. ${COMPANY_SITE_NAME} includes the model use in a plan, with a free one to start on, and keeps own-key and local use for its command line and VS Code.`,
    pickThem: [
      'You want a chat interface in the browser that runs entirely on your own API keys. Our web app does not accept keys.',
      'You use AI lightly or unevenly, so paying per request costs less than a monthly plan.',
      'You want to host the interface yourself.',
    ],
    pickUs: [
      'You do not want to open an API account, add a card and set spending limits with each provider.',
      'You want one monthly price instead of a separate bill from every provider.',
      'You want own keys and local models in a coding agent rather than in a chat window.',
    ],
    questions: [
      {
        question: 'Is TypingMind really a one-time payment?',
        answer:
          "Yes for personal licenses, at a list price of $39, $79 or $198. The license does not include model use: each provider bills your API key. TypingMind's team plans are monthly.",
      },
      {
        question: 'When does your own API key cost less than a plan?',
        answer: `When your monthly use at published API prices comes to less than the plan. Put your own numbers into our cost calculator before you decide.`,
      },
      {
        question: `Can I use my API keys in ${COMPANY_SITE_NAME}?`,
        answer: `Yes, on ${BYOK_SURFACES.label}. ${BYOK_SURFACES.exclusion}`,
      },
    ],
  },
  {
    slug: 'open-webui',
    product: OPEN_WEBUI,
    title: `Open WebUI alternative in ${COMPARISONS_YEAR}: hosted AI chat`,
    heading: `${COMPANY_SITE_NAME} as an Open WebUI alternative`,
    description: `Open WebUI is AI chat on a server you run. ${COMPANY_SITE_NAME} is hosted, with local models in its command line. Who runs it, what it costs and where data goes.`,
    reviewed: COMPARISONS_REVIEWED,
    answer: `Open WebUI is software you install and run yourself, usually in front of Ollama. ${COMPANY_SITE_NAME} is a hosted service with nothing to maintain, and it runs local models only through its command line, not in the browser.`,
    pickThem: [
      'Everything, including the chat history, has to stay on a machine you control.',
      'You want a browser chat window for local models. Our web app is cloud only.',
      'You are happy to install, update, secure and back up a server.',
    ],
    pickUs: [
      'You want hosted models from several developers without running a server.',
      'You want projects, memory and research that work from any browser after sign-in.',
      'You want a terminal coding agent that can work on a local model with no account.',
    ],
    questions: [
      {
        question: 'Is Open WebUI free?',
        answer:
          'It is free to install. You still pay for the machine, and for any provider API you connect. Its license asks you to keep the Open WebUI branding unless at most 50 people use your deployment in any 30 days, or you have an enterprise license or written permission, so read it before a company rollout.',
      },
      {
        question: `Can ${COMPANY_SITE_NAME} run offline?`,
        answer: `The command line can, on a model you already downloaded to ${CLI_LOCAL_RUNTIMES.label}. The web app needs a connection.`,
      },
      {
        question: 'Can I use both?',
        answer:
          'Yes. A model you serve with Ollama for Open WebUI can also answer in our command line, because both talk to the same local server.',
      },
    ],
  },
];

export function comparisonPath(comparison: Pick<Comparison, 'slug'>): string {
  return `/compare/${comparison.slug}`;
}

export function findComparison(slug: string): Comparison | null {
  return COMPARISONS.find((comparison) => comparison.slug === slug) ?? null;
}
