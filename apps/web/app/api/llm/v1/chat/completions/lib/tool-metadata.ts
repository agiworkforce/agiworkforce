/**
 * @file Server-owned tool metadata model.
 *
 * Destructiveness is declared, not guessed from the tool name: a substring
 * guess (`delete`, `write`, `create`, `update`, `remove`) classifies
 * `send_email`, `post_message`, `post_issue_comment`, `share_document`,
 * `publish`, `deploy`, `revoke` and `invite` as non-destructive, and a
 * published comment cannot be un-published. Every tool the platform ships
 * declares four properties:
 *
 *   - `actionClass`, what the call DOES:
 *       'read'           observes state, changes nothing
 *       'write'          creates or mutates state inside our trust boundary
 *       'delete'         destroys state
 *       'execute'        runs caller-supplied code
 *       'external_send'  emits something into a third-party system where other
 *                        people can see it (comments, reviews, messages, mail)
 *   - `reversible`, whether the caller can undo the effect from inside the
 *                      product afterwards. A sandbox folder is reversible; a
 *                      posted GitHub comment is not (it fires notifications and
 *                      may be mirrored to email before any deletion).
 *   - `acceptsUntrustedContent`, whether the tool RETURNS content authored by
 *                      someone other than the user (web pages, search results,
 *                      pull-request diffs). Such content lands in the model
 *                      context and is a prompt-injection carrier.
 *   - `createsEgressPath`, whether calling the tool can move bytes out of the
 *                      trust boundary in an attacker-influenceable way (a URL,
 *                      a query string, a comment body, arbitrary sandbox
 *                      network access).
 *
 * NOT `server-only`: this is a pure lookup table with no I/O, imported by the
 * agentic tool loop AND by `/api/connectors/permissions` (which derives the
 * persisted `destructive` column from it instead of trusting
 * a client-supplied boolean the live web client never even sends).
 */

import { deviceStepCapability, isDeviceStepTool } from '@agiworkforce/local-runtime-contract';
import {
  TOOL_APPROVAL_RISK_TIERS,
  replayedResultCountsAsOutsideContent,
} from '@agiworkforce/cloud-contracts';
import { CONNECTOR_RECONNECT_TOOL_NAME, parseQualifiedToolName } from '@/lib/mcp-tool-executor';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import {
  getConnectorExecutionChannel,
  type ConnectorExecutionChannel,
} from '@/lib/connectors/catalog';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import { TOOL_DIRECTORY_TOOL_NAME } from './tool-schema-state';
import {
  isBrowserCommand,
  isDestructiveTool,
  isParallelSafeTool as isParallelSafeContractTool,
  type ToolActionClass as ContractToolActionClass,
  type ToolDefinition,
  type ToolRetrySafety,
} from '@agiworkforce/types';

export type ToolActionClass = ContractToolActionClass;

/**
 * How much a single call can cost the user if it is wrong. Derived from the
 * four declared properties unless a tool names its own tier, which is what
 * `external_delivery: 'send'` on money and mail needs.
 */
export const TOOL_RISK_TIERS = TOOL_APPROVAL_RISK_TIERS;
export type ToolRiskTier = (typeof TOOL_RISK_TIERS)[number];

export type ToolExternalDelivery = 'draft' | 'send';

