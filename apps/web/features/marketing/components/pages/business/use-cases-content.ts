import {
  connectorReleased,
  connectorsAvailabilityNote,
  hasReleasedConnectors,
} from '@agiworkforce/types';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import type { LedgerRow } from '@/features/marketing/components/system';
import type { FactItem, PageCta } from '@/features/marketing/components/pages/surfaces/Shared';
import { WEB_ENTRY_HREF } from '@/features/marketing/components/system/nav';
import { CLI_KEYS_OUTSIDE_CATALOG_NOTE } from '@/lib/byok-providers';
import { CATALOG_SCOPES } from '@/lib/catalog-scopes';
import {
  BYOK_SURFACES,
  CLI_AVAILABILITY_NOTE,
  MARKETING_FEATURE_MATRIX,
  POSITIONING,
  surfaceCta,
} from '@/lib/marketing-constants';
import { surfaceAvailabilitySummary } from '@/lib/surface-status';

export interface UseCaseVisual {
  light: string;
  dark: string;
  alt: string;
  width: number;
  height: number;
  caption?: readonly string[];
}

export interface UseCaseContent {
  slug: string;
  metaTitle: string;
  metaDescription: string;
  /** What the breadcrumb calls the page. */
  crumb: string;
  eyebrow: string;
  title: string;
  lede: string;
  ctas: readonly PageCta[];
  visual?: UseCaseVisual;
  factsTitle: string;
  facts: readonly FactItem[];
  ledgerTitle: string;
  ledgerRows: readonly LedgerRow[];
  closeTitle: string;
  closeBody: string;
  closeCtas: readonly PageCta[];
}

const STARTUP_PLAN_ROWS: LedgerRow[] = MARKETING_FEATURE_MATRIX.individual.map((plan) => ({
  label: plan.label,
  value: `${plan.price} · ${plan.billingInterval}. ${plan.bestFor}.`,
}));

const BYOK_EXPLAINER_CTA: PageCta = {
  href: '/byok',
  label: 'How BYOK works',
  variant: 'secondary',
};

const CRM_CONNECTOR_OPEN = CONNECTORS.some(
  (connector) => connector.category === 'CRM' && connectorReleased(connector.id),
);
const SALES_CONNECTORS = [
  connectorsAvailabilityNote(),
  CRM_CONNECTOR_OPEN || !hasReleasedConnectors() ? '' : 'CRM connectors are not open yet.',
  'Every connector tool stays behind your per-tool permission.',
]
  .filter(Boolean)
  .join(' ');

const CLI_CONFIDENTIALITY = `In the CLI, Local mode keeps conversations on your device and BYOK keys are saved on your own machine. ${CLI_AVAILABILITY_NOTE}`;

