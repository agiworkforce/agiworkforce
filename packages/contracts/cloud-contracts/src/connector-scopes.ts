export const SCOPE_REVIEW_PENDING = 'needs-vendor-specific-review';

export type ConnectorScopeCeiling = readonly string[] | typeof SCOPE_REVIEW_PENDING;

const GOOGLE_SCOPE_PREFIX = 'https://www.googleapis.com/auth/';
const MS_GRAPH_SCOPE_PREFIX = 'https://graph.microsoft.com/';
const PAYPAL_SCOPE_PREFIX = 'https://uri.paypal.com/services/';
const AZURE_ARM_SCOPE_PREFIX = 'https://management.azure.com/';

const OIDC_SCOPES: readonly string[] = ['openid', 'profile', 'email'];
const OFFLINE_ACCESS_SCOPE = 'offline_access';
/** What signs a person in and keeps them signed in. A provider may leave these out of a grant. */
export const CONNECTOR_SIGN_IN_SCOPES: readonly string[] = [...OIDC_SCOPES, OFFLINE_ACCESS_SCOPE];
const NO_SCOPE_PARAMETER: readonly string[] = Object.freeze([]);

function google(...names: readonly string[]): string[] {
  return names.map((name) => `${GOOGLE_SCOPE_PREFIX}${name}`);
}

function graph(...names: readonly string[]): string[] {
  return names.flatMap((name) => [name, `${MS_GRAPH_SCOPE_PREFIX}${name}`]);
}

/**
 * What naming the connected account needs: an ID token whose email claim says which Google
 * account it is. The email scope is spelled the way Google's token response returns it.
 */
const GOOGLE_ACCOUNT_LABEL_SCOPES: readonly string[] = ['openid', ...google('userinfo.email')];

/**
 * Sign-in and the account's email in both spellings Google accepts. No Google ceiling admits the
 * name and picture except the one connector whose tool reads the person's own profile, because
 * nothing else reads them.
 */
const GOOGLE_ACCOUNT_LABEL_CEILING: readonly string[] = [...GOOGLE_ACCOUNT_LABEL_SCOPES, 'email'];
const GOOGLE_OWN_PROFILE_CEILING: readonly string[] = ['profile', ...google('userinfo.profile')];

const SMART_ON_FHIR_PATIENT_SCOPES: readonly string[] = [
  'openid',
  'fhirUser',
  'launch/patient',
  OFFLINE_ACCESS_SCOPE,
  'patient/Patient.read',
  'patient/Observation.read',
  'patient/Condition.read',
  'patient/MedicationRequest.read',
  'patient/AllergyIntolerance.read',
  'patient/DocumentReference.read',
];