export interface ToolMetadata {
  actionClass: ToolActionClass;
  reversible: boolean;
  acceptsUntrustedContent: boolean;
  createsEgressPath: boolean;
  declared: boolean;
  /** Overrides the derived tier. Only ever raises it. */
  riskTier?: ToolRiskTier;
  /**
   * Whether repeating the call repeats the effect. `at_most_once` is the
   * payment case: a retry after an unknown outcome can charge twice.
   */
  retrySafety?: ToolRetrySafety;
  /**
   * For a tool that puts something in front of another person: `draft` leaves
   * it for the user to send, `send` delivers it on the call.
   */
  externalDelivery?: ToolExternalDelivery;
  /**
   * Runs without asking under the read-only policy even though it reaches the
   * public internet or the sandbox: web search, place search, page fetch and sandboxed code
   * are the leaders' automatic tools (D-2026-09-15-01). Never set on a tool
   * that can write, send, buy, change credentials or touch the user's machine.
   */
  autoInReadOnlyMode?: boolean;
  /**
   * Its whole effect is a question shown to the person who would be asked. It runs under every
   * policy: a permission to be asked is a second question about the first. A saved deny still holds.
   */
  asksThePerson?: boolean;
  /**
   * Writes nothing outside the chat's own sandbox workspace. Attachments and
   * stored files arrive there as copies and a changed file comes back as a
   * new download, so the person's stored data is never touched; `autonomous`
   * runs it without asking. Egress is a separate leg (`createsEgressPath`).
   * Never set on a delete, a send, or a tool that reaches the user's machine
   * or a connector.
   */
  workspaceOnly?: boolean;
  /**
   * Reads what only the user can see: files, screen or signed-in pages on
   * their own machine. It makes the lethal-trifecta check count the tool as a
   * sensitive source even though it is a platform tool.
   */
  readsPrivateData?: boolean;
  /**
   * Reads a page at the `url` argument. The target is something the model can
   * build itself, so the injection check treats a URL the conversation has not
   * already shown as an outward send.
   */
  fetchesUrl?: boolean;
  /**
   * Stores text the model wrote where a later chat or an unattended run reads
   * it as the person's own: a memory, a scheduled task's prompt. Injected text
   * planted there outlives the turn, so the injection check asks for it once
   * outside content or an event is in the run, with or without a send.
   */
  persistsModelText?: boolean;
}

export const PLATFORM_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  [TOOL_DIRECTORY_TOOL_NAME]: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  agi_reconnect: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  web_search: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
    autoInReadOnlyMode: true,
  },
  browser_list_tabs: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  search_maps: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  search_images: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
    autoInReadOnlyMode: true,
  },
  show_translation: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  world_time: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  convert_currency: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  create_quiz: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  get_stock_quote: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  get_weather: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  search_places: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
    autoInReadOnlyMode: true,
  },
  ask_clarifying_questions: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
    asksThePerson: true,
  },
  plan_itinerary: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  compare_products: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  render_answer_ui: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  url_fetch: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
    autoInReadOnlyMode: true,
    fetchesUrl: true,
  },
  execute_code: {
    actionClass: 'execute',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
    autoInReadOnlyMode: true,
    workspaceOnly: true,
  },
  // Code Mode: sandboxed JavaScript whose only tool calls are connector reads,
  // each sent back through the gate. What it returns can carry connector text.
  run_tool_script: {
    actionClass: 'execute',
    reversible: false,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
    autoInReadOnlyMode: true,
  },
  run_command: {
    actionClass: 'execute',
    reversible: false,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
  },
  write_file: {
    actionClass: 'write',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
    workspaceOnly: true,
  },
  delete_file: {
    actionClass: 'delete',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  create_folder: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
    workspaceOnly: true,
  },
  list_files: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  render_pages: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  read_file: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  edit_file: {
    actionClass: 'write',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
    workspaceOnly: true,
  },
  create_office_file: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  generate_image: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
    retrySafety: 'idempotent',
  },
  edit_image: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
    retrySafety: 'idempotent',
  },
  skill: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  read_tool_result: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  save_memory: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    persistsModelText: true,
    declared: true,
  },
  search_memory: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  forget_memory: {
    actionClass: 'delete',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  search_files: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    readsPrivateData: true,
    declared: true,
  },
  open_file: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    readsPrivateData: true,
    declared: true,
  },
  create_schedule: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    persistsModelText: true,
    declared: true,
  },
  draft_plugin: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  agi_work: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  device_read_file: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_list_folder: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_find_files: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_search_text: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_calendar_events: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_calendar_availability: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_calendar_create_event: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  device_reminder_create: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  device_write_file: {
    actionClass: 'write',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  device_edit_file: {
    actionClass: 'write',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  device_run_command: {
    actionClass: 'execute',
    reversible: false,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
  },
  device_start_command: {
    actionClass: 'execute',
    reversible: false,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
  },
  device_command_output: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  device_command_stop: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  device_screenshot: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_zoom: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  // A step that acts on the screen answers with the title of the window in
  // front, which a web page or a document wrote.
  device_move: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  device_scroll: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  device_wait: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  device_open_app: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  device_click: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
  },
  device_drag: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
  },
  device_type: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
  },
  device_key: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: true,
    createsEgressPath: true,
    declared: true,
  },
  device_browser_read_page: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_browser_screenshot: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_browser_console: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_browser_network: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  device_browser_navigate: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
  device_browser_click: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
  device_browser_type: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
  device_browser_download: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
  browser_read_page: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  browser_screenshot: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  browser_console: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  browser_network: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  browser_navigate: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },

  browser_open_tab: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
  browser_click: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
  browser_type: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
  browser_download: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
  browser_find: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
    readsPrivateData: true,
  },
  browser_fill_form: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
  browser_history: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
  browser_stop: {
    actionClass: 'write',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
});