export const USE_CASE_CONTENT: Record<string, UseCaseContent> = {
  startups: {
    slug: 'startups',
    metaTitle: 'AI for startups: coding agent, chat and spend control',
    metaDescription:
      'How a small team uses AGI Workforce: a coding agent on your own provider keys or a local model, chat on several models, and usage limits you can see.',
    crumb: 'Startups',
    eyebrow: 'For startups',
    title: 'Build with a coding agent and keep AI spend in your hands',
    lede: 'Run the coding agent in your terminal, in VS Code or in CI. Give it your own provider key or a local model, and pay the provider directly. Use chat on the web for the work around the code.',
    ctas: [surfaceCta('cli'), { href: '/pricing', label: 'See pricing', variant: 'secondary' }],
    visual: {
      light: '/product/usage-light.png',
      dark: '/product/usage-dark.png',
      alt: 'The account usage screen, showing spend against the plan window',
      width: 1128,
      height: 716,
      caption: ['Account', 'Usage'],
    },
    factsTitle: 'Why it fits a small team',
    facts: [
      {
        title: 'Change models without starting over',
        body: 'Pick another model in the same chat. The conversation, the files and the project stay where they are.',
      },
      {
        title: 'Run it in CI',
        body: 'agi exec works as a Unix tool. Pipe a task in and get structured output back, in GitHub Actions or anywhere a shell runs.',
      },
      {
        title: 'Experiment at cost',
        body: `In the CLI, a local model costs nothing to call and your own key is billed by the provider at its public rates. ${CLI_AVAILABILITY_NOTE}`,
      },
    ],
    ledgerTitle: 'Plans, apps and providers',
    ledgerRows: [
      ...STARTUP_PLAN_ROWS,
      {
        label: 'Apps',
        value: surfaceAvailabilitySummary(),
      },
      {
        label: 'Providers',
        value: `The CLI takes your key for the ${CATALOG_SCOPES.byokProviders.text}, plus any OpenAI-compatible endpoint you declare. ${CLI_KEYS_OUTSIDE_CATALOG_NOTE} ${CLI_AVAILABILITY_NOTE}`,
      },
      { label: 'Plans and access', value: POSITIONING.routeBoundary },
    ],
    closeTitle: 'Start free and choose where each request runs',
    closeBody:
      'The CLI has no platform fee on your own key or a local model. The web app has a free plan when you want hosted models.',
    closeCtas: [
      { href: '/download', label: "See what's live" },
      { ...surfaceCta('cli'), variant: 'secondary' },
      { href: '/pricing', label: 'See plans', variant: 'secondary' },
    ],
  },
  'sales-teams': {
    slug: 'sales-teams',
    metaTitle: 'AI for sales teams: account research and briefs',
    metaDescription:
      'How sales teams use AGI Workforce for account research with sources, outreach drafts and meeting briefs, with a choice of model for each step.',
    crumb: 'Sales teams',
    eyebrow: 'For sales teams',
    title: 'Research an account and walk in with a brief',
    lede: 'Ask for the public record on a company and get an answer with its sources. Keep the notes, files and drafts for an account in one project, and pick the model that writes the way you do.',
    ctas: [{ href: WEB_ENTRY_HREF, label: 'Try chat' }, BYOK_EXPLAINER_CTA],
    visual: {
      light: '/product/hero-thread-light.png',
      dark: '/product/hero-thread-dark.png',
      alt: 'A working AGI chat thread in the browser',
      width: 2392,
      height: 1244,
      caption: ['Web', 'No install'],
    },
    factsTitle: 'From account research to a proposal draft',
    facts: [
      {
        title: 'Account research',
        body: 'Pull the public record on a target: filings, releases, hiring, news. Bundle it into a brief and switch providers as the question changes.',
      },
      {
        title: 'Drafts in your tone',
        body: 'Attach messages you were happy with and ask for a draft in the same voice. The model sees only what you attach, connect or keep in the project.',
      },
      {
        title: 'Deal-room prep',
        body: 'Use a long-context model to read the documents, then switch to another for the summary, in the same chat.',
      },
    ],
    ledgerTitle: 'Confidentiality, keys, tools and visibility',
    ledgerRows: [
      {
        label: 'Confidentiality',
        value: CLI_CONFIDENTIALITY,
      },
      {
        label: 'BYOK',
        value: `Pay providers directly from the CLI. ${BYOK_SURFACES.availability}`,
      },
      {
        label: 'Tools',
        value: SALES_CONNECTORS,
      },
      {
        label: 'Visibility',
        value: 'Provider labels and tool approvals stay visible on every route.',
      },
    ],
    closeTitle: 'Prepare account briefs with the provider you choose',
    closeBody: `Bring your own keys in the CLI and keep account context under your control while the team works. ${BYOK_SURFACES.availability}`,
    closeCtas: [
      { href: WEB_ENTRY_HREF, label: 'Try chat' },
      BYOK_EXPLAINER_CTA,
      { href: '/integrations', label: 'See integrations', variant: 'secondary' },
    ],
  },
  'it-providers': {
    slug: 'it-providers',
    metaTitle: 'AI for IT service providers: runbooks and triage',
    metaDescription:
      'How managed service providers use AGI Workforce: ticket triage, runbooks and scripted operations in a CLI with sandboxed commands and approvals.',
    crumb: 'IT service providers',
    eyebrow: 'For IT service providers',
    title: 'Runbooks an agent can run, in a sandbox, with your approval',
    lede: 'Triage tickets, run runbooks and script routine operations from the CLI. Commands run in an operating system sandbox and wait for approval, and you choose the model for each task.',
    ctas: [
      { href: '/contact-sales', label: 'Contact sales' },
      { href: '/cli', label: 'See the CLI', variant: 'secondary' },
    ],
    visual: {
      light: '/product/agents-tool-approvals-light.png',
      dark: '/product/agents-tool-approvals-dark.png',
      alt: 'The tool approvals setting in AGI, with "Ask before every action" selected',
      width: 1132,
      height: 584,
      caption: ['Settings', 'Tool approvals'],
    },
    factsTitle: 'From a ticket to a resolution',
    facts: [
      {
        title: 'Classify and summarize',
        body: 'Read a ticket, classify it, summarize what happened before and propose the next step. Move to a stronger model only when the first pass is not enough.',
      },
      {
        title: 'Encode and execute',
        body: `Encode runbooks as MCP tools in the CLI. The commands the agent runs go through the OS sandbox, Seatbelt on macOS and bubblewrap on Linux, behind explicit approvals.`,
      },
      {
        title: 'CI-style workflows',
        body: 'Run agi exec headless in a scripted incident workflow: pipe a ticket in, get a structured response back.',
      },
    ],
    ledgerTitle: "Controls for work in a client's environment",
    ledgerRows: [
      {
        label: 'Sandboxed tools',
        value: `In the CLI, command execution runs inside the OS sandbox, and a sandboxed command has no outbound network unless you grant it. ${CLI_AVAILABILITY_NOTE}`,
      },
      {
        label: 'Provider routing',
        value:
          'Inexpensive models for triage, flagship models for the hard cases. All in one thread.',
      },
      {
        label: 'Records',
        value: 'Resumable sessions and visible tool approvals for after-action review.',
      },
      {
        label: 'Your own keys',
        value: `Every seat can use the CLI fully local or with its own provider keys, so that client work need not reach our infrastructure. ${BYOK_SURFACES.availability} Desktop chat is cloud only, and Desktop local coding sessions run the CLI. A workspace admin can choose which routes seats may use, for example turning off AGI-cloud compute so client work runs Local or on the seat's own keys.`,
      },
    ],
    closeTitle: 'Try the agent on your own runbooks',
    closeBody:
      'Install the CLI and try one runbook on a local model or your own key. Talk to sales when a client contract needs enterprise controls.',
    closeCtas: [
      { href: '/contact-sales', label: 'Contact sales' },
      { href: '/cli', label: 'See the CLI', variant: 'secondary' },
      { href: '/enterprise', label: 'See enterprise controls', variant: 'secondary' },
    ],
  },
  consulting: {
    slug: 'consulting',
    metaTitle: 'AI for consultants: research, analysis and reports',
    metaDescription:
      'How consultants use AGI Workforce: cited research, a project for each client, drafts of deliverables, and repeatable analysis from the command line.',
    crumb: 'Consulting',
    eyebrow: 'For consultants',
    title: 'Do client work with the right model for each step',
    lede: 'Keep each engagement in its own project with its files and instructions. Research with sources, draft the deliverable, and change models as the work moves from reading to writing without losing the thread.',
    ctas: [{ href: '/contact-sales', label: 'Contact sales' }, BYOK_EXPLAINER_CTA],
    visual: {
      light: '/product/deep-research-report-light.png',
      dark: '/product/deep-research-report-dark.png',
      alt: 'A finished AGI deep research report with numbered inline citations and a sources list',
      width: 2392,
      height: 1402,
      caption: ['Deep research', 'Report'],
    },
    factsTitle: 'From research to reporting',
    facts: [
      {
        title: 'Synthesis at depth',
        body: 'Add prior decks, transcripts and primary sources to a project, then ask across them with a model that has the context window for it.',
      },
      {
        title: 'Drafts in your house tone',
        body: 'Draft analyses, executive summaries and slide narratives. The conversation stays with you when you change models.',
      },
      {
        title: 'Reporting in pipelines',
        body: 'Run the same analysis across several datasets from the CLI, without a person at the keyboard.',
      },
    ],
    ledgerTitle: 'Provider choice, confidentiality, records and team scale',
    ledgerRows: [
      {
        label: 'Provider choice',
        value: `BYOK is part of the CLI. ${BYOK_SURFACES.availability} Pay providers directly at their rates.`,
      },
      {
        label: 'Confidentiality',
        value: CLI_CONFIDENTIALITY,
      },
      {
        label: 'Records',
        value: 'Resumable sessions and visible tool approvals in the CLI and VS Code.',
      },
      {
        label: 'Team scale',
        value:
          'Shared projects and seat management on team plans. Directory provisioning, retention windows and audit export are scoped in enterprise contracts.',
      },
    ],
    closeTitle: 'Run the engagement and keep client data where you choose',
    closeBody:
      'Start with one project on the web. Use the CLI when client material must stay on your own machine or your own provider account.',
    closeCtas: [
      { href: '/contact-sales', label: 'Contact sales' },
      BYOK_EXPLAINER_CTA,
      { href: '/enterprise', label: 'See enterprise controls', variant: 'secondary' },
    ],
  },
};

export const USE_CASE_SLUGS = Object.keys(USE_CASE_CONTENT);