export const CONNECTOR_OAUTH_SCOPE_CEILINGS: Readonly<Record<string, ConnectorScopeCeiling>> = {
  gmail: [...GOOGLE_ACCOUNT_LABEL_CEILING, ...google('gmail.readonly', 'gmail.compose')],
  'google-calendar': [
    ...GOOGLE_ACCOUNT_LABEL_CEILING,
    ...google('calendar.calendarlist.readonly', 'calendar.events'),
  ],
  'google-drive': [...GOOGLE_ACCOUNT_LABEL_CEILING, ...google('drive.file', 'drive.readonly')],
  'google-contacts': [
    ...GOOGLE_ACCOUNT_LABEL_CEILING,
    ...GOOGLE_OWN_PROFILE_CEILING,
    ...google('contacts.readonly'),
  ],
  'google-sheets': [
    ...GOOGLE_ACCOUNT_LABEL_CEILING,
    ...google('spreadsheets.readonly', 'spreadsheets', 'drive.file'),
  ],
  'google-analytics': [...GOOGLE_ACCOUNT_LABEL_CEILING, ...google('analytics.readonly')],
  youtube: [
    ...GOOGLE_ACCOUNT_LABEL_CEILING,
    ...google('youtube.readonly', 'yt-analytics.readonly'),
  ],
  bigquery: [
    ...GOOGLE_ACCOUNT_LABEL_CEILING,
    ...google('bigquery.readonly', 'devstorage.read_only'),
  ],
  gcp: [...GOOGLE_ACCOUNT_LABEL_CEILING, ...google('cloud-platform.read-only')],

  outlook: [
    ...OIDC_SCOPES,
    OFFLINE_ACCESS_SCOPE,
    ...graph('User.Read', 'Mail.Read', 'Mail.Send', 'Calendars.Read', 'Calendars.ReadWrite'),
  ],
  onedrive: [
    ...OIDC_SCOPES,
    OFFLINE_ACCESS_SCOPE,
    ...graph('User.Read', 'Files.Read', 'Files.ReadWrite.AppFolder'),
  ],
  teams: [
    ...OIDC_SCOPES,
    OFFLINE_ACCESS_SCOPE,
    ...graph('User.Read', 'Team.ReadBasic.All', 'Channel.ReadBasic.All', 'Chat.Read'),
  ],
  sharepoint: [...OIDC_SCOPES, OFFLINE_ACCESS_SCOPE, ...graph('User.Read', 'Sites.Read.All')],
  // Microsoft MCP Server for IT Admins accepts exactly these two client scopes; the Graph
  // permissions a tenant consents to on the app registration bound what it can do.
  'microsoft-365': [
    ...OIDC_SCOPES,
    OFFLINE_ACCESS_SCOPE,
    'https://mcp.svc.cloud.microsoft/admin/MCP.Server.Access',
    'https://mcp.svc.cloud.microsoft/admin/User.Read',
  ],
  azure: [...OIDC_SCOPES, OFFLINE_ACCESS_SCOPE, `${AZURE_ARM_SCOPE_PREFIX}user_impersonation`],

  // User-token scopes the Slack MCP server lists for its read tools, plus sending a message.
  slack: [
    'search:read.public',
    'search:read.private',
    'search:read.im',
    'search:read.mpim',
    'search:read.files',
    'search:read.users',
    'files:read',
    'channels:history',
    'groups:history',
    'im:history',
    'mpim:history',
    'channels:read',
    'groups:read',
    'im:read',
    'mpim:read',
    'users:read',
    'users:read.email',
    'chat:write',
  ],
  notion: NO_SCOPE_PARAMETER,
  // Intercom requests both on every connection; Operator tools work only where Fin Operator is on.
  intercom: ['mcp', 'operator'],
  mailchimp: NO_SCOPE_PARAMETER,
  basecamp: NO_SCOPE_PARAMETER,
  evernote: NO_SCOPE_PARAMETER,

  airtable: SCOPE_REVIEW_PENDING,
  clickup: SCOPE_REVIEW_PENDING,
  cloudflare: SCOPE_REVIEW_PENDING,
  datadog: SCOPE_REVIEW_PENDING,
  huggingface: SCOPE_REVIEW_PENDING,
  monday: SCOPE_REVIEW_PENDING,
  pagerduty: SCOPE_REVIEW_PENDING,
  plaid: SCOPE_REVIEW_PENDING,
  posthog: SCOPE_REVIEW_PENDING,
  sentry: SCOPE_REVIEW_PENDING,
  square: SCOPE_REVIEW_PENDING,
  stripe: SCOPE_REVIEW_PENDING,
  todoist: SCOPE_REVIEW_PENDING,
  vercel: SCOPE_REVIEW_PENDING,

  linear: ['read', 'write', 'issues:create', 'comments:create'],
  // Atlassian's tools all start with getAccessibleAtlassianResources for the site's cloud id,
  // which refused a grant of read:me plus the product scopes on 2026-12-20; read:account is the
  // other platform scope its server advertises (CONNECTOR-ATLASSIAN-RESOURCES-SCOPE-01).
  jira: [
    OFFLINE_ACCESS_SCOPE,
    'read:me',
    'read:account',
    'read:jira:agent-interface',
    'write:jira:agent-interface',
    'search:jira:agent-interface',
  ],
  confluence: [
    OFFLINE_ACCESS_SCOPE,
    'read:me',
    'read:account',
    'read:confluence:agent-interface',
    'write:confluence:agent-interface',
    'search:confluence:agent-interface',
  ],
  // An Asana MCP app refuses any scope parameter as an invalid scope.
  asana: NO_SCOPE_PARAMETER,
  zoom: [
    'user:read:user',
    'meeting:read:meeting',
    'meeting:read:list_meetings',
    'meeting:write:meeting',
    'cloud_recording:read:list_user_recordings',
  ],
  // A HubSpot MCP connector takes no scope parameter: the user grants access at install.
  hubspot: NO_SCOPE_PARAMETER,
  salesforce: [...OIDC_SCOPES, 'id', 'api', 'refresh_token'],
  calendly: SCOPE_REVIEW_PENDING,
  adobe: SCOPE_REVIEW_PENDING,
  shopify: ['read_products', 'read_orders', 'read_customers', 'read_inventory', 'write_products'],
  linkedin: [...OIDC_SCOPES, 'w_member_social'],
  twitter: ['tweet.read', 'tweet.write', 'users.read', OFFLINE_ACCESS_SCOPE],
  discord: ['identify', 'guilds', 'guilds.members.read'],
  'github-mcp': [OFFLINE_ACCESS_SCOPE],
  gitlab: [...OIDC_SCOPES, 'read_user', 'read_api', 'read_repository'],
  bitbucket: ['account', 'repository', 'pullrequest', 'issue'],
  pipedrive: ['base', 'deals:read', 'contacts:read', 'activities:read', 'users:read', 'search'],
  // The Figma MCP authorization server offers this one scope and no other.
  figma: ['mcp:connect'],
  canva: [
    'profile:read',
    'design:meta:read',
    'design:content:read',
    'design:content:write',
    'asset:read',
    'asset:write',
    'folder:read',
  ],
  quickbooks: [...OIDC_SCOPES, 'com.intuit.quickbooks.accounting'],
  xero: [
    ...OIDC_SCOPES,
    OFFLINE_ACCESS_SCOPE,
    'accounting.settings.read',
    'accounting.contacts.read',
    'accounting.transactions.read',
    'accounting.reports.read',
  ],
  paypal: ['openid', 'email', `${PAYPAL_SCOPE_PREFIX}reporting/search/read`],
  dropbox: [
    'account_info.read',
    'files.metadata.read',
    'files.content.read',
    'files.content.write',
  ],
  box: ['root_readonly', 'item_preview', 'item_download', 'item_upload'],
  docusign: ['signature', 'adm_store_unified_repo_read', 'aow_manage'],
  instagram: [
    'instagram_basic',
    'instagram_manage_insights',
    'instagram_content_publish',
    'pages_show_list',
  ],
  facebook: [
    'public_profile',
    'email',
    'pages_show_list',
    'pages_read_engagement',
    'pages_manage_posts',
  ],
  'epic-fhir': SMART_ON_FHIR_PATIENT_SCOPES,
  cerner: SMART_ON_FHIR_PATIENT_SCOPES,
  healthex: [...OIDC_SCOPES, OFFLINE_ACCESS_SCOPE, 'patient/*.read'],
  'bank-accounts': ['transactions'],
};

