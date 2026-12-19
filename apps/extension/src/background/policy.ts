import type { RunPageAction, ScheduledTask, WebMCPToolInfo } from '../types';
import { redactSecrets } from '@agiworkforce/utils/logger';
import { configuredAgiWebOrigin } from '../lib/webOrigin';
import {
  BROWSER_BRIDGE_DEFAULT_PORT,
  evaluateSitePolicy,
  selectBrowser,
  sitePolicyDenialMessage,
  type BrowserSelection,
  type BrowserSessionKind,
  type SitePolicyInput,
} from '@agiworkforce/types';

export type SenderClass = 'extension-page-only' | 'allowlisted-tab' | 'discovery';

export interface MessageTypePolicy {
  senderClass: SenderClass;
  allowsCrossTab: boolean;
}

// A type with no entry is held to the strictest class: only the extension's own pages may send it,
// so a handler added without a policy line is never reachable from a web page.
const DEFAULT_POLICY: MessageTypePolicy = {
  senderClass: 'extension-page-only',
  allowsCrossTab: true,
};

export const MESSAGE_POLICY: Record<string, MessageTypePolicy> = {
  TYPE: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  CLICK: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  SET_LOCAL_STORAGE: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  CLEAR_LOCAL_STORAGE: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  RUN_PAGE_ACTIONS: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  AUTO_FILL_JOB_APPLICATION: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  FIND_ELEMENTS: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  FILL_FIELDS: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  FILL_APPLICATION_CONTACT: { senderClass: 'extension-page-only', allowsCrossTab: true },
  FILL_OBSERVED_FORM: { senderClass: 'extension-page-only', allowsCrossTab: true },
  APPLY_EDITABLE_SELECTION: { senderClass: 'extension-page-only', allowsCrossTab: true },
  UNDO_EDITABLE_SELECTION: { senderClass: 'extension-page-only', allowsCrossTab: true },
  CAPTURE_EDITABLE_SELECTION: { senderClass: 'extension-page-only', allowsCrossTab: true },
  CHECK_SITE_ONCE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  CHECK_TASK_SITE_ADDRESS: { senderClass: 'extension-page-only', allowsCrossTab: true },

  CREATE_SCHEDULED_TASK: { senderClass: 'extension-page-only', allowsCrossTab: true },
  UPDATE_SCHEDULED_TASK: { senderClass: 'extension-page-only', allowsCrossTab: true },
  DELETE_SCHEDULED_TASK: { senderClass: 'extension-page-only', allowsCrossTab: true },
  LIST_SCHEDULED_TASKS: { senderClass: 'extension-page-only', allowsCrossTab: true },
  SAVE_SHORTCUT: { senderClass: 'extension-page-only', allowsCrossTab: true },
  DELETE_SHORTCUT: { senderClass: 'extension-page-only', allowsCrossTab: true },
  UPDATE_SHORTCUT: { senderClass: 'extension-page-only', allowsCrossTab: true },
  LIST_SHORTCUTS: { senderClass: 'extension-page-only', allowsCrossTab: true },
  REPLAY_SHORTCUT: { senderClass: 'extension-page-only', allowsCrossTab: true },
  SET_RECORDING_VALUE_CAPTURE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  CANCEL_STREAM: { senderClass: 'extension-page-only', allowsCrossTab: true },
  RESUME_CHAT_RUN: { senderClass: 'extension-page-only', allowsCrossTab: true },
  ADOPT_CHAT_TURN: { senderClass: 'extension-page-only', allowsCrossTab: true },
  RESOLVE_CHAT_APPROVAL: { senderClass: 'extension-page-only', allowsCrossTab: true },
  RESOLVE_CHAT_INPUT: { senderClass: 'extension-page-only', allowsCrossTab: true },
  RESOLVE_CHAT_TOOLS: { senderClass: 'extension-page-only', allowsCrossTab: true },
  DETACH_CHAT_TURN: { senderClass: 'extension-page-only', allowsCrossTab: true },
  GRANT_SITE_ONCE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  REVOKE_SITE_ONCE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  MANAGED_CLOUD_AUTH_CHANGED: { senderClass: 'extension-page-only', allowsCrossTab: true },
  APPROVE_CONTEXT_HANDOFF: { senderClass: 'extension-page-only', allowsCrossTab: true },
  CANCEL_CONTEXT_HANDOFF: { senderClass: 'extension-page-only', allowsCrossTab: true },
  AGI_START_COMPUTER_USE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  CANCEL_COMPUTER_USE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  GET_COMPUTER_USE_STATE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  AGI_CU_APPROVE_RESPONSE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  PAUSE_COMPUTER_USE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  RESUME_COMPUTER_USE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  ADD_COMPUTER_USE_GUIDANCE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  START_DOWNLOAD: { senderClass: 'extension-page-only', allowsCrossTab: true },
  LIST_DOWNLOADS: { senderClass: 'extension-page-only', allowsCrossTab: true },
  REVEAL_DOWNLOAD: { senderClass: 'extension-page-only', allowsCrossTab: true },
  SET_PAGE_WATCH: { senderClass: 'extension-page-only', allowsCrossTab: true },
  READ_PAGE_CONSOLE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  READ_PAGE_NETWORK: { senderClass: 'extension-page-only', allowsCrossTab: true },

  CHAT_MESSAGE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  WEBMCP_DISCOVER_TOOLS: { senderClass: 'extension-page-only', allowsCrossTab: true },
  WEBMCP_CALL_TOOL: { senderClass: 'extension-page-only', allowsCrossTab: true },
  GET_CLOUD_AUTH_TOKEN: { senderClass: 'extension-page-only', allowsCrossTab: true },

  SYNC_CONVERSATION: { senderClass: 'extension-page-only', allowsCrossTab: true },
  SAVE_CONVERSATION_NOW: { senderClass: 'extension-page-only', allowsCrossTab: true },
  ENSURE_CLOUD_CONVERSATION: { senderClass: 'extension-page-only', allowsCrossTab: true },
  DELETE_CLOUD_CONVERSATION: { senderClass: 'extension-page-only', allowsCrossTab: true },

  LIST_MEMORIES: { senderClass: 'extension-page-only', allowsCrossTab: true },
  ADD_MEMORY: { senderClass: 'extension-page-only', allowsCrossTab: true },
  UPDATE_MEMORY: { senderClass: 'extension-page-only', allowsCrossTab: true },
  DELETE_MEMORY: { senderClass: 'extension-page-only', allowsCrossTab: true },
  GET_QUICK_MODE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  SET_QUICK_MODE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  GET_TAB_GROUP_STATE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  ADD_TAB_TO_GROUP: { senderClass: 'extension-page-only', allowsCrossTab: true },
  REMOVE_TAB_FROM_GROUP: { senderClass: 'extension-page-only', allowsCrossTab: true },

  RECONNECT_NATIVE: { senderClass: 'extension-page-only', allowsCrossTab: true },
  UNPAIR_NATIVE: { senderClass: 'extension-page-only', allowsCrossTab: true },

  TAB_READY: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  SYNC_PAGE_CONTEXT: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  GET_CONNECTION_STATUS: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  CAPTURE_SCREENSHOT: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  GET_ACCESSIBILITY_TREE: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  OPEN_SIDE_PANEL: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  OPEN_EXTENSION_SETTINGS: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  GET_SIDE_PANEL_OPEN: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  SIDE_PANEL_CLOSED: { senderClass: 'extension-page-only', allowsCrossTab: true },
  GET_PAGE_ACCESS: { senderClass: 'discovery', allowsCrossTab: false },
  GET_AUTOFILL_PROFILE: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  AUTHORIZE_SITE_TOOL_DESTINATION: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  IN_PAGE_PROMPT: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  CANCEL_IN_PAGE_PROMPT: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  WEBMCP_TOOLS_CHANGED: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  START_RECORDING: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  STOP_RECORDING: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  GET_RECORDED_ACTIONS: { senderClass: 'allowlisted-tab', allowsCrossTab: true },
  RECORDING_ACTION: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
  AGI_CU_USER_INPUT: { senderClass: 'allowlisted-tab', allowsCrossTab: false },
};