const GITHUB_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  get_pull_request_diff: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  post_issue_comment: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
    externalDelivery: 'send',
    retrySafety: 'at_most_once',
  },
  post_pull_request_review: {
    actionClass: 'external_send',
    reversible: false,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
    externalDelivery: 'send',
    retrySafety: 'at_most_once',
  },
});

// Reads of released connectors, each classified from the vendor's own
// documented tool list (read 2026-12-20); a tool the documentation does not
// settle as read-only stays undeclared. Their results are other people's
// pages and issues, so they carry outside content.
const DOCUMENTED_CONNECTOR_READ: ToolMetadata = Object.freeze({
  actionClass: 'read',
  reversible: true,
  acceptsUntrustedContent: true,
  createsEgressPath: false,
  declared: true,
});

// A documented read that also opens items outside the connector's own
// workspace by an id or URL the model passes, where the documentation does not
// say which targets it refuses. It keeps the egress leg, so the read-only level
// asks for it, and it fetches by an address the model builds, so under every
// level, autonomous included, it asks once outside content and a private source
// are in the run. Its address argument is not `url`, so the gate never finds it
// among the addresses the conversation showed.
const DOCUMENTED_CONNECTOR_READ_REACHING_OTHER_SOURCES: ToolMetadata = Object.freeze({
  ...DOCUMENTED_CONNECTOR_READ,
  createsEgressPath: true,
  fetchesUrl: true,
});

// developers.notion.com/guides/mcp/tools-search-reference: notion-search
// "Searches Notion pages and databases, or looks up a workspace user" (on a
// workspace-owned connection with AI search it searches connected sources too);
// notion-fetch "Retrieves content from a Notion page, database, data source, or
// saved database view by its URL or ID", and also opens connected-source
// results (Slack, Google Drive, GitHub, Jira, Gmail and others) "by their id or
// url" through the person's own connection to that source. The page does not
// say whether a URL that no search returned is refused, so notion-fetch keeps
// the egress leg. notion-ai-search (no statement on changes), notion-list-agents
// (not documented under that name) and the writing tools stay undeclared.
const NOTION_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  'notion-search': DOCUMENTED_CONNECTOR_READ,
  'notion-fetch': DOCUMENTED_CONNECTOR_READ_REACHING_OTHER_SOURCES,
});

// support.atlassian.com/atlassian-ai-gateway/docs/supported-tools (read
// 2026-12-20): getJiraIssue (read_jira group, scope read:jira:agent-interface,
// "Get a Jira work item by ID or key") and searchJiraIssuesUsingJql (search_jira
// group, scope search:jira:agent-interface, "Search Jira work items using JQL").
// The page groups tools by intent (read_, search_, write_, delete_, manage_).
const JIRA_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  getJiraIssue: DOCUMENTED_CONNECTOR_READ,
  searchJiraIssuesUsingJql: DOCUMENTED_CONNECTOR_READ,
});

// The same page: getConfluenceContent (read_confluence group, scope
// read:confluence:agent-interface, "Read any Confluence content") and
// searchConfluence (search_confluence group, scope
// search:confluence:agent-interface, "Search Confluence content with CQL").
// read_confluence and search_confluence are the page's group names, not tools,
// so they are not declared.
const CONFLUENCE_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  getConfluenceContent: DOCUMENTED_CONNECTOR_READ,
  searchConfluence: DOCUMENTED_CONNECTOR_READ,
});

const GMAIL_READ_METADATA: ToolMetadata = Object.freeze({
  actionClass: 'read',
  reversible: true,
  acceptsUntrustedContent: true,
  createsEgressPath: false,
  declared: true,
  retrySafety: 'idempotent',
});