/**
 * The Google scope that lets the artifact export create a document in the
 * person's Drive, in the canonical form canonicalConnectorScope() returns. It
 * is the one write scope the google-drive ceiling admits.
 */
export const GOOGLE_DRIVE_FILE_CREATE_SCOPE = 'drive.file';

export const ONEDRIVE_APP_FOLDER_SCOPE = 'Files.ReadWrite.AppFolder';

/**
 * Scopes no enforced ceiling may ever admit, regardless of provider. One
 * place for what "broader than declared" means, read by both the ceiling
 * table test and `scripts/check-connector-scopes.mjs`.
 */
export const FORBIDDEN_CONNECTOR_OAUTH_SCOPES: readonly string[] = [
  'admin',
  'full',
  'default',
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/cloud-platform',
  'Files.ReadWrite.All',
  'Sites.FullControl.All',
  'Mail.ReadWrite',
];

/**
 * Google grants the OpenID `email` and `profile` scopes under these names and returns them so
 * in a token response, whichever spelling the request used. Read as the same permission, a
 * request for `email` is not a widening of a grant recorded as `userinfo.email`.
 */
const GOOGLE_OPENID_SCOPE_NAMES: Readonly<Record<string, string>> = {
  'userinfo.email': 'email',
  'userinfo.profile': 'profile',
};

/**
 * Strips the Google and Microsoft Graph URL prefixes so the same scope
 * described once (`gmail.readonly`, `User.Read`) matches both the bare and
 * fully-qualified forms `graph()` emits for every Graph scope.
 */
export function canonicalConnectorScope(scope: string): string {
  if (scope.startsWith(GOOGLE_SCOPE_PREFIX)) {
    const name = scope.slice(GOOGLE_SCOPE_PREFIX.length);
    return GOOGLE_OPENID_SCOPE_NAMES[name] ?? name;
  }
  if (scope.startsWith(MS_GRAPH_SCOPE_PREFIX)) return scope.slice(MS_GRAPH_SCOPE_PREFIX.length);
  return scope;
}

export function getConnectorScopeCeiling(connectorId: string): ConnectorScopeCeiling | null {
  return CONNECTOR_OAUTH_SCOPE_CEILINGS[connectorId] ?? null;
}

/**
 * Whether a connector signs in through a Google OAuth client: its ceiling admits a Google API
 * scope, which only Google's authorization server grants. Every such connector draws on the
 * one Google Cloud project the runbook sets up for them, so they share its user limits.
 */
export function connectorSignsInWithGoogle(connectorId: string): boolean {
  const ceiling = getConnectorScopeCeiling(connectorId);
  return Array.isArray(ceiling) && ceiling.some((scope) => scope.startsWith(GOOGLE_SCOPE_PREFIX));
}

export const GOOGLE_SIGN_IN_CONNECTOR_IDS: readonly string[] = Object.freeze(
  Object.keys(CONNECTOR_OAUTH_SCOPE_CEILINGS).filter(connectorSignsInWithGoogle),
);

/**
 * Which granted scopes let a connector tool run, for the released connectors whose grant can
 * be narrower than the tool list of their server. A requirement is a list of groups: every
 * group must be met, by any one scope in it. Scopes are in canonical form
 * (canonicalConnectorScope). The Google MCP servers publish no per-tool scopes, so each entry
 * follows the Google REST method the tool performs and the Authorization scopes section of
 * that method, read 2026-12-19, for example
 * https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.threads/modify
 * A tool with no entry is offered whatever was granted.
 */
export type ConnectorToolScopeRequirement = readonly (readonly string[])[];

const FULL_GMAIL = 'https://mail.google.com/';

const GMAIL_READ = ['gmail.readonly', 'gmail.modify', FULL_GMAIL];
const GMAIL_DRAFT_READ = ['gmail.readonly', 'gmail.compose', 'gmail.modify', FULL_GMAIL];
const GMAIL_COMPOSE = ['gmail.compose', 'gmail.modify', FULL_GMAIL];
const GMAIL_SEND = ['gmail.send', 'gmail.compose', 'gmail.modify', FULL_GMAIL];
const GMAIL_MODIFY = ['gmail.modify', FULL_GMAIL];
const GMAIL_LABELS = ['gmail.labels', 'gmail.modify', FULL_GMAIL];
const GMAIL_FILTERS_READ = ['gmail.readonly', 'gmail.settings.basic', 'gmail.modify', FULL_GMAIL];
const GMAIL_FILTERS_WRITE = ['gmail.settings.basic', FULL_GMAIL];

const DRIVE_READ = ['drive.readonly', 'drive', 'drive.file'];
const DRIVE_METADATA_READ = [...DRIVE_READ, 'drive.metadata.readonly', 'drive.metadata'];
const DRIVE_WRITE = ['drive.file', 'drive'];

