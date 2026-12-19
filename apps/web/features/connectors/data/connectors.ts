import { CONNECTOR_DISPLAY_NAMES, type CatalogConnectorId } from '@agiworkforce/cloud-contracts';
import {
  allowsPresentTenseCopy,
  getConnectorActionSource,
  getConnectorCapability,
  getDeclaredConnectorActions,
  type ConnectorActionSource,
  type ConnectorRiskClass,
} from '@/lib/connectors/catalog';
import { isSelfServiceConnector } from '@/lib/connectors/mcp-endpoints';

export type ConnectorCategory =
  | 'Productivity'
  | 'Developer'
  | 'CRM'
  | 'Marketing'
  | 'Finance'
  | 'Social'
  | 'AI'
  | 'Communication'
  | 'Cloud'
  | 'Data'
  | 'Design'
  | 'Storage'
  | 'Healthcare'
  | 'Exclusive';
export type AuthType = 'oauth' | 'api_key' | 'connection_string' | 'pat';
export type Phase = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface Connector {
  id: string;
  name: string;
  description: string;
  capabilitySummary: string;
  category: ConnectorCategory;
  authType: AuthType;
  /**
   * @deprecated Nothing renders this. It is derived from the capability record
   * rather than hand-written, 3 for `github`, 0 for everything else, and a 0
   * means "nothing declared up front", not "does nothing"; ask
   * `getConnectorActionSource` for that distinction instead. It survives only
   * because `packages/ui/ui/src/settings-modal/types.ts` still requires the
   * field on the shared settings row shape.
   */
  actionCount: number;
  phase: Phase;
  iconBg: string;
  iconText: string;
  exclusive?: boolean;
  riskClass: ConnectorRiskClass;
}

/**
 * A ceiling, not an inventory: what a remote-MCP provider actually exposes is
 * unknown until its server is asked, so no sentence here may say a connector
 * *does* something, and none may promise an approval the tool loop does not
 * enforce, `tool-loop.ts` auto-allows any tool with no saved permission row
 * whenever the run's approval mode is 'auto' (every scheduled agent run).
 */
export const RISK_CLASS_COPY: Record<ConnectorRiskClass, string> = {
  'read-only': 'Reading, at most. Nothing here can create, change, or delete anything.',
  'read-write':
    'Up to reading and changing data in this account. What the provider actually offers may be ' +
    'narrower.',
  'high-impact':
    'High impact, a credential for this provider can reach money, infrastructure, regulated ' +
    'records, outbound messaging, or your own machine. Connect it only if you intend that.',
};

/**
 * What to show where a static tool list would otherwise be. The
 * `runtime-discovered` line is the one that matters: an empty list there means
 * "nobody has asked the server", not "this connector has no tools".
 */
export const ACTION_SOURCE_COPY: Record<ConnectorActionSource, string> = {
  declared: 'These tools ship with the product, so this list is complete before you connect.',
  'runtime-discovered':
    'This provider runs its own MCP server, so its tools are discovered when you connect, they ' +
    'cannot be listed here beforehand. Once connected, set a permission on each discovered tool: ' +
    'one you leave unset can run without asking you first.',
  'device-local':
    'The CLI runs these tools on your own machine. The web app and Desktop neither list nor run them.',
};

export function describeConnectorActions(connectorId: string): string {
  return ACTION_SOURCE_COPY[getConnectorActionSource(connectorId)];
}

const CONNECTOR_MARK_BG = 'from-muted to-muted text-foreground';

type ConnectorSeed = Omit<Connector, 'description' | 'riskClass' | 'actionCount'>;

type CatalogSeed = Omit<ConnectorSeed, 'id' | 'name'> & { id: CatalogConnectorId };

const FIRST_PARTY_DESCRIPTIONS: Readonly<Record<string, string>> = {
  github: 'Read PR diffs, comment on issues and PRs, and post PR reviews via the GitHub App.',
};

export function buildConnectorDescription(seed: ConnectorSeed): string {
  if (allowsPresentTenseCopy(seed.id)) {
    const sentence = FIRST_PARTY_DESCRIPTIONS[seed.id];
    if (sentence) return sentence;
  }
  if (getConnectorCapability(seed.id)?.implementation === 'device-local') {
    return `CLI device runtime only, ${seed.capabilitySummary}.`;
  }
  if (isSelfServiceConnector(seed.id)) {
    // Self-service connectors register with the vendor's own authorization server
    // (CIMD or dynamic registration), so no operator credential stands between the
    // user and connecting. Saying "an operator can connect this" was false for
    // these, and read as an outright contradiction on a connector already showing
    // Connected. Still not a present-tense capability claim: the tool list is
    // discovered from the server, never asserted here.
    return `You can connect ${seed.name} yourself for ${seed.capabilitySummary}. Its tools are discovered from ${seed.name}'s own MCP server when you authorize.`;
  }
  return `Not available by default. An operator can connect ${seed.name} for ${seed.capabilitySummary}.`;
}