const GMAIL_DRAFT_METADATA: ToolMetadata = Object.freeze({
  actionClass: 'write',
  reversible: false,
  acceptsUntrustedContent: true,
  createsEgressPath: true,
  declared: true,
  externalDelivery: 'draft',
  retrySafety: 'at_most_once',
});

const GOOGLE_SEND_METADATA: ToolMetadata = Object.freeze({
  actionClass: 'external_send',
  reversible: false,
  acceptsUntrustedContent: false,
  createsEgressPath: true,
  declared: true,
  externalDelivery: 'send',
  retrySafety: 'at_most_once',
});

/*
 * Google's Gmail server names the tools; the names here were read from its
 * tools/list. Its `send_message`, `reply` and `forward` deliver on the call, so
 * they carry the send posture. Label, filter, trash and spam tools stay
 * undeclared and ask.
 */
const GMAIL_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  search_threads: GMAIL_READ_METADATA,
  get_thread: GMAIL_READ_METADATA,
  get_message: GMAIL_READ_METADATA,
  list_drafts: GMAIL_READ_METADATA,
  get_draft: GMAIL_READ_METADATA,
  list_labels: GMAIL_READ_METADATA,
  list_filters: GMAIL_READ_METADATA,
  create_draft: GMAIL_DRAFT_METADATA,
  update_draft: GMAIL_DRAFT_METADATA,
  send_message: GOOGLE_SEND_METADATA,
  reply: GOOGLE_SEND_METADATA,
  forward: GOOGLE_SEND_METADATA,
  send_draft: GOOGLE_SEND_METADATA,
  send_composed_email: GOOGLE_SEND_METADATA,
  read_attachments: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  create_draft_with_attachments: {
    actionClass: 'write',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: true,
    declared: true,
  },
});

const GOOGLE_WORKSPACE_READ_METADATA: ToolMetadata = Object.freeze({
  actionClass: 'read',
  reversible: true,
  acceptsUntrustedContent: true,
  createsEgressPath: false,
  declared: true,
  retrySafety: 'idempotent',
});

/*
 * Drive's writes (create, copy, update, share, trash, comments, request
 * access) stay undeclared, so each one asks.
 */
const GOOGLE_DRIVE_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  search_files: GOOGLE_WORKSPACE_READ_METADATA,
  list_recent_files: GOOGLE_WORKSPACE_READ_METADATA,
  read_file_content: GOOGLE_WORKSPACE_READ_METADATA,
  download_file_content: GOOGLE_WORKSPACE_READ_METADATA,
  get_file_metadata: GOOGLE_WORKSPACE_READ_METADATA,
  get_file_permissions: GOOGLE_WORKSPACE_READ_METADATA,
  list_file_revisions: GOOGLE_WORKSPACE_READ_METADATA,
  list_shared_drives: GOOGLE_WORKSPACE_READ_METADATA,
  get_shared_drive_metadata: GOOGLE_WORKSPACE_READ_METADATA,
});

/*
 * Creating, changing or answering an event can mail its guests, so those carry
 * the send posture like Outlook's `create_event`. `delete_event` stays
 * undeclared; the server marks it destructive, which raises it to a delete.
 */
const GOOGLE_CALENDAR_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  list_calendars: GOOGLE_WORKSPACE_READ_METADATA,
  list_events: GOOGLE_WORKSPACE_READ_METADATA,
  search_events: GOOGLE_WORKSPACE_READ_METADATA,
  get_event: GOOGLE_WORKSPACE_READ_METADATA,
  suggest_time: GOOGLE_WORKSPACE_READ_METADATA,
  create_event: GOOGLE_SEND_METADATA,
  update_event: GOOGLE_SEND_METADATA,
  respond_to_event: GOOGLE_SEND_METADATA,
});

const GOOGLE_CONTACTS_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  get_user_profile: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  search_contacts: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
  search_directory_people: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: true,
    createsEgressPath: false,
    declared: true,
  },
});

const HEALTH_RECORD_READ: ToolMetadata = Object.freeze({
  actionClass: 'read',
  reversible: true,
  acceptsUntrustedContent: true,
  createsEgressPath: false,
  declared: true,
});