const CALENDAR_READ = [
  'calendar.readonly',
  'calendar.events',
  'calendar.events.readonly',
  'calendar',
];
const CALENDAR_LIST_READ = [
  'calendar.calendarlist.readonly',
  'calendar.calendarlist',
  'calendar.readonly',
  'calendar',
];
const CALENDAR_WRITE = ['calendar.events', 'calendar'];

const one = (...anyOf: readonly string[][]): ConnectorToolScopeRequirement => anyOf;

const GMAIL_MODIFY_TOOLS = [
  'label_thread',
  'unlabel_thread',
  'apply_sensitive_thread_label',
  'trash_thread',
  'untrash_thread',
  'mark_thread_spam',
  'unmark_thread_spam',
  'label_message',
  'update_message_labels',
  'unlabel_message',
  'apply_sensitive_message_label',
  'trash_message',
  'untrash_message',
  'mark_message_spam',
  'unmark_message_spam',
];

const CONNECTOR_TOOL_SCOPE_REQUIREMENTS: Readonly<
  Record<string, Readonly<Record<string, ConnectorToolScopeRequirement>>>
> = {
  gmail: {
    search_threads: one(GMAIL_READ),
    get_thread: one(GMAIL_READ),
    get_message: one(GMAIL_READ),
    list_labels: one(['gmail.labels', ...GMAIL_READ]),
    list_drafts: one(GMAIL_DRAFT_READ),
    get_draft: one(GMAIL_DRAFT_READ),
    list_filters: one(GMAIL_FILTERS_READ),
    create_draft: one(GMAIL_COMPOSE),
    update_draft: one(GMAIL_COMPOSE),
    send_message: one(GMAIL_SEND),
    reply: one(GMAIL_READ, GMAIL_SEND),
    forward: one(GMAIL_MODIFY),
    ...Object.fromEntries(GMAIL_MODIFY_TOOLS.map((tool) => [tool, one(GMAIL_MODIFY)])),
    create_label: one(GMAIL_LABELS),
    update_label: one(GMAIL_LABELS),
    create_filter: one(GMAIL_FILTERS_WRITE),
    read_attachments: one(GMAIL_READ),
    create_draft_with_attachments: one(GMAIL_COMPOSE),
    send_draft: one(GMAIL_COMPOSE),
    send_composed_email: one(GMAIL_SEND),
  },
  'google-drive': {
    search_files: one(DRIVE_METADATA_READ),
    list_recent_files: one(DRIVE_METADATA_READ),
    get_file_metadata: one(DRIVE_METADATA_READ),
    get_file_permissions: one(DRIVE_METADATA_READ),
    list_file_revisions: one(DRIVE_METADATA_READ),
    list_shared_drives: one(DRIVE_METADATA_READ),
    get_shared_drive_metadata: one(DRIVE_METADATA_READ),
    read_file_content: one(DRIVE_READ),
    download_file_content: one(DRIVE_READ),
    create_file: one(DRIVE_WRITE),
    copy_file: one(DRIVE_WRITE),
    update_file: one(DRIVE_WRITE),
    upload_file_revision: one(DRIVE_WRITE),
    trash_file: one(DRIVE_WRITE),
    share_file: one(DRIVE_WRITE),
    add_comment_reply: one(DRIVE_WRITE),
    resolve_comment_thread: one(DRIVE_WRITE),
  },
  'google-calendar': {
    list_events: one(CALENDAR_READ),
    get_event: one(CALENDAR_READ),
    search_events: one(CALENDAR_READ),
    suggest_time: one(CALENDAR_READ),
    list_calendars: one(CALENDAR_LIST_READ),
    create_event: one(CALENDAR_WRITE),
    update_event: one(CALENDAR_WRITE),
    delete_event: one(CALENDAR_WRITE),
    respond_to_event: one(CALENDAR_WRITE),
  },
  'google-contacts': {
    search_contacts: one(['contacts.readonly', 'contacts']),
    search_directory_people: one(['directory.readonly']),
    get_user_profile: one(['userinfo.profile', 'profile']),
  },
};

export function getConnectorToolScopeRequirement(
  connectorId: string,
  toolName: string,
): ConnectorToolScopeRequirement | null {
  return CONNECTOR_TOOL_SCOPE_REQUIREMENTS[connectorId]?.[toolName] ?? null;
}

export function connectorToolsWithScopeRequirements(connectorId: string): string[] {
  return Object.keys(CONNECTOR_TOOL_SCOPE_REQUIREMENTS[connectorId] ?? {});
}

export type ScopeAccessClass = 'read' | 'write';

export interface ScopeDescription {
  readonly sentence: string;
  readonly access: ScopeAccessClass;
}

export interface ScopeDescriptionEntry extends ScopeDescription {
  readonly scope: string;
}

export type ConnectorScopeDescriptions =
  | { readonly status: 'known'; readonly entries: readonly ScopeDescriptionEntry[] }
  | { readonly status: 'pending' }
  | { readonly status: 'none' };

const READ: ScopeAccessClass = 'read';
const WRITE: ScopeAccessClass = 'write';