export function getMessagePolicy(type: string): MessageTypePolicy {
  return MESSAGE_POLICY[type] ?? DEFAULT_POLICY;
}

export interface ExtensionPageSenderIdentity {
  id?: string;
  url?: string;
  origin?: string;
  tabId?: number;
  tabUrl?: string;
  hasTab?: boolean;
}

export function isTrustedExtensionPageSender(
  sender: ExtensionPageSenderIdentity,
  extensionId: string,
  extensionOrigin: string,
): boolean {
  if (sender.id !== extensionId) return false;

  const candidates = [sender.url, sender.origin, sender.tabUrl].filter(
    (value): value is string => typeof value === 'string' && value.length > 0,
  );
  if (candidates.length === 0) return sender.hasTab !== true;

  const normalizedOrigin = extensionOrigin.replace(/\/+$/, '');
  return candidates.some(
    (value) => value === normalizedOrigin || value.startsWith(`${normalizedOrigin}/`),
  );
}

export function resolveMessageTargetTabId(
  sender: ExtensionPageSenderIdentity,
  requestedTabId: unknown,
  extensionId: string,
  extensionOrigin: string,
): number | undefined {
  const validTabId = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  const senderTabId = validTabId(sender.tabId) ? sender.tabId : undefined;
  const explicitTabId = validTabId(requestedTabId) ? requestedTabId : undefined;
  return isTrustedExtensionPageSender(sender, extensionId, extensionOrigin)
    ? (explicitTabId ?? senderTabId)
    : (senderTabId ?? explicitTabId);
}