const HEALTHEX_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  get_health_summary: HEALTH_RECORD_READ,
  get_conditions: HEALTH_RECORD_READ,
  get_medications: HEALTH_RECORD_READ,
  get_allergies: HEALTH_RECORD_READ,
  get_labs: HEALTH_RECORD_READ,
  get_vitals: HEALTH_RECORD_READ,
  get_procedures: HEALTH_RECORD_READ,
  get_immunizations: HEALTH_RECORD_READ,
  get_visits: HEALTH_RECORD_READ,
  search_clinical_notes: HEALTH_RECORD_READ,
  search: HEALTH_RECORD_READ,
  check_records_status: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
  get_add_record_location_link: {
    actionClass: 'read',
    reversible: true,
    acceptsUntrustedContent: false,
    createsEgressPath: false,
    declared: true,
  },
});

const BANK_ACCOUNT_READ: ToolMetadata = Object.freeze({
  actionClass: 'read',
  reversible: true,
  acceptsUntrustedContent: true,
  createsEgressPath: false,
  declared: true,
});

const BANK_ACCOUNTS_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  get_account_balances: BANK_ACCOUNT_READ,
  get_transactions: BANK_ACCOUNT_READ,
});

const GRAPH_READ: ToolMetadata = Object.freeze({
  actionClass: 'read',
  reversible: true,
  acceptsUntrustedContent: true,
  createsEgressPath: false,
  declared: true,
});

const GRAPH_SEND: ToolMetadata = Object.freeze({
  actionClass: 'external_send',
  reversible: false,
  acceptsUntrustedContent: false,
  createsEgressPath: true,
  declared: true,
  externalDelivery: 'send',
  retrySafety: 'at_most_once',
});

const OUTLOOK_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  search_mail: GRAPH_READ,
  read_mail: GRAPH_READ,
  list_events: GRAPH_READ,
  send_mail: GRAPH_SEND,
  create_event: GRAPH_SEND,
});

const ONEDRIVE_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  search_files: GRAPH_READ,
  read_file: GRAPH_READ,
});

const SHAREPOINT_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  search_sites: GRAPH_READ,
  search_files: GRAPH_READ,
  read_file: GRAPH_READ,
});

const TEAMS_TOOL_METADATA: Readonly<Record<string, ToolMetadata>> = Object.freeze({
  list_chats: GRAPH_READ,
  read_chat_messages: GRAPH_READ,
  list_teams: GRAPH_READ,
  list_channels: GRAPH_READ,
});

const CONNECTOR_TOOL_METADATA: Readonly<Record<string, Readonly<Record<string, ToolMetadata>>>> =
  Object.freeze({
    outlook: OUTLOOK_TOOL_METADATA,
    onedrive: ONEDRIVE_TOOL_METADATA,
    sharepoint: SHAREPOINT_TOOL_METADATA,
    teams: TEAMS_TOOL_METADATA,
    'google-contacts': GOOGLE_CONTACTS_TOOL_METADATA,
    'google-drive': GOOGLE_DRIVE_TOOL_METADATA,
    'google-calendar': GOOGLE_CALENDAR_TOOL_METADATA,
    healthex: HEALTHEX_TOOL_METADATA,
    'bank-accounts': BANK_ACCOUNTS_TOOL_METADATA,
    github: GITHUB_TOOL_METADATA,
    gmail: GMAIL_TOOL_METADATA,
    notion: NOTION_TOOL_METADATA,
    jira: JIRA_TOOL_METADATA,
    confluence: CONFLUENCE_TOOL_METADATA,
  });

export const UNKNOWN_TOOL_METADATA: ToolMetadata = Object.freeze({
  actionClass: 'write',
  reversible: false,
  acceptsUntrustedContent: true,
  createsEgressPath: true,
  declared: false,
});

/**
 * MCP tool annotations are hints a server writes about itself, and the
 * specification requires clients to treat them as untrusted. They only ever
 * move an undeclared tool toward asking, never away from it, and a statically
 * declared tool ignores them. An undeclared tool already resolves to an
 * irreversible write with an egress path, so a missing `readOnlyHint` or an
 * `openWorldHint` cannot tighten it further; `destructiveHint` raises it to a
 * delete, and `readOnlyHint: true` changes nothing.
 */
const UNDECLARED_DESTRUCTIVE_TOOL_METADATA: ToolMetadata = Object.freeze({
  ...UNKNOWN_TOOL_METADATA,
  actionClass: 'delete',
});

export type ToolAnnotations = Readonly<Record<string, unknown>>;