const SCOPE_DESCRIPTIONS: Readonly<Record<string, ScopeDescription>> = {
  openid: { sentence: 'Confirms your identity when you sign in.', access: READ },
  profile: { sentence: 'Reads your name and public profile info.', access: READ },
  email: { sentence: 'Reads your email address.', access: READ },
  'userinfo.email': { sentence: 'Reads your email address.', access: READ },
  'userinfo.profile': { sentence: 'Reads your name and public profile info.', access: READ },
  offline_access: {
    sentence: 'Keeps you signed in so this connection does not require logging in again.',
    access: READ,
  },

  'gmail.readonly': { sentence: 'Reads your Gmail messages and attachments.', access: READ },
  'gmail.compose': {
    sentence: 'Creates and edits drafts in your Gmail account and can send them.',
    access: WRITE,
  },

  'calendar.readonly': { sentence: 'Reads your calendar events.', access: READ },
  'calendar.calendarlist.readonly': {
    sentence: 'Reads the list of Google calendars you subscribe to.',
    access: READ,
  },
  'calendar.events': {
    sentence: 'Reads, creates, edits and deletes events on your Google calendars.',
    access: WRITE,
  },

  'drive.file': {
    sentence: 'Reads and writes files this app created or you opened with it.',
    access: WRITE,
  },
  'drive.readonly': {
    sentence: 'Searches and reads the files in your Drive.',
    access: READ,
  },
  'drive.metadata.readonly': {
    sentence: 'Reads file names and metadata across your Drive.',
    access: READ,
  },

  'contacts.readonly': { sentence: 'Reads your Google contacts.', access: READ },
  'directory.readonly': {
    sentence: "Reads people's profiles in your organization's directory.",
    access: READ,
  },

  'spreadsheets.readonly': { sentence: 'Reads the contents of your spreadsheets.', access: READ },
  spreadsheets: { sentence: 'Reads and edits your spreadsheets.', access: WRITE },

  'analytics.readonly': { sentence: 'Reads your Analytics reports.', access: READ },

  'youtube.readonly': { sentence: 'Reads your channel and video data.', access: READ },
  'yt-analytics.readonly': { sentence: 'Reads your YouTube Analytics reports.', access: READ },

  'bigquery.readonly': {
    sentence: 'Runs read-only queries and lists your BigQuery datasets.',
    access: READ,
  },
  'devstorage.read_only': {
    sentence: 'Reads objects in your Cloud Storage buckets.',
    access: READ,
  },

  'cloud-platform.read-only': {
    sentence: 'Reads your Google Cloud project resources.',
    access: READ,
  },

  'User.Read': { sentence: 'Reads your basic Microsoft profile.', access: READ },
  'Mail.Read': { sentence: 'Reads your Outlook mail.', access: READ },
  'Mail.Send': { sentence: 'Sends mail from your Outlook account.', access: WRITE },
  'Calendars.Read': { sentence: 'Reads your Outlook calendar.', access: READ },
  'Calendars.ReadWrite': {
    sentence: 'Creates events on your Outlook calendar and invites the people you name.',
    access: WRITE,
  },
  'Files.Read': { sentence: 'Reads your OneDrive files.', access: READ },
  'Files.ReadWrite.AppFolder': {
    sentence: "Reads and writes files inside this app's own OneDrive folder.",
    access: WRITE,
  },
  'Team.ReadBasic.All': { sentence: 'Lists the Microsoft Teams you belong to.', access: READ },
  'Channel.ReadBasic.All': { sentence: 'Lists the channels in your Teams.', access: READ },
  'Chat.Read': { sentence: 'Reads your Teams chat messages.', access: READ },
  'Sites.Read.All': { sentence: 'Reads SharePoint site content you can access.', access: READ },

  'https://mcp.svc.cloud.microsoft/admin/MCP.Server.Access': {
    sentence:
      'Lets the assistant use the Microsoft Entra admin tools, within the directory permissions your administrator consented to and your own roles.',
    access: WRITE,
  },
  'https://mcp.svc.cloud.microsoft/admin/User.Read': {
    sentence: 'Signs you in and reads your basic Microsoft profile.',
    access: READ,
  },

  'https://management.azure.com/user_impersonation': {
    sentence: "Manages Azure resources on your behalf, using your account's role permissions.",
    access: WRITE,
  },

  'channels:read': { sentence: 'Lists the public channels in your workspace.', access: READ },
  'channels:history': { sentence: 'Reads messages in public channels.', access: READ },
  'groups:read': { sentence: 'Lists the private channels you belong to.', access: READ },
  'chat:write': { sentence: 'Posts messages as you.', access: WRITE },
  'users:read': { sentence: 'Lists the members of your workspace.', access: READ },
  'users:read.email': { sentence: "Reads workspace members' email addresses.", access: READ },
  'team:read': { sentence: 'Reads basic information about your workspace.', access: READ },
  'files:read': { sentence: 'Reads files you have access to.', access: READ },
  'search:read.public': { sentence: 'Searches messages in public channels.', access: READ },
  'search:read.private': {
    sentence: 'Searches messages in private channels you belong to.',
    access: READ,
  },
  'search:read.im': { sentence: 'Searches your direct messages.', access: READ },
  'search:read.mpim': { sentence: 'Searches your group direct messages.', access: READ },
  'search:read.files': { sentence: 'Searches files shared in your workspace.', access: READ },
  'search:read.users': { sentence: 'Searches the people in your workspace.', access: READ },
  'groups:history': {
    sentence: 'Reads messages in private channels you belong to.',
    access: READ,
  },
  'im:history': { sentence: 'Reads your direct messages.', access: READ },
  'mpim:history': { sentence: 'Reads your group direct messages.', access: READ },
  'im:read': { sentence: 'Lists your direct message conversations.', access: READ },
  'mpim:read': { sentence: 'Lists your group direct message conversations.', access: READ },

  read: { sentence: 'Reads issues, projects, and comments in your workspace.', access: READ },
  write: { sentence: 'Creates and edits issues and projects in your workspace.', access: WRITE },
  'issues:create': { sentence: 'Creates new issues.', access: WRITE },
  'comments:create': { sentence: 'Posts comments on issues.', access: WRITE },
  'app:assignable': { sentence: 'Lets issues be assigned to this app.', access: WRITE },
  'app:mentionable': { sentence: 'Lets this app be @mentioned in comments.', access: WRITE },

  'read:me': { sentence: 'Reads your account profile.', access: READ },
  'read:account': {
    sentence: 'Reads your account details and the sites it can reach.',
    access: READ,
  },
  'read:jira:agent-interface': { sentence: 'Reads issues, projects, and boards.', access: READ },
  'write:jira:agent-interface': { sentence: 'Creates and edits issues.', access: WRITE },
  'search:jira:agent-interface': { sentence: 'Searches issues with JQL.', access: READ },

  'read:confluence:agent-interface': {
    sentence: 'Reads spaces, pages, and comments.',
    access: READ,
  },
  'write:confluence:agent-interface': { sentence: 'Creates and edits pages.', access: WRITE },
  'search:confluence:agent-interface': { sentence: 'Searches pages with CQL.', access: READ },

  'tasks:read': { sentence: 'Reads tasks in your workspace.', access: READ },
  'tasks:write': { sentence: 'Creates and edits tasks.', access: WRITE },
  'projects:read': { sentence: 'Reads projects and their details.', access: READ },
  'sections:read': { sentence: 'Reads the sections within a project.', access: READ },
  'stories:read': { sentence: 'Reads comments and activity on tasks.', access: READ },
  'stories:write': { sentence: 'Posts comments on tasks.', access: WRITE },
  'teams:read': { sentence: 'Reads the teams in your workspace.', access: READ },
  'workspaces:read': { sentence: 'Reads the workspaces you belong to.', access: READ },

  'user:read:user': { sentence: 'Reads your Zoom profile.', access: READ },
  'meeting:read:meeting': { sentence: 'Reads details of your meetings.', access: READ },
  'meeting:read:list_meetings': { sentence: 'Lists your scheduled meetings.', access: READ },
  'meeting:write:meeting': { sentence: 'Creates and edits meetings.', access: WRITE },
  'cloud_recording:read:list_user_recordings': {
    sentence: 'Lists your cloud recordings.',
    access: READ,
  },

  oauth: {
    sentence: 'Establishes the connection your account authorized.',
    access: READ,
  },
  'crm.objects.contacts.read': { sentence: 'Reads CRM contact records.', access: READ },
  'crm.objects.contacts.write': {
    sentence: 'Creates and edits CRM contact records.',
    access: WRITE,
  },
  'crm.objects.companies.read': { sentence: 'Reads CRM company records.', access: READ },
  'crm.objects.deals.read': { sentence: 'Reads CRM deal records.', access: READ },
  'crm.objects.deals.write': { sentence: 'Creates and edits CRM deal records.', access: WRITE },

  id: { sentence: 'Reads your identity URL.', access: READ },
  api: { sentence: 'Reads and edits records through the REST API.', access: WRITE },
  refresh_token: {
    sentence: 'Keeps the connection active without repeating the login.',
    access: READ,
  },

  read_products: { sentence: 'Reads your product catalog.', access: READ },
  read_orders: { sentence: 'Reads your orders.', access: READ },
  read_customers: { sentence: 'Reads your customer records.', access: READ },
  read_inventory: { sentence: 'Reads your inventory levels.', access: READ },
  write_products: { sentence: 'Creates and edits products.', access: WRITE },

  w_member_social: { sentence: 'Posts on your behalf.', access: WRITE },

  'tweet.read': { sentence: 'Reads posts.', access: READ },
  'tweet.write': { sentence: 'Creates and deletes posts as you.', access: WRITE },
  'users.read': { sentence: 'Reads public profile information.', access: READ },

  identify: { sentence: 'Reads your username and avatar.', access: READ },
  guilds: { sentence: 'Lists the servers you belong to.', access: READ },
  'guilds.members.read': { sentence: 'Reads member lists in your servers.', access: READ },

  read_user: { sentence: 'Reads your profile.', access: READ },
  read_api: {
    sentence: 'Reads project, issue, and merge request data through the API.',
    access: READ,
  },
  read_repository: { sentence: 'Reads repository contents.', access: READ },

  account: { sentence: 'Reads your account profile.', access: READ },
  repository: { sentence: 'Reads repositories you can access.', access: READ },
  pullrequest: { sentence: 'Reads pull requests.', access: READ },
  issue: { sentence: 'Reads issues.', access: READ },

  base: { sentence: 'Reads your account and user info.', access: READ },
  'deals:read': { sentence: 'Reads deals in your pipeline.', access: READ },
  'contacts:read': { sentence: 'Reads your contacts.', access: READ },
  'activities:read': { sentence: 'Reads scheduled activities.', access: READ },
  search: { sentence: 'Searches across your data.', access: READ },

  'current_user:read': { sentence: 'Reads your profile.', access: READ },
  'file_comments:write': { sentence: 'Posts comments on files.', access: WRITE },
  'mcp:connect': {
    sentence: 'Lets the assistant use every Figma MCP tool with your Figma account.',
    access: WRITE,
  },
  'file_dev_resources:read': {
    sentence: 'Reads developer resources attached to files.',
    access: READ,
  },

  'profile:read': { sentence: 'Reads your profile.', access: READ },
  'design:meta:read': { sentence: 'Reads design titles and metadata.', access: READ },
  'design:content:read': { sentence: 'Reads the content of your designs.', access: READ },
  'design:content:write': { sentence: 'Creates and edits designs.', access: WRITE },
  'asset:read': { sentence: 'Reads assets in your account.', access: READ },
  'asset:write': { sentence: 'Uploads and edits assets.', access: WRITE },
  'folder:read': { sentence: 'Reads the folders in your account.', access: READ },

  'com.intuit.quickbooks.accounting': {
    sentence: 'Reads and edits your accounting data, including invoices and transactions.',
    access: WRITE,
  },

  'accounting.settings.read': { sentence: 'Reads your organization settings.', access: READ },
  'accounting.contacts.read': { sentence: 'Reads your contacts.', access: READ },
  'accounting.transactions.read': { sentence: 'Reads your transactions.', access: READ },
  'accounting.reports.read': { sentence: 'Reads your financial reports.', access: READ },

  'https://uri.paypal.com/services/reporting/search/read': {
    sentence: 'Searches your transaction history.',
    access: READ,
  },

  'account_info.read': { sentence: 'Reads your account info.', access: READ },
  'files.metadata.read': { sentence: 'Reads file and folder names and metadata.', access: READ },
  'files.content.read': { sentence: 'Reads the content of your files.', access: READ },
  'files.content.write': { sentence: 'Creates and edits file content.', access: WRITE },

  mcp: {
    sentence: "Lets the assistant use this service's MCP tools with your account.",
    access: WRITE,
  },
  operator: {
    sentence: 'Sends messages to Fin Operator and applies the changes it proposes.',
    access: WRITE,
  },

  root_readonly: { sentence: 'Reads files and folders you can access.', access: READ },
  item_preview: { sentence: 'Generates previews of your files.', access: READ },
  item_download: { sentence: 'Downloads your files.', access: READ },
  item_upload: { sentence: 'Uploads new files.', access: WRITE },

  signature: {
    sentence:
      'Creates, sends and updates envelopes for signature, and reads your envelopes, templates, recipients and account.',
    access: WRITE,
  },
  adm_store_unified_repo_read: {
    sentence: 'Reads your agreements and their details in Docusign Navigator.',
    access: READ,
  },
  aow_manage: {
    sentence: 'Lists, starts, pauses, resumes and cancels your Docusign Maestro workflows.',
    access: WRITE,
  },

  instagram_basic: { sentence: 'Reads your profile and media.', access: READ },
  instagram_manage_insights: {
    sentence: 'Reads engagement and audience insights.',
    access: READ,
  },
  instagram_content_publish: { sentence: 'Publishes content to your account.', access: WRITE },

  public_profile: { sentence: 'Reads your public profile info.', access: READ },
  pages_show_list: { sentence: 'Lists the Pages you manage.', access: READ },
  pages_read_engagement: { sentence: 'Reads engagement data on your Pages.', access: READ },
  pages_manage_posts: { sentence: 'Creates and edits posts on your Pages.', access: WRITE },

  fhirUser: { sentence: 'Identifies you as the authenticated clinical user.', access: READ },
  'launch/patient': {
    sentence: 'Establishes which patient record the session applies to.',
    access: READ,
  },
  'patient/Patient.read': { sentence: "Reads the patient's demographic record.", access: READ },
  'patient/Observation.read': {
    sentence: "Reads the patient's clinical observations, such as vitals and labs.",
    access: READ,
  },
  'patient/Condition.read': { sentence: "Reads the patient's diagnosed conditions.", access: READ },
  'patient/MedicationRequest.read': {
    sentence: "Reads the patient's prescribed medications.",
    access: READ,
  },
  'patient/AllergyIntolerance.read': {
    sentence: "Reads the patient's recorded allergies.",
    access: READ,
  },
  'patient/DocumentReference.read': {
    sentence: "Reads references to the patient's clinical documents.",
    access: READ,
  },
  'patient/*.read': {
    sentence: 'Reads your own health records, without changing them.',
    access: READ,
  },
  transactions: {
    sentence:
      'Reads the balances and transactions of the bank accounts you link, without moving money.',
    access: READ,
  },
};