const CATALOG_SEEDS: CatalogSeed[] = [
  {
    id: 'gmail',
    capabilitySummary: 'email search, reading, sending, and drafts',
    category: 'Productivity',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'G',
  },
  {
    id: 'google-calendar',
    capabilitySummary: 'event creation, availability lookups, and invite management',
    category: 'Productivity',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: '31',
  },
  {
    id: 'google-drive',
    capabilitySummary: 'file reads, writes, search, and uploads',
    category: 'Productivity',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: '▲',
  },
  {
    id: 'google-contacts',
    capabilitySummary: 'contact and directory lookups for names, email addresses and phone numbers',
    category: 'Productivity',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'C',
  },
  {
    id: 'notion',
    capabilitySummary: 'page search, content edits, and database management',
    category: 'Productivity',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'N',
  },
  {
    id: 'slack',
    capabilitySummary: 'message posting, conversation search, and channel reads',
    category: 'Productivity',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'S',
  },
  {
    id: 'github',
    capabilitySummary: 'pull request diffs, issue comments, and PR reviews',
    category: 'Developer',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'GH',
  },
  {
    id: 'github-mcp',
    capabilitySummary: 'repository, issue, pull request, and Actions workflow management',
    category: 'Developer',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'GH',
  },
  {
    id: 'google-sheets',
    capabilitySummary: 'cell reads and writes, sheet creation, and formulas',
    category: 'Productivity',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: '▦',
  },
  {
    id: 'outlook',
    capabilitySummary:
      'mail search and reading, calendar events, and sending mail or invites after you approve',
    category: 'Productivity',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'O',
  },
  {
    id: 'microsoft-365',
    capabilitySummary: 'read-only Entra directory lookups for users, groups, devices, and licenses',
    category: 'Productivity',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'M',
  },
  {
    id: 'onedrive',
    capabilitySummary: 'file search and reading documents as text',
    category: 'Productivity',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'OD',
  },
  {
    id: 'linear',
    capabilitySummary: 'issue, project, and cycle management',
    category: 'Developer',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'L',
  },
  {
    id: 'jira',
    capabilitySummary: 'issue, sprint, epic, and board management',
    category: 'Developer',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'J',
  },

  {
    id: 'teams',
    capabilitySummary: 'reading your chats and listing your teams and channels',
    category: 'Productivity',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'T',
  },
  {
    id: 'confluence',
    capabilitySummary: 'page search and creation, and space management',
    category: 'Productivity',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'C',
  },
  {
    id: 'asana',
    capabilitySummary: 'task, project, and workflow management',
    category: 'Productivity',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'A',
  },
  {
    id: 'zoom',
    capabilitySummary: 'meeting scheduling, recording retrieval, and participant management',
    category: 'Productivity',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'Z',
  },

  {
    id: 'hubspot',
    capabilitySummary: 'contact, company, deal, and note management',
    category: 'CRM',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'H',
  },
  {
    id: 'salesforce',
    capabilitySummary: 'CRM object reads and writes across leads, opportunities, and accounts',
    category: 'CRM',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'SF',
  },
  {
    id: 'calendly',
    capabilitySummary: 'meeting scheduling, event types, and booking history',
    category: 'CRM',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'CL',
  },
  {
    id: 'intercom',
    capabilitySummary: 'conversation, customer, and ticket management',
    category: 'CRM',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'IC',
  },

  {
    id: 'google-analytics',
    capabilitySummary: 'report, audience, conversion, and traffic queries',
    category: 'Marketing',
    authType: 'oauth',
    phase: 5,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'GA',
  },
  {
    id: 'mailchimp',
    capabilitySummary: 'audience, campaign, template, and analytics management',
    category: 'Marketing',
    authType: 'oauth',
    phase: 5,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'MC',
  },

  {
    id: 'stripe',
    capabilitySummary: 'payment, subscription, customer, and report management',
    category: 'Finance',
    authType: 'oauth',
    phase: 6,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'S',
  },
  {
    id: 'shopify',
    capabilitySummary: 'product, order, customer, and inventory management',
    category: 'Finance',
    authType: 'oauth',
    phase: 6,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'SH',
  },

  {
    id: 'linkedin',
    capabilitySummary: 'content posting, profile management, and network engagement',
    category: 'Social',
    authType: 'oauth',
    phase: 7,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'in',
  },
  {
    id: 'twitter',
    capabilitySummary: 'post publishing, content search, and account management',
    category: 'Social',
    authType: 'oauth',
    phase: 7,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'X',
  },
  {
    id: 'discord',
    capabilitySummary: 'message posting and server, channel, and community management',
    category: 'Social',
    authType: 'oauth',
    phase: 7,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'DC',
  },

  {
    id: 'openai',
    capabilitySummary: 'completions, assistant management, and model access',
    category: 'AI',
    authType: 'api_key',
    phase: 8,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'AI',
  },
  {
    id: 'elevenlabs',
    capabilitySummary: 'speech generation, voice cloning, and audio production',
    category: 'AI',
    authType: 'api_key',
    phase: 8,
    iconBg: CONNECTOR_MARK_BG,
    iconText: '11',
  },

  {
    id: 'local-filesystem',
    capabilitySummary: 'file reads and writes on your own computer',
    category: 'Exclusive',
    authType: 'pat',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'FS',
    exclusive: true,
  },
  {
    id: 'terminal',
    capabilitySummary: 'command execution, scripts, and process management',
    category: 'Exclusive',
    authType: 'pat',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: '>_',
    exclusive: true,
  },
  {
    id: 'browser-automation',
    capabilitySummary:
      'Chrome, Firefox, and Safari control over CDP for form fill, scraping, and navigation',
    category: 'Exclusive',
    authType: 'pat',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: '◎',
    exclusive: true,
  },
  {
    id: 'screen-vision',
    capabilitySummary: 'OCR, screenshots, and computer use on your own screen',
    category: 'Exclusive',
    authType: 'pat',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'SV',
    exclusive: true,
  },
  {
    id: 'ollama',
    capabilitySummary: 'local model routing across Llama, Mistral, Qwen, and more',
    category: 'Exclusive',
    authType: 'pat',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'OL',
    exclusive: true,
  },

  {
    id: 'airtable',
    capabilitySummary: 'table, record, and view management',
    category: 'Productivity',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'AT',
  },
  {
    id: 'monday',
    capabilitySummary: 'board, item, and automation management',
    category: 'Productivity',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'M',
  },
  {
    id: 'clickup',
    capabilitySummary: 'task, doc, goal, and workspace management',
    category: 'Productivity',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'CU',
  },
  {
    id: 'trello',
    capabilitySummary: 'card, board, and list management',
    category: 'Productivity',
    authType: 'api_key',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'TR',
  },
  {
    id: 'todoist',
    capabilitySummary: 'task creation, project management, and inbox sync',
    category: 'Productivity',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'TD',
  },
  {
    id: 'basecamp',
    capabilitySummary: 'project, to-do, message, and schedule access',
    category: 'Productivity',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'BC',
  },
  {
    id: 'evernote',
    capabilitySummary: 'note and notebook search, creation, and management',
    category: 'Productivity',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'EN',
  },

  {
    id: 'vercel',
    capabilitySummary: 'deployment triggers, log inspection, and project management',
    category: 'Developer',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'VL',
  },
  {
    id: 'sentry',
    capabilitySummary: 'error queries, issue management, and stack-trace inspection',
    category: 'Developer',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'SN',
  },
  {
    id: 'datadog',
    capabilitySummary: 'metric, log, and trace queries plus monitor and dashboard management',
    category: 'Developer',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'DD',
  },
  {
    id: 'pagerduty',
    capabilitySummary: 'incident acknowledgement, on-call schedules, and alert history',
    category: 'Developer',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'PD',
  },
  {
    id: 'circleci',
    capabilitySummary: 'pipeline triggers, job results, and workflow management',
    category: 'Developer',
    authType: 'api_key',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'CI',
  },
  {
    id: 'gitlab',
    capabilitySummary: 'repository, merge request, pipeline, and issue management',
    category: 'Developer',
    authType: 'oauth',
    phase: 2,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'GL',
  },
  {
    id: 'bitbucket',
    capabilitySummary: 'pull request, pipeline, and repository management',
    category: 'Developer',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'BB',
  },

  {
    id: 'telegram',
    capabilitySummary: 'message sending, bot management, and channel interaction',
    category: 'Communication',
    authType: 'api_key',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'TG',
  },
  {
    id: 'whatsapp',
    capabilitySummary: 'message and notification sending over the WhatsApp Business API',
    category: 'Communication',
    authType: 'api_key',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'WA',
  },
  {
    id: 'twilio',
    capabilitySummary: 'SMS, WhatsApp messages, and voice calls',
    category: 'Communication',
    authType: 'api_key',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'TW',
  },
  {
    id: 'sendgrid',
    capabilitySummary: 'transactional and marketing email delivery',
    category: 'Communication',
    authType: 'api_key',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'SG',
  },

  {
    id: 'aws',
    capabilitySummary: 'S3, Lambda, EC2, and other AWS API operations',
    category: 'Cloud',
    authType: 'api_key',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'AWS',
  },
  {
    id: 'gcp',
    capabilitySummary: 'Cloud Storage, Pub/Sub, BigQuery, and Cloud Run operations',
    category: 'Cloud',
    authType: 'oauth',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'GCP',
  },
  {
    id: 'azure',
    capabilitySummary: 'Blob Storage, Functions, VM, and other Azure service operations',
    category: 'Cloud',
    authType: 'oauth',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'AZ',
  },
  {
    id: 'cloudflare',
    capabilitySummary: 'DNS, Workers, Pages, KV, and CDN rule management',
    category: 'Cloud',
    authType: 'oauth',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'CF',
  },
  {
    id: 'digitalocean',
    capabilitySummary: 'Droplet, Spaces, database, and app management',
    category: 'Cloud',
    authType: 'api_key',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'DO',
  },

  {
    id: 'snowflake',
    capabilitySummary:
      "Cortex Analyst, Cortex Search, agents and SQL through your account's Snowflake-managed MCP server, added by its URL",
    category: 'Data',
    authType: 'oauth',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'SF',
  },
  {
    id: 'bigquery',
    capabilitySummary: 'SQL queries and dataset management',
    category: 'Data',
    authType: 'oauth',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'BQ',
  },
  {
    id: 'databricks',
    capabilitySummary:
      "Genie spaces, SQL, AI search and Unity Catalog functions through your workspace's managed MCP servers, added by URL",
    category: 'Data',
    authType: 'oauth',
    phase: 5,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'DB',
  },
  {
    id: 'elasticsearch',
    capabilitySummary: 'document indexing, full-text queries, and cluster management',
    category: 'Data',
    authType: 'api_key',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'ES',
  },

  {
    id: 'pipedrive',
    capabilitySummary: 'deal, contact, and pipeline management',
    category: 'CRM',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'PD',
  },
  {
    id: 'zendesk',
    capabilitySummary: 'ticket, user, and support workflow management',
    category: 'CRM',
    authType: 'api_key',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'ZD',
  },
  {
    id: 'freshdesk',
    capabilitySummary: 'ticket, contact, and agent management',
    category: 'CRM',
    authType: 'api_key',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'FD',
  },

  {
    id: 'figma',
    capabilitySummary: 'file reads, component inspection, and asset export',
    category: 'Design',
    authType: 'oauth',
    phase: 5,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'FG',
  },
  {
    id: 'canva',
    capabilitySummary: 'design creation, brand asset access, and template management',
    category: 'Design',
    authType: 'oauth',
    phase: 5,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'CV',
  },
  {
    id: 'adobe',
    capabilitySummary: 'Creative Cloud asset and font access',
    category: 'Design',
    authType: 'oauth',
    phase: 5,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'Ae',
  },

  {
    id: 'quickbooks',
    capabilitySummary: 'invoice, expense, and financial report management',
    category: 'Finance',
    authType: 'oauth',
    phase: 6,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'QB',
  },
  {
    id: 'xero',
    capabilitySummary: 'account, invoice, and payroll management',
    category: 'Finance',
    authType: 'oauth',
    phase: 6,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'XR',
  },
  {
    id: 'paypal',
    capabilitySummary: 'payment sending, invoice management, and transaction queries',
    category: 'Finance',
    authType: 'oauth',
    phase: 6,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'PP',
  },
  {
    id: 'square',
    capabilitySummary: 'payment, inventory, and customer management',
    category: 'Finance',
    authType: 'oauth',
    phase: 6,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'SQ',
  },
  {
    id: 'plaid',
    capabilitySummary:
      "a Plaid customer's developer dashboard data, such as Link analytics and item debugging",
    category: 'Finance',
    authType: 'oauth',
    phase: 7,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'PL',
  },
  {
    id: 'bank-accounts',
    capabilitySummary:
      'read-only balances and transactions from your own bank accounts, connected with Plaid, in the United States',
    category: 'Finance',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'BA',
  },

  {
    id: 'dropbox',
    capabilitySummary: 'file uploads, downloads, and management',
    category: 'Storage',
    authType: 'oauth',
    phase: 3,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'DX',
  },
  {
    id: 'box',
    capabilitySummary: 'file, folder, and collaboration management',
    category: 'Storage',
    authType: 'oauth',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'BX',
  },
  {
    id: 'docusign',
    capabilitySummary: 'sending envelopes for signature, agreement search, and workflows',
    category: 'Productivity',
    authType: 'oauth',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'DS',
  },
  {
    id: 'sharepoint',
    capabilitySummary: 'site and document search and reading documents as text',
    category: 'Storage',
    authType: 'oauth',
    phase: 4,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'SP',
  },

  {
    id: 'instagram',
    capabilitySummary: 'content posting, media management, and insights over the Graph API',
    category: 'Social',
    authType: 'oauth',
    phase: 7,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'IG',
  },
  {
    id: 'facebook',
    capabilitySummary: 'page, post, ad, and audience insight management',
    category: 'Social',
    authType: 'oauth',
    phase: 7,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'FB',
  },
  {
    id: 'youtube',
    capabilitySummary: 'video search, playlist management, and channel analytics',
    category: 'Social',
    authType: 'oauth',
    phase: 7,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'YT',
  },

  {
    id: 'posthog',
    capabilitySummary: 'event, funnel, feature flag, and analytics queries',
    category: 'Marketing',
    authType: 'oauth',
    phase: 5,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'PH',
  },
  {
    id: 'segment',
    capabilitySummary: 'event tracking, audience management, and destination configuration',
    category: 'Marketing',
    authType: 'api_key',
    phase: 5,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'SG',
  },
  {
    id: 'mixpanel',
    capabilitySummary: 'event, funnel, and retention queries',
    category: 'Marketing',
    authType: 'api_key',
    phase: 5,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'MX',
  },

  {
    id: 'huggingface',
    capabilitySummary: 'hosted model inference and Hub browsing',
    category: 'AI',
    authType: 'oauth',
    phase: 8,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'HF',
  },
  {
    id: 'wandb',
    capabilitySummary: 'experiment logging, run comparison, and artifact management',
    category: 'AI',
    authType: 'api_key',
    phase: 8,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'WB',
  },
  {
    id: 'anthropic-api',
    capabilitySummary: 'Claude model calls and API usage reporting',
    category: 'AI',
    authType: 'api_key',
    phase: 8,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'AN',
  },
  {
    id: 'replicate',
    capabilitySummary: 'hosted open-source model runs',
    category: 'AI',
    authType: 'api_key',
    phase: 8,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'RC',
  },

  {
    id: 'epic-fhir',
    capabilitySummary: 'patient record, appointment, and clinical data access over FHIR R4',
    category: 'Healthcare',
    authType: 'oauth',
    phase: 9,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'EP',
  },
  {
    id: 'cerner',
    capabilitySummary: 'patient data, clinical event, and care plan queries over FHIR',
    category: 'Healthcare',
    authType: 'oauth',
    phase: 9,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'CN',
  },
  {
    id: 'healthex',
    capabilitySummary:
      'read-only access to your own health records from your care providers, in the United States',
    category: 'Healthcare',
    authType: 'oauth',
    phase: 1,
    iconBg: CONNECTOR_MARK_BG,
    iconText: 'HX',
  },
];