export const DISCOVERY_MESSAGE_TYPES: ReadonlySet<string> = new Set(
  Object.entries(MESSAGE_POLICY)
    .filter(([, p]) => p.senderClass === 'discovery')
    .map(([t]) => t),
);

export const DOM_MUTATION_MESSAGE_TYPES: ReadonlySet<string> = new Set(
  Object.entries(MESSAGE_POLICY)
    .filter(([, p]) => p.allowsCrossTab === false)
    .map(([t]) => t),
);

export const EXTENSION_PAGE_ONLY_MESSAGE_TYPES: ReadonlySet<string> = new Set(
  Object.entries(MESSAGE_POLICY)
    .filter(([, p]) => p.senderClass === 'extension-page-only')
    .map(([t]) => t),
);

export const SITE_ALLOWLIST_STORAGE_KEY = 'agi_site_allowlist';

/**
 * The side panel's selected-model preference. Sticky across new chats and
 * panel reloads, like the web's model store; cleared only on sign-out or an
 * account switch, in transitionManagedCloudOwner, not on every new chat.
 */
export const SELECTED_MODEL_STORAGE_KEY = 'agi_model';

export const SELECTED_EFFORT_STORAGE_KEY = 'agi_reasoning_effort';

export const MAX_CONTEXT_HTML_CHARS = 100_000;

export const MAX_JSON_LD_BYTES = 256 * 1024;
export const MAX_WEBMCP_SCHEMA_BYTES = 64 * 1024;
export const MAX_WEBMCP_TOOLS = 64;
const MAX_WEBMCP_TOOL_NAME_CHARS = 64;
const MAX_WEBMCP_TOOL_DESCRIPTION_CHARS = 500;
const MAX_WEBMCP_PAGE_URL_CHARS = 2_048;
const WEBMCP_TOOL_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_. -]{0,63}$/;

export function safeJsonParse<T = unknown>(
  text: string | null | undefined,
  maxBytes: number,
): T | undefined {
  if (typeof text !== 'string') return undefined;
  if (text.length > maxBytes) return undefined;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}

export interface NormalizedWebMCPToolsUpdate {
  tools: WebMCPToolInfo[];
  url: string;
}

