import { CONNECTOR_RECONNECT_TOOL_NAME } from '@agiworkforce/types';

import { catalogConnectorName } from './connector-trust-copy';
import { sayToolApprovalInEnglish, type ToolApprovalSay } from './tool-approval-presentation';

export interface QualifiedMcpToolName {
  serverId: string;
  toolName: string;
}

const QUALIFIED_MCP_TOOL_NAME_RE = /^mcp__([^_][^_]*)__(.+)$/;

export function parseQualifiedMcpToolName(name: string): QualifiedMcpToolName | null {
  const match = QUALIFIED_MCP_TOOL_NAME_RE.exec(name);
  if (!match || !match[1] || !match[2]) return null;
  return { serverId: match[1], toolName: match[2] };
}

const CUSTOM_CONNECTOR_SERVER_PREFIX = 'custom-';

export function isCustomConnectorServerId(serverId: string): boolean {
  return serverId.startsWith(CUSTOM_CONNECTOR_SERVER_PREFIX);
}

export interface McpToolDescription {
  serverId: string;
  toolName: string;
  serverLabel: string;
  toolLabel: string;
  label: string;
}

export const CUSTOM_CONNECTOR_LABEL = 'Custom connector';

const RECONNECT_LABEL = 'Reconnect';

function humanizeMcpToolLabel(toolName: string): string {
  if (toolName === CONNECTOR_RECONNECT_TOOL_NAME) return RECONNECT_LABEL;
  return toolName
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function mcpServerLabel(serverId: string): string {
  if (isCustomConnectorServerId(serverId)) return CUSTOM_CONNECTOR_LABEL;
  return catalogConnectorName(serverId) ?? serverId;
}

export function describeMcpTool(name: string): McpToolDescription | null {
  const parsed = parseQualifiedMcpToolName(name);
  if (!parsed) return null;
  const { serverId, toolName } = parsed;
  const serverLabel = mcpServerLabel(serverId);
  const toolLabel = humanizeMcpToolLabel(toolName);
  const label =
    toolName === CONNECTOR_RECONNECT_TOOL_NAME
      ? `${RECONNECT_LABEL} ${serverLabel}`
      : `${toolLabel} in ${serverLabel}`;
  return { serverId, toolName, serverLabel, toolLabel, label };
}

const VERBS_THAT_LEAVE = new Set(['send', 'reply', 'forward']);
const VERBS_WITH_ONE_OBJECT = new Set([
  ...VERBS_THAT_LEAVE,
  'add',
  'archive',
  'cancel',
  'close',
  'create',
  'delete',
  'draft',
  'edit',
  'merge',
  'move',
  'post',
  'publish',
  'remove',
  'rename',
  'schedule',
  'share',
  'update',
  'upload',
  'write',
]);

type TranslatedVerb = 'send' | 'create' | 'delete' | 'change';
const TRANSLATED_VERBS: ReadonlyMap<string, TranslatedVerb> = new Map([
  ['send', 'send'],
  ['reply', 'send'],
  ['forward', 'send'],
  ['post', 'send'],
  ['create', 'create'],
  ['add', 'create'],
  ['draft', 'create'],
  ['schedule', 'create'],
  ['delete', 'delete'],
  ['remove', 'delete'],
  ['update', 'change'],
  ['edit', 'change'],
  ['rename', 'change'],
  ['move', 'change'],
]);
const TRANSLATED_THINGS: ReadonlyMap<string, string> = new Map([
  ['email', 'email'],
  ['mail', 'email'],
  ['message', 'message'],
  ['event', 'event'],
  ['file', 'file'],
  ['issue', 'issue'],
  ['task', 'task'],
  ['page', 'page'],
  ['document', 'document'],
  ['doc', 'document'],
  ['comment', 'comment'],
]);

/** "draft with attachments" is one draft. */
const THING_ENDS_BEFORE = /\s(?:with|from|to|in|into|for|of|on|by|as)\s/;

function toolWords(toolName: string): string[] {
  return toolName
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/);
}

function englishToolQuestion(words: readonly string[], serverLabel: string): string {
  const verb = words[0] ?? '';
  const object = words.slice(1).join(' ');
  const said = `${verb.charAt(0).toUpperCase()}${verb.slice(1)}`;
  const place = `${VERBS_THAT_LEAVE.has(verb) ? 'from' : 'in'} ${serverLabel}`;
  if (!object) return `${said} ${place}?`;
  if (!VERBS_WITH_ONE_OBJECT.has(verb) || /^(to|a|an|the|all|from|with)\b/.test(object)) {
    return `${said} ${object} ${place}?`;
  }
  const thing = object.split(THING_ENDS_BEFORE)[0] ?? object;
  const several = /[^s]s$/.test(thing) && !/(status|canvas|alias)$/.test(thing);
  return `${said} ${several ? 'these' : 'this'} ${object} ${place}?`;
}

/**
 * "Send this email from Gmail?": what the person is asked, in words of theirs.
 * Another language has whole sentences for the common actions and names the
 * tool and the service for every other one; English takes the question built here.
 */
export function mcpToolQuestion(
  { toolName, serverLabel, toolLabel, label }: McpToolDescription,
  say: ToolApprovalSay = sayToolApprovalInEnglish,
): string {
  const words = toolWords(toolName);
  const values = {
    question:
      toolName === CONNECTOR_RECONNECT_TOOL_NAME
        ? `${label}?`
        : englishToolQuestion(words, serverLabel),
    service: serverLabel,
    tool: toolLabel,
  };
  const verb = TRANSLATED_VERBS.get(words[0] ?? '');
  const thing = TRANSLATED_THINGS.get(words[words.length - 1] ?? '');
  if (!verb || !thing) return say('approval.question.app', '{{question}}', values);
  return say(`approval.question.${verb}`, '{{question}}', {
    ...values,
    thing: say(`approval.thing.${thing}`, `this ${thing}`),
  });
}