export function describeConnectorScope(scope: string): ScopeDescription | null {
  return SCOPE_DESCRIPTIONS[canonicalConnectorScope(scope)] ?? null;
}

/**
 * A provider often accepts one permission under two spellings (`email` and
 * `userinfo.email`, `Mail.Read` and its Graph URL). They read the same to a
 * person, so a list carries each one once, under the spelling met first.
 */
function describeScopesOnce(
  scopes: readonly string[],
): { scope: string; sentence: string; access: 'read' | 'write' }[] {
  const listed = new Set<string>();
  return scopes.flatMap((scope) => {
    const description = describeConnectorScope(scope) ?? undescribedScope(scope);
    const key = `${description.access}:${description.sentence}`;
    if (listed.has(key)) return [];
    listed.add(key);
    return [{ scope, ...description }];
  });
}

export function describeGrantedConnectorScopes(
  scopes: readonly string[],
): { scope: string; sentence: string; access: 'read' | 'write' }[] {
  return describeScopesOnce(scopes);
}

const READ_ONLY_SCOPE_WORDS = new Set(['read', 'readonly', 'list', 'get', 'view', 'search']);
const CHANGING_SCOPE_WORDS = new Set([
  'write',
  'create',
  'edit',
  'update',
  'delete',
  'manage',
  'admin',
  'send',
  'publish',
  'modify',
  'full',
  'execute',
]);