export function normalizeWebMCPPageUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_WEBMCP_PAGE_URL_CHARS) {
    return null;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const normalized = `${parsed.origin}${parsed.pathname}`;
    return normalized.length <= MAX_WEBMCP_PAGE_URL_CHARS ? normalized : null;
  } catch {
    return null;
  }
}

function cloneBoundedWebMCPInputSchema(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  try {
    const serialized = JSON.stringify(value);
    if (
      typeof serialized !== 'string' ||
      new TextEncoder().encode(serialized).byteLength > MAX_WEBMCP_SCHEMA_BYTES
    ) {
      return null;
    }
    const cloned = JSON.parse(serialized) as unknown;
    return cloned && typeof cloned === 'object' && !Array.isArray(cloned)
      ? (cloned as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function normalizeWebMCPToolsUpdate(
  value: unknown,
  reportedUrl: unknown,
  senderTabUrl: unknown,
): NormalizedWebMCPToolsUpdate | null {
  if (!Array.isArray(value) || value.length > MAX_WEBMCP_TOOLS) return null;
  const url = normalizeWebMCPPageUrl(senderTabUrl);
  if (!url) return null;
  if (reportedUrl !== undefined) {
    const normalizedReportedUrl = normalizeWebMCPPageUrl(reportedUrl);
    if (!normalizedReportedUrl || normalizedReportedUrl !== url) return null;
  }

  const names = new Set<string>();
  const tools: WebMCPToolInfo[] = [];
  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
    const record = candidate as Record<string, unknown>;
    const name = typeof record['name'] === 'string' ? record['name'].trim() : '';
    const rawDescription = record['description'];
    const source = record['source'];
    if (
      name.length === 0 ||
      name.length > MAX_WEBMCP_TOOL_NAME_CHARS ||
      !WEBMCP_TOOL_NAME_PATTERN.test(name) ||
      names.has(name) ||
      typeof rawDescription !== 'string' ||
      rawDescription.length > MAX_WEBMCP_TOOL_DESCRIPTION_CHARS ||
      (source !== 'imperative' && source !== 'declarative')
    ) {
      return null;
    }
    names.add(name);
    const description = sanitizePageText(rawDescription).trim();
    const inputSchema =
      record['inputSchema'] === undefined
        ? undefined
        : cloneBoundedWebMCPInputSchema(record['inputSchema']);
    if (record['inputSchema'] !== undefined && !inputSchema) return null;
    tools.push({
      name,
      description,
      source,
      // The page reports its own effect, so anything but an explicit read is a write.
      effect: record['effect'] === 'read' ? 'read' : 'write',
      ...(inputSchema ? { inputSchema } : {}),
    });
  }
  return { tools, url };
}

export const ALLOWED_BRIDGE_HOSTS = new Set<string>(['localhost', '127.0.0.1', '[::1]']);

export const DEFAULT_AGI_BRIDGE_URL = `http://localhost:${BROWSER_BRIDGE_DEFAULT_PORT}`;

export function validateBridgeUrl(raw: string): string | null {
  if (!raw) return null;
  try {
    const normalized = raw.replace(/^wss:\/\//, 'https://').replace(/^ws:\/\//, 'http://');
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!ALLOWED_BRIDGE_HOSTS.has(parsed.hostname)) return null;
    return normalized.replace(/\/$/, '');
  } catch {
    return null;
  }
}

export const ALLOWED_SHORTCUT_ACTION_TYPES = new Set<string>([
  'get_page_info',
  'get_forms',
  'analyze_selection',
  'wait_for_selector',
  'navigate',
  'click',
  'type',
  'input',
  'scroll',
  'hover',
  'focus',
  'scroll_into_view',
  'select_option',
  'set_checked',
  'auto_fill_job_application',
  'submit_job_application',
  'key',
  'hold_key',
]);

export const MAX_SELECTOR_LENGTH = 1024;
export const MAX_VALUE_LENGTH = 16384;
const MAX_URL_LENGTH = 2048;
const FORBIDDEN_URL_SCHEMES = ['javascript:', 'data:', 'vbscript:', 'file:'];

function isSafeActionUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > MAX_URL_LENGTH) return false;
  const lower = value.trim().toLowerCase();
  if (FORBIDDEN_URL_SCHEMES.some((scheme) => lower.startsWith(scheme))) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateShortcutActions(actions: ReadonlyArray<RunPageAction>): boolean {
  if (!Array.isArray(actions)) return false;
  for (const action of actions) {
    if (!action || typeof action !== 'object') return false;
    const t = (action as { type?: unknown }).type;
    if (typeof t !== 'string') return false;
    if (!ALLOWED_SHORTCUT_ACTION_TYPES.has(t.toLowerCase())) return false;

    const rec = action as Record<string, unknown>;
    if (
      rec['targetFingerprint'] !== undefined &&
      (typeof rec['targetFingerprint'] !== 'string' ||
        !/^[0-9a-f]{64}$/.test(rec['targetFingerprint']))
    )
      return false;
    if (rec['recordedPage'] !== undefined || rec['recordedOrigin'] !== undefined) {
      if (
        typeof rec['recordedPage'] !== 'string' ||
        !/^[0-9a-f]{64}$/.test(rec['recordedPage']) ||
        typeof rec['recordedOrigin'] !== 'string' ||
        !isSafeActionUrl(rec['recordedOrigin']) ||
        new URL(rec['recordedOrigin']).origin !== rec['recordedOrigin']
      )
        return false;
    }
    const selector = rec['selector'];
    if (selector !== undefined && selector !== null) {
      if (typeof selector !== 'string') return false;
      if (selector.length === 0 || selector.length > MAX_SELECTOR_LENGTH) return false;
    }
    const value = rec['value'];
    const typeLower = t.toLowerCase();
    if (value !== undefined && value !== null) {
      if (typeof value !== 'string') return false;
      // the 16384-char cap. Apply the URL safety check (2048-char cap,
      if (typeLower === 'navigate' || typeLower === 'open') {
        if (!isSafeActionUrl(value)) return false;
      } else if (value.length > MAX_VALUE_LENGTH) {
        return false;
      }
    }
    const url = rec['url'];
    if (url !== undefined && url !== null) {
      if (!isSafeActionUrl(url)) return false;
    }
  }
  return true;
}

// Every origin here must also appear in the manifest's `connect-src`, which is
// fixed at package time: an origin this accepts but the CSP blocks fails as an
// unexplained network error inside a run.
export const GATEWAY_URL_ALLOWLIST_EXACT = new Set<string>([
  'https://api.agiworkforce.com',
  'https://agiworkforce.com',
]);

export function validateGatewayUrl(raw: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.username || parsed.password) return null;
    const origin = parsed.origin;
    if (parsed.protocol === 'https:' && GATEWAY_URL_ALLOWLIST_EXACT.has(origin)) return origin;
    return origin === configuredAgiWebOrigin() ? origin : null;
  } catch {
    return null;
  }
}