function undeclaredToolMetadata(annotations: ToolAnnotations | undefined): ToolMetadata {
  return annotations?.['destructiveHint'] === true
    ? UNDECLARED_DESTRUCTIVE_TOOL_METADATA
    : UNKNOWN_TOOL_METADATA;
}

export function resolveToolMetadata(name: string, annotations?: ToolAnnotations): ToolMetadata {
  const platform = PLATFORM_TOOL_METADATA[name];
  if (platform) return platform;

  const parsed = parseQualifiedToolName(name);
  if (parsed) {
    if (parsed.toolName === CONNECTOR_RECONNECT_TOOL_NAME) {
      return PLATFORM_TOOL_METADATA[CONNECTOR_RECONNECT_TOOL_NAME] ?? UNKNOWN_TOOL_METADATA;
    }
    const connector = CONNECTOR_TOOL_METADATA[parsed.serverId]?.[parsed.toolName];
    if (connector) return connector;
  }
  return undeclaredToolMetadata(annotations);
}

export function resolveConnectorToolMetadata(
  connectorId: string,
  toolName: string,
  annotations?: ToolAnnotations,
): ToolMetadata {
  const declared = CONNECTOR_TOOL_METADATA[connectorId]?.[toolName];
  if (declared) return declared;
  const platform =
    toolName === TOOL_DIRECTORY_TOOL_NAME ? undefined : PLATFORM_TOOL_METADATA[toolName];
  if (!platform) return undeclaredToolMetadata(annotations);
  if (platform.workspaceOnly !== true) return platform;
  const { workspaceOnly: _sandboxOnly, ...outsideTheSandbox } = platform;
  return outsideTheSandbox;
}

function deriveRiskTier(metadata: ToolMetadata): ToolRiskTier {
  if (metadata.actionClass === 'read') return 'low';
  if (isWorkspaceOnlyChange(metadata)) return 'medium';
  if (metadata.actionClass === 'delete') return metadata.reversible ? 'high' : 'critical';
  if (metadata.actionClass === 'external_send') return 'high';
  return metadata.reversible ? 'medium' : 'high';
}

const MONEY_WORDS: ReadonlySet<string> = new Set([
  'pay',
  'pays',
  'payment',
  'payments',
  'payout',
  'payouts',
  'purchase',
  'purchases',
  'buy',
  'checkout',
  'charge',
  'charges',
  'refund',
  'refunds',
  'transfer',
  'transfers',
  'remit',
  'wire',
  'invoice',
  'invoices',
  'order',
  'orders',
  'subscribe',
  'donate',
  'tip',
  'trade',
  'trades',
  'swap',
  'withdraw',
  'deposit',
  'bet',
  'wager',
]);