/**
 * Whether a scope's own name marks it read-only, as vendors spell it (`data.records:read`,
 * `user:read`, `metrics_read`, `read:all`). Any word that changes things wins over a read word.
 */
function scopeNameIsReadOnly(scope: string): boolean {
  const words = scope
    .toLowerCase()
    .split(/[^a-z]+/u)
    .filter(Boolean);
  if (words.some((word) => CHANGING_SCOPE_WORDS.has(word))) return false;
  return words.some((word) => READ_ONLY_SCOPE_WORDS.has(word));
}

/**
 * An undescribed scope names itself. It counts as read only when its own name says so and
 * names nothing that changes things; otherwise it counts as write. A reader cannot weigh
 * "this permission has not been described yet"; the raw scope is at least something they can
 * look up at the provider.
 */
function undescribedScope(scope: string): ScopeDescription {
  if (scopeNameIsReadOnly(scope)) {
    return {
      sentence: `Grants the permission the provider calls "${scope}", which its name marks as read-only.`,
      access: READ,
    };
  }
  return {
    sentence: `Grants the permission the provider calls "${scope}". It has no plain-language description here yet, so treat it as able to change things.`,
    access: WRITE,
  };
}

export function getConnectorScopeDescriptions(connectorId: string): ConnectorScopeDescriptions {
  const ceiling = getConnectorScopeCeiling(connectorId);
  if (ceiling === null) return { status: 'none' };
  if (ceiling === SCOPE_REVIEW_PENDING) return { status: 'pending' };
  return { status: 'known', entries: describeScopesOnce(ceiling) };
}