export const ORIGIN_EXTENSION_PAGE = '__extension_page__';

export function generateRecordId(prefix: string): string {
  const uuid = crypto.randomUUID().replace(/-/g, '');
  return `${prefix}_${Date.now()}_${uuid.slice(0, 12)}`;
}

export const INVISIBLE_UNICODE_RE =
  // eslint-disable-next-line no-misleading-character-class, no-irregular-whitespace
  /[​-‍﻿‪-‮⁦-⁩︀-️]|[\u{E0000}-\u{E007F}]/gu;

// A social security number in its usual layout; the shared redaction does not know it.
const SOCIAL_SECURITY_NUMBER_RE = /\b\d{3}[- ]\d{2}[- ]\d{4}\b/gu;

// The words that open and close the fence around untrusted page content in what the model reads. A
// page that writes them itself would close the fence early and have the rest read as AGI's own words,
// so in page text they are rewritten to something that no longer reads as a fence marker. Only a
// reader that wrote its own fence lines may keep those exact lines (`keepFenceLines`); its page text
// can never form such a whole line (the reader rewrites the words in the page's text first).
const PAGE_FENCE_MARKER_RE = /\b(BEGIN|END)(\s+)UNTRUSTED(\s+)PAGE(\s+)CONTENT\b/giu;