const CONNECTOR_SEEDS: ConnectorSeed[] = CATALOG_SEEDS.map(({ id, ...rest }) => ({
  id,
  name: CONNECTOR_DISPLAY_NAMES[id],
  ...rest,
}));

export const CONNECTORS: Connector[] = CONNECTOR_SEEDS.map((seed) => ({
  ...seed,
  description: buildConnectorDescription(seed),
  riskClass: getConnectorCapability(seed.id)?.riskClass ?? 'high-impact',
  actionCount: getDeclaredConnectorActions(seed.id).length,
}));

export const CATEGORIES: { label: string; value: ConnectorCategory | 'All' }[] = [
  { label: 'All', value: 'All' },
  { label: 'Productivity', value: 'Productivity' },
  { label: 'Developer', value: 'Developer' },
  { label: 'Communication', value: 'Communication' },
  { label: 'CRM', value: 'CRM' },
  { label: 'Marketing', value: 'Marketing' },
  { label: 'Finance', value: 'Finance' },
  { label: 'Social', value: 'Social' },
  { label: 'Cloud', value: 'Cloud' },
  { label: 'Data', value: 'Data' },
  { label: 'Design', value: 'Design' },
  { label: 'Storage', value: 'Storage' },
  { label: 'AI', value: 'AI' },
  { label: 'Healthcare', value: 'Healthcare' },
];