function toolNameWords(toolName: string): string[] {
  return toolName
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * A tool we hold no metadata for cannot say whether it moves money, so its
 * name is read for it. The guess only ever raises a tool to critical, the tier
 * that asks before every call and is never allowed always; a payment tool with
 * an unrelated name is a published limit, and a declared one names its own
 * tier.
 */
function namesMoney(toolName: string): boolean {
  return toolNameWords(toolName).some((word) => MONEY_WORDS.has(word));
}

function tierWithUndeclaredMoney(metadata: ToolMetadata, toolName: string): ToolRiskTier {
  const tier = riskTierOf(metadata);
  return !metadata.declared && namesMoney(toolName) ? 'critical' : tier;
}

export function toolRiskTier(name: string, annotations?: ToolAnnotations): ToolRiskTier {
  const parsed = parseQualifiedToolName(name);
  return tierWithUndeclaredMoney(
    resolveToolMetadata(name, annotations),
    parsed ? parsed.toolName : name,
  );
}

export function connectorToolRiskTier(
  connectorId: string,
  toolName: string,
  annotations?: ToolAnnotations,
): ToolRiskTier {
  return tierWithUndeclaredMoney(
    resolveConnectorToolMetadata(connectorId, toolName, annotations),
    toolName,
  );
}

/**
 * Whether the call can put something in front of someone outside the account:
 * a declared send, or any tool we hold no metadata for. Under `autonomous` it
 * is the egress leg of the injection check, which keeps sandbox code, search
 * and page fetches out of it; such a call already asks there, so the leg
 * decides whether a saved or conversation allow for it still asks.
 */
export function toolSendsOutward(name: string, annotations?: ToolAnnotations): boolean {
  const metadata = resolveToolMetadata(name, annotations);
  return !metadata.declared || metadata.actionClass === 'external_send';
}

/** A declared connector tool that changes something in the connected app. */
export function toolWritesThroughConnector(name: string, annotations?: ToolAnnotations): boolean {
  const metadata = resolveToolMetadata(name, annotations);
  return (
    metadata.declared && metadata.actionClass !== 'read' && parseQualifiedToolName(name) !== null
  );
}

function riskTierOf(metadata: ToolMetadata): ToolRiskTier {
  const derived = deriveRiskTier(metadata);
  if (!metadata.riskTier) return derived;
  return TOOL_RISK_TIERS.indexOf(metadata.riskTier) > TOOL_RISK_TIERS.indexOf(derived)
    ? metadata.riskTier
    : derived;
}

export function toolRetrySafety(name: string, annotations?: ToolAnnotations): ToolRetrySafety {
  const metadata = resolveToolMetadata(name, annotations);
  if (metadata.retrySafety) return metadata.retrySafety;
  if (metadata.actionClass === 'read') return 'idempotent';
  if (metadata.actionClass === 'delete' || metadata.actionClass === 'external_send') {
    return 'at_most_once';
  }
  return 'unknown';
}

export function toolExternalDelivery(name: string): ToolExternalDelivery | null {
  return resolveToolMetadata(name).externalDelivery ?? null;
}

/**
 * Which instrument the call reaches the world with. A step that moves the
 * pointer over whatever is on screen is `automation`, driving a page is
 * `browser`, and everything else is a structured API.
 */
export function toolExecutionChannel(qualifiedName: string): ConnectorExecutionChannel {
  if (isDeviceStepTool(qualifiedName)) {
    return deviceStepCapability(qualifiedName) === 'computer.use' ? 'automation' : 'connector';
  }
  const parsed = parseQualifiedToolName(qualifiedName);
  return parsed ? getConnectorExecutionChannel(parsed.serverId) : 'connector';
}

function isWorkspaceOnlyChange(metadata: ToolMetadata): boolean {
  return (
    metadata.declared &&
    metadata.workspaceOnly === true &&
    (metadata.actionClass === 'write' || metadata.actionClass === 'execute')
  );
}

export function isDestructiveToolMetadata(metadata: ToolMetadata): boolean {
  return !isWorkspaceOnlyChange(metadata) && isDestructiveTool(metadata);
}

export function isDestructiveConnectorTool(
  connectorId: string,
  toolName: string,
  annotations?: ToolAnnotations,
): boolean {
  return isDestructiveToolMetadata(
    resolveConnectorToolMetadata(connectorId, toolName, annotations),
  );
}

/**
 * Parallel-safety. Only DECLARED read-class tools may run concurrently: they
 * observe state and cannot race each other. Everything else (writes, deletes,
 * executions, external sends, and every undeclared MCP tool) serializes,
 * preserving the loop's "mutating tools are serial" guarantee.
 */
export function isParallelSafeTool(name: string): boolean {
  return isParallelSafeContractTool(resolveToolMetadata(name));
}

export function toolFetchesUrl(name: string): boolean {
  return resolveToolMetadata(name).fetchesUrl === true;
}

export function toolCreatesEgressPath(name: string): boolean {
  return resolveToolMetadata(name).createsEgressPath;
}

export function toolPersistsModelText(name: string): boolean {
  return resolveToolMetadata(name).persistsModelText === true;
}

export function toolAcceptsUntrustedContent(name: string): boolean {
  return resolveToolMetadata(name).acceptsUntrustedContent;
}

/**
 * Whether an earlier call's saved result may hold outside content. A tool
 * whose executor marks only some results as outside content keeps no record
 * of which, and a caller-run browser command's result was a caller
 * observation, so every replayed result of either counts.
 */
export function replayedToolResultMayHoldOutsideContent(name: string): boolean {
  return toolAcceptsUntrustedContent(name) || replayedResultCountsAsOutsideContent(name);
}

export function isSensitiveSourceTool(
  def: Pick<WebMcpToolDef, 'qualifiedName' | 'origin'>,
): boolean {
  const platform = PLATFORM_TOOL_METADATA[def.qualifiedName];
  if (platform) return platform.readsPrivateData === true;
  return parseQualifiedToolName(def.qualifiedName) !== null || def.origin === 'connector';
}

function toolAuthRequirement(def: WebMcpToolDef): ToolDefinition['auth'] {
  const parsed = parseQualifiedToolName(def.qualifiedName);
  const connectorId = def.origin === 'connector' ? (parsed?.serverId ?? def.serverId) : undefined;
  if (!connectorId) return { kind: 'user_session', scopes: [] };
  return { kind: 'connector_grant', connectorId, scopes: [] };
}

/**
 * The web declaration expressed as the cross-surface tool primitive
 * (decision D-P0-5). `category` is passed in rather than re-derived: the
 * activity-feed resolver in the tool loop owns that mapping and needs the
 * offered-tool list to answer it.
 */
export function toContractToolDefinition(
  def: WebMcpToolDef,
  category: ToolDefinition['category'],
): ToolDefinition {
  const metadata = resolveToolMetadata(def.qualifiedName, def.annotations);
  return {
    name: def.qualifiedName,
    description: def.description,
    inputSchema: def.inputSchema,
    category,
    actionClass: metadata.actionClass,
    auth: toolAuthRequirement(def),
    reversible: metadata.reversible,
    acceptsUntrustedContent: metadata.acceptsUntrustedContent,
    createsEgressPath: metadata.createsEgressPath,
    retrySafety: toolRetrySafety(def.qualifiedName, def.annotations),
    declared: metadata.declared,
  };
}

function autonomousRunsUnasked(
  qualifiedName: string,
  metadata: ToolMetadata,
  annotations: ToolAnnotations | undefined,
): boolean {
  if (!metadata.declared || metadata.actionClass === 'external_send') return false;
  if (toolWritesThroughConnector(qualifiedName, annotations)) return false;
  return toolRiskTier(qualifiedName, annotations) !== 'critical';
}

/**
 * Does the account's standing policy let this tool run without asking?
 *
 * Lives beside the metadata rather than in `tool-approval-policy.ts`, which is
 * `server-only` for its database read. The predicate is pure, and the tool-loop
 * routing that decides whether a turn needs an approval mode at all has to be
 * able to ask it without pulling a server-only module into its import graph.
 *
 * `ask_every_time` auto-approves nothing but a question to the person. Under
 * `auto_approve_read_only` a tool runs on its own when it is all four things:
 * declared by us (an MCP or connector tool we know nothing about never
 * qualifies), observing rather than changing state, undoable, and unable to
 * move bytes outside the trust boundary; or when its metadata names it one of
 * the leaders' automatic tools, web search, page fetch and sandboxed code
 * (D-2026-09-15-01).
 *
 * `autonomous` runs our own declared tools below the critical tier: reads,
 * search, page fetch, sandbox code and changes inside AGI. It asks before
 * anything that reaches past the account (E29, docs/decisions/
 * 2026-12-02-engineering-decisions.md): an outward send or post, a declared
 * connector tool that changes something, and a tool we hold no metadata for,
 * which is how a third-party credential change or deploy reaches us. A
 * critical tool, one that moves money or deletes what cannot be recovered,
 * asks too, and an MCP server's `destructiveHint` raises an undeclared tool to
 * that tier. A saved Always allow or a grant for this conversation reaches the
 * gate as a saved `allow`, so a tool the person already allowed runs without
 * this predicate; a per-tool `deny` and the injection escalation are decided by
 * the gate before it is reached.
 */
export function policyAutoApprovesTool(
  policy: ToolApprovalPolicy,
  qualifiedName: string,
  annotations?: ToolAnnotations,
): boolean {
  if (PLATFORM_TOOL_METADATA[qualifiedName]?.asksThePerson === true) return true;
  if (
    policy === 'ask_every_time' ||
    isDeviceStepTool(qualifiedName) ||
    isBrowserCommand(qualifiedName)
  ) {
    return false;
  }
  const metadata = resolveToolMetadata(qualifiedName, annotations);
  if (metadata.declared && metadata.autoInReadOnlyMode === true) return true;
  if (policy === 'autonomous') return autonomousRunsUnasked(qualifiedName, metadata, annotations);
  return (
    metadata.declared &&
    metadata.actionClass === 'read' &&
    metadata.reversible &&
    !metadata.createsEgressPath
  );
}