function neutralizeFenceWords(text: string): string {
  return text.replace(
    PAGE_FENCE_MARKER_RE,
    (_match, word: string) => `[page text: ${word.toLowerCase()} untrusted page content]`,
  );
}

export function sanitizePageText(
  raw: string,
  options: { readonly keepFenceLines?: readonly string[] } = {},
): string {
  const visible = raw.replace(INVISIBLE_UNICODE_RE, '');
  const keep = new Set(options.keepFenceLines ?? []);
  const unfenced =
    keep.size === 0
      ? neutralizeFenceWords(visible)
      : visible
          .split('\n')
          .map((line) => (keep.has(line) ? line : neutralizeFenceWords(line)))
          .join('\n');
  return redactSecrets(unfenced).replace(SOCIAL_SECURITY_NUMBER_RE, '[redacted]');
}

export const TELEMETRY_TEXT_MAX_CHARS = 300;

/**
 * The only way page-derived text may enter a telemetry payload. Telemetry is
 * shipped off the machine, so it is scrubbed and truncated here rather than at
 * each call site, where one missed path leaks the page.
 */
export function scrubTelemetryText(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0) return '';
  return sanitizePageText(raw).trim().slice(0, TELEMETRY_TEXT_MAX_CHARS);
}

/** An origin is safe to attribute a metric to; a full URL carries path and query, so it is not. */
export function telemetryOrigin(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || rawUrl.length === 0) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

/** The extension drives one browser: the Chrome it is installed in. */
export const EXTENSION_BROWSER_PRESENCE: readonly BrowserSessionKind[] = ['user-chrome'];

export function selectExtensionBrowser(
  requested?: BrowserSessionKind | null,
  allowed?: readonly BrowserSessionKind[],
): BrowserSelection {
  return selectBrowser({
    requested: requested ?? null,
    ...(allowed ? { allowed } : {}),
    present: EXTENSION_BROWSER_PRESENCE,
  });
}

export interface CrossOriginTransfer {
  readonly from: string;
  readonly to: string;
}

export interface CrossOriginTransferDecision {
  readonly allowed: boolean;
  readonly sameOrigin: boolean;
  readonly reason: string;
}

/**
 * Whether data read on one page may be carried to another. Both ends are
 * checked, because an origin the policy never approved is as unsafe to send to
 * as it is to read from.
 */
export function evaluateCrossOriginTransfer(
  policy: SitePolicyInput,
  transfer: CrossOriginTransfer,
): CrossOriginTransferDecision {
  const source = telemetryOrigin(transfer.from);
  const destination = telemetryOrigin(transfer.to);
  if (!source || !destination) {
    return {
      allowed: false,
      sameOrigin: false,
      reason: 'A page-to-page transfer needs two http or https pages.',
    };
  }

  const sameOrigin = source === destination;
  const read = evaluateSitePolicy(policy, transfer.from, 'automation');
  if (!read.allowed) {
    return {
      allowed: false,
      sameOrigin,
      reason: sitePolicyDenialMessage(read, `"${source}" is not approved for automation.`),
    };
  }

  const write = evaluateSitePolicy(policy, transfer.to, sameOrigin ? 'automation' : 'upload');
  if (!write.allowed) {
    return {
      allowed: false,
      sameOrigin,
      reason: sitePolicyDenialMessage(
        write,
        `Moving data from "${source}" to "${destination}" is not approved.`,
      ),
    };
  }

  return {
    allowed: true,
    sameOrigin,
    reason: sameOrigin
      ? `Both pages are "${source}".`
      : `"${source}" and "${destination}" are both approved.`,
  };
}

export function shouldExecuteScheduledTask(
  task: Pick<ScheduledTask, 'createdByOrigin'>,
  allowlist: ReadonlySet<string>,
): boolean {
  if (!task.createdByOrigin) return true;
  if (task.createdByOrigin === ORIGIN_EXTENSION_PAGE) return true;
  return allowlist.has(task.createdByOrigin);
}