export interface ConnectorScopeSummary {
  readonly readCount: number;
  readonly writeCount: number;
  readonly sentence: string;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * The one line a reader needs before the list: how much of this is reading and
 * how much of it can change their account.
 */
export function summarizeConnectorScopes(connectorId: string): ConnectorScopeSummary | null {
  const descriptions = getConnectorScopeDescriptions(connectorId);
  if (descriptions.status !== 'known' || descriptions.entries.length === 0) return null;
  const readCount = descriptions.entries.filter((entry) => entry.access === READ).length;
  const writeCount = descriptions.entries.length - readCount;
  const sentence =
    writeCount === 0
      ? `Read-only: ${plural(readCount, 'permission')}, none of which can change anything in your account.`
      : `${plural(readCount, 'read permission')} and ${plural(writeCount, 'permission')} that can change things in your account. Nothing outside this list is granted.`;
  return { readCount, writeCount, sentence };
}

/**
 * Scopes every authorization for these connectors carries, whatever the operator's descriptor
 * lists, so the token response includes an ID token whose email claim names the connected
 * account. A person with two Google accounts can then tell which mailbox, Drive or calendar a
 * connector reads. They grant no access to the person's data. A connector whose tool reads the
 * person's own profile lists that scope in its descriptor; this rule never adds it.
 */
const CONNECTOR_ACCOUNT_IDENTITY_SCOPES: Readonly<Record<string, readonly string[]>> = {
  gmail: GOOGLE_ACCOUNT_LABEL_SCOPES,
  'google-calendar': GOOGLE_ACCOUNT_LABEL_SCOPES,
  'google-drive': GOOGLE_ACCOUNT_LABEL_SCOPES,
  'google-contacts': GOOGLE_ACCOUNT_LABEL_SCOPES,
  'google-sheets': GOOGLE_ACCOUNT_LABEL_SCOPES,
  'google-analytics': GOOGLE_ACCOUNT_LABEL_SCOPES,
  youtube: GOOGLE_ACCOUNT_LABEL_SCOPES,
  bigquery: GOOGLE_ACCOUNT_LABEL_SCOPES,
  gcp: GOOGLE_ACCOUNT_LABEL_SCOPES,
};

/**
 * The identity scopes a connector's authorization request always carries, limited to its
 * ceiling so this rule can never ask for more than the ceiling admits.
 */
export function getConnectorAccountIdentityScopes(connectorId: string): readonly string[] {
  const identity = CONNECTOR_ACCOUNT_IDENTITY_SCOPES[connectorId];
  const ceiling = getConnectorScopeCeiling(connectorId);
  if (!identity || !Array.isArray(ceiling)) return [];
  const permitted = new Set(ceiling);
  return identity.filter((scope) => permitted.has(scope));
}
