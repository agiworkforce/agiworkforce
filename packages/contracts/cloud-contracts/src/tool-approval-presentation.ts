import { z } from 'zod';
import {
  CONNECTOR_TOOL_PERMISSION_LEVELS,
  TOOL_APPROVAL_ACTION_LABELS,
  type ConnectorToolPermissionLevel,
} from '@agiworkforce/types';
import {
  ToolApprovalRequestContextWireSchema,
  type ToolApprovalMail,
  type ToolApprovalRequestContext,
  type ToolApprovalRequestReason,
  type ToolApprovalReview,
  type ToolApprovalRiskTier,
  type ToolApprovalScope,
} from './tool-approval-resume';
import type { CloudComputerActionClass } from './cloud-computer-safety';

/** Says a sentence in the person's language; the English words are the ones used without one. */
export type ToolApprovalSay = (
  key: string,
  english: string,
  values?: Record<string, string>,
) => string;

export const sayToolApprovalInEnglish: ToolApprovalSay = (_key, english, values) =>
  english.replace(/\{\{(\w+)\}\}/g, (match, name: string) => values?.[name] ?? match);

export const UNREVIEWED_TOOL_APPROVAL: Readonly<ToolApprovalReview> =
  Object.freeze<ToolApprovalReview>({
    riskTier: 'high',
    destructive: true,
    scopes: ['once'],
  });

/**
 * What each of one connector's tools does when the person saved no verdict for
 * it: the workspace's rule or the account's approval level, as the gate applies
 * them in a chat. A tool missing from `levels` asks.
 */
export const CONNECTOR_TOOL_UNSAVED_LEVELS_PATH = '/api/connectors/permissions/unsaved-levels';
export const CONNECTOR_TOOL_UNSAVED_LEVELS_MAX_TOOLS = 200;

export const ConnectorToolUnsavedLevelsResponseSchema = z.object({
  connectorId: z.string(),
  levels: z.record(z.string(), z.enum(CONNECTOR_TOOL_PERMISSION_LEVELS)),
});
export type ConnectorToolUnsavedLevelsResponse = z.infer<
  typeof ConnectorToolUnsavedLevelsResponseSchema
>;

export function connectorToolUnsavedLevelsPath(
  connectorId: string,
  toolNames: readonly string[],
): string {
  const query = new URLSearchParams({ connectorId });
  for (const toolName of toolNames.slice(0, CONNECTOR_TOOL_UNSAVED_LEVELS_MAX_TOOLS)) {
    query.append('tool', toolName);
  }
  return `${CONNECTOR_TOOL_UNSAVED_LEVELS_PATH}?${query.toString()}`;
}

export function unsavedConnectorToolLevel(
  answer: ConnectorToolUnsavedLevelsResponse | null,
  connectorId: string,
  toolName: string,
): ConnectorToolPermissionLevel {
  return answer?.connectorId === connectorId ? (answer.levels[toolName] ?? 'ask') : 'ask';
}

/** How closely to read a request, for each tier the server sends. */
export const TOOL_APPROVAL_RISK_LABELS: Readonly<Record<ToolApprovalRiskTier, string>> = {
  low: 'Minor action',
  medium: 'Check it first',
  high: 'Check it carefully',
  critical: 'Check every detail',
};

export const TOOL_APPROVAL_DESTRUCTIVE_NOTICE =
  'This tool can change or delete data, and you may not be able to undo it.';

export const TOOL_APPROVAL_SCOPE_LABELS: Readonly<Record<ToolApprovalScope, string>> = {
  once: TOOL_APPROVAL_ACTION_LABELS.allowOnce,
  session: TOOL_APPROVAL_ACTION_LABELS.allowForConversation,
  always: TOOL_APPROVAL_ACTION_LABELS.alwaysAllow,
};

export const TOOL_APPROVAL_SESSION_SCOPE_NOTE = 'Until you delete this chat.';

export const TOOL_APPROVAL_NO_PARAMETERS = 'No parameters.';

const MAX_PARAMETER_VALUE_CHARS = 280;
const MAX_RAW_PARAMETER_CHARS = 20_000;

export function effectiveToolApprovalReview(
  review: ToolApprovalReview | undefined,
): ToolApprovalReview {
  return review ?? UNREVIEWED_TOOL_APPROVAL;
}

export interface ToolApprovalParameterRow {
  key: string;
  value: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const LINE_BREAKS = /\r\n|[\n\v\f\r\u0085\u2028\u2029]/gu;
/** What parts one entry from the next below, and what would hide at the edge of a value. */
const READS_AS_STRUCTURE = /^$|^\s|\s$|^(?:\[\]|\{\})$|[,;·"]|:\s/u;
/** They turn the reading direction of everything after them, so a row could read backwards. */
const DIRECTION_OVERRIDES = /[\u202a-\u202e\u2066-\u2069]/gu;
/** They take no room, so two different texts would look the same. */
const UNSEEN_CHARACTERS =
  /[\u00ad\u061c\u115f\u1160\u200b-\u200f\u2060-\u2065\u206a-\u206f\u3164\ufeff\uffa0\ufff9-\ufffb\u{e0000}-\u{e0fff}]|\u034f|\u17b4|\u17b5|\u180b|\u180c|\u180d|\u180e/gu;
/** Between letters of such a script or parts of an emoji, these four are how the text is written. */
const WRITTEN_BETWEEN = /[\u200c-\u200f]/u;
const beyondLatin = (character: string | undefined) => (character ?? '') > '\u02ff';

function withoutHiddenCharacters(text: string): string {
  return text
    .replace(DIRECTION_OVERRIDES, '�')
    .replace(UNSEEN_CHARACTERS, (character, at: number) =>
      WRITTEN_BETWEEN.test(character) && beyondLatin(text[at - 1]) && beyondLatin(text[at + 1])
        ? character
        : '�',
    );
}

/** One entry on one line, in quotes where its own text could pass for another entry. */
function entryText(value: string): string {
  const line = value.replace(LINE_BREAKS, ' ↵ ');
  return READS_AS_STRUCTURE.test(line) ? JSON.stringify(line) : line;
}

function fieldText(key: string): string {
  const text = entryText(key);
  return /\s/u.test(text) && !text.startsWith('"')
    ? JSON.stringify(text)
    : text.replace(/_/gu, ' ');
}

/** A record inside another value stands in brackets, so what follows it cannot pass for its own. */
function nestedText(value: unknown, depth: number, inside = false): string {
  if (typeof value === 'string') return entryText(value);
  if (typeof value !== 'object' || value === null) return String(value);
  const entries = Object.entries(value);
  if (depth === 0 || entries.length === 0) {
    return JSON.stringify(value).replace(LINE_BREAKS, ' ↵ ');
  }
  if (Array.isArray(value)) {
    const several = value.length > 1;
    const separator = value.some((entry) => typeof entry === 'object') ? '; ' : ', ';
    return value.map((entry) => nestedText(entry, depth - 1, inside || several)).join(separator);
  }
  const text = entries
    .map(([key, entry]) => `${fieldText(key)}: ${nestedText(entry, depth - 1, true)}`)
    .join(' · ');
  return inside ? `(${text})` : text;
}

const NESTED_DEPTH = 4;

/** The whole value in words a person can check: one line for each entry of a list of records. */
function readableValue(value: unknown): string {
  return withoutHiddenCharacters(valueText(value));
}

function valueText(value: unknown): string {
  if (typeof value === 'string') return /^(?:|\[\]|\{\})$/u.test(value) ? `"${value}"` : value;
  if (Array.isArray(value) && value.length > 1 && value.some(isPlainRecord)) {
    return value
      .map((entry, index) => `${index + 1}. ${nestedText(entry, NESTED_DEPTH)}`)
      .join('\n');
  }
  return nestedText(value, NESTED_DEPTH);
}

export function toolApprovalParameterValue(value: unknown): string {
  const text = readableValue(value);
  return text.length > MAX_PARAMETER_VALUE_CHARS
    ? `${text.slice(0, MAX_PARAMETER_VALUE_CHARS)}…`
    : text;
}

/** What the server read for the question, beside the call's own arguments. */
export type ToolApprovalRead = Pick<ToolApprovalRequestContext, 'mail' | 'fileNames'>;

/** How the surface that asks shows a call: what the server read, whose call it is, and for whom. */
export interface ToolApprovalShowing extends ToolApprovalRead {
  toolName?: string | undefined;
  /** The language and format of dates; the device's own without one. */
  locale?: string | undefined;
}

const CALENDAR_EVENT_TOOL = /^mcp__google-calendar__\w+_event$/;
const CALENDAR_EVENT_FIELDS: ReadonlyMap<string, string> = new Map([
  ['summary', 'title'],
  ['startTime', 'starts'],
  ['endTime', 'ends'],
]);

const DATE_TIME = /^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)(:\d\d)?(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?$/;

/**
 * A date-time in the person's words, or null for any other value. One without a time zone is
 * shown as it is written; one with a time zone is shown in the person's own, which is named.
 */
function dateTimeText(value: unknown, locale: string | undefined): string | null {
  const match = typeof value === 'string' ? DATE_TIME.exec(value) : null;
  if (!match) return null;
  const [, day, minute, second = ':00', zone] = match;
  const written = new Date(`${day}T${minute}${second}Z`);
  if (Number.isNaN(written.getTime()) || !written.toISOString().startsWith(`${day}T${minute}`)) {
    return null;
  }
  const at = zone ? new Date(`${day}T${minute}${second}${zone}`) : written;
  if (Number.isNaN(at.getTime())) return null;
  const where: Intl.DateTimeFormatOptions = zone ? {} : { timeZone: 'UTC' };
  const date = at.toLocaleDateString(locale, { ...where, dateStyle: 'full' });
  const time = at.toLocaleTimeString(locale, {
    ...where,
    timeStyle: second === ':00' ? 'short' : 'medium',
  });
  const zoneName = zone
    ? new Intl.DateTimeFormat(locale, { timeZoneName: 'short' })
        .formatToParts(at)
        .find((part) => part.type === 'timeZoneName')?.value
    : undefined;
  return `${date}, ${time}${zoneName ? ` ${zoneName}` : ''}`;
}

const ID_FIELD = /(?:^|_)ids?$|[a-z0-9]Ids?$/;
/** Arguments the mail the server read stands for, or that say how to address it. */
const MAIL_FIELDS = new Set([
  'to',
  'cc',
  'bcc',
  'subject',
  'body',
  'htmlbody',
  'attachments',
  'replyall',
]);

function withFileNames(value: unknown, names: ReadonlyMap<string, string>): unknown {
  if (Array.isArray(value)) return value.map((entry) => withFileNames(entry, names));
  return typeof value === 'string' ? (names.get(value) ?? value) : value;
}

/**
 * The call as a person reads it: the email or the files the server looked up stand where the call
 * only names them by id. The arguments themselves stay whole in `toolApprovalRawParameters`.
 */
export function toolApprovalShownParameters(
  parameters: Record<string, unknown> | undefined,
  { mail, fileNames, toolName }: ToolApprovalShowing = {},
): Record<string, unknown> {
  const names = new Map(Object.entries(fileNames ?? {}));
  const event = CALENDAR_EVENT_TOOL.test(toolName ?? '');
  const named = Object.fromEntries(
    Object.entries(parameters ?? {}).map(([key, value]) => {
      const field = event ? CALENDAR_EVENT_FIELDS.get(key) : undefined;
      const shownAs = field && !Object.keys(parameters ?? {}).includes(field) ? field : key;
      return [shownAs, withFileNames(value, names)];
    }),
  );
  if (!mail) return named;
  return {
    ...(mail.to ? { to: mail.to } : {}),
    ...(mail.cc?.length ? { cc: mail.cc } : {}),
    ...(mail.bcc?.length ? { bcc: mail.bcc } : {}),
    ...(mail.subject !== null ? { subject: mail.subject } : {}),
    ...(mail.text !== null ? { body: mail.text } : {}),
    ...(mail.files?.length ? { files: mail.files } : {}),
    ...Object.fromEntries(
      Object.entries(named).filter(
        ([key]) => !ID_FIELD.test(key) && !MAIL_FIELDS.has(key.toLowerCase()),
      ),
    ),
  };
}

/** What the person must know about the email shown: each part that is missing from it. */
export function toolApprovalMailNotices(
  mail: ToolApprovalMail | undefined,
  say: ToolApprovalSay = sayToolApprovalInEnglish,
): string[] {
  if (!mail) return [];
  const service = { service: mail.service };
  const notices: string[] = [];
  if (mail.to === null || mail.cc === null || mail.bcc === null || mail.subject === null) {
    notices.push(
      mail.kind === 'draft'
        ? say(
            'approval.mail.draftUnread',
            'The recipients, subject and text could not be read from {{service}}, so nothing will be sent.',
            service,
          )
        : say(
            'approval.mail.replyUnread',
            'The recipients and subject could not be read from {{service}}, so nothing will be sent.',
            service,
          ),
    );
  } else if (mail.files === null) {
    notices.push(
      say(
        'approval.mail.filesUnread',
        'The attached files could not be read from {{service}}.',
        service,
      ),
    );
  }
  if (mail.cut) {
    notices.push(say('approval.mail.cut', 'The text is longer than what is shown here.'));
  }
  return notices;
}

export function toolApprovalParameterRows(
  parameters: Record<string, unknown> | undefined,
  read: ToolApprovalShowing = {},
): ToolApprovalParameterRow[] {
  return Object.entries(toolApprovalShownParameters(parameters, read)).map(([key, value]) => ({
    key,
    value:
      dateTimeText(value, read.locale) ??
      (read.mail ? readableValue(value) : toolApprovalParameterValue(value)),
  }));
}

export function toolApprovalRawParameters(
  parameters: Record<string, unknown> | undefined,
): string | null {
  if (!parameters || Object.keys(parameters).length === 0) return null;
  const text = JSON.stringify(parameters, null, 2);
  return text.length > MAX_RAW_PARAMETER_CHARS
    ? `${text.slice(0, MAX_RAW_PARAMETER_CHARS)}\n…`
    : text;
}

export interface ToolApprovalScopeConfirmation {
  title: string;
  message: string;
  confirmLabel: string;
}

export interface ToolApprovalSubjectNames {
  connectorName?: string;
  toolLabel?: string;
}

export function toolApprovalScopeConfirmation(
  scope: Exclude<ToolApprovalScope, 'once'>,
  label: string,
  names: ToolApprovalSubjectNames = {},
  say: ToolApprovalSay = sayToolApprovalInEnglish,
): ToolApprovalScopeConfirmation {
  if (scope === 'session') {
    return {
      title: say('approval.confirm.chatTitle', 'Allow {{label}} for the rest of this chat?', {
        label,
      }),
      message: say(
        'approval.confirm.chatText',
        '{{label}} runs in this chat without asking. It can change or delete data for good. This lasts until the chat is deleted or you reset it in Settings, Connectors.',
        { label },
      ),
      confirmLabel: say('approval.forChat', TOOL_APPROVAL_ACTION_LABELS.allowForConversation),
    };
  }
  const subject =
    names.connectorName && names.toolLabel ? `${names.toolLabel} on ${names.connectorName}` : label;
  return {
    title: say('approval.confirm.alwaysTitle', 'Always allow {{label}}?', { label: subject }),
    message: say(
      'approval.confirm.alwaysText',
      "{{label}} runs in every chat without asking, even for changes that can't be undone. Change this in Settings, Connectors.",
      { label: subject },
    ),
    confirmLabel: say('approval.always', TOOL_APPROVAL_ACTION_LABELS.alwaysAllow),
  };
}

// Each field of the wire is read on its own, so one malformed value drops only
// itself and never lends the rest of the request an unchecked meaning.
export function readToolApprovalRequestContext(raw: unknown): ToolApprovalRequestContext {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const shape = ToolApprovalRequestContextWireSchema.shape;
  const record = raw as Record<string, unknown>;
  const actionHash = shape.action_hash.safeParse(record['action_hash']);
  const reason = shape.reason.safeParse(record['reason']);
  const expiresAt = shape.expires_at.safeParse(record['expires_at']);
  const agent = shape.agent.safeParse(record['agent']);
  const computer = shape.cloud_computer.safeParse(record['cloud_computer']);
  const taskScope = shape.task_scope.safeParse(record['task_scope']);
  const mail = shape.mail.safeParse(record['mail']);
  const fileNames = shape.file_names.safeParse(record['file_names']);
  return {
    ...(actionHash.success && actionHash.data ? { actionHash: actionHash.data } : {}),
    ...(reason.success && reason.data ? { reason: reason.data } : {}),
    ...(expiresAt.success && expiresAt.data ? { expiresAt: expiresAt.data } : {}),
    ...(agent.success && agent.data ? { agent: agent.data } : {}),
    ...(computer.success && computer.data
      ? {
          cloudComputer: {
            action: computer.data.action,
            origin: computer.data.origin,
            text: computer.data.text,
            formActionOrigin: computer.data.form_action_origin,
          },
        }
      : {}),
    ...(taskScope.success && taskScope.data ? { taskScope: true as const } : {}),
    ...(mail.success && mail.data ? { mail: mail.data } : {}),
    ...(fileNames.success && fileNames.data ? { fileNames: fileNames.data } : {}),
  };
}

export function toolApprovalReasonText(
  reason: ToolApprovalRequestReason,
  agentName?: string,
  say: ToolApprovalSay = sayToolApprovalInEnglish,
): string {
  switch (reason) {
    case 'tool_set_to_ask':
      return say('approval.reason.tool_set_to_ask', 'You set this tool to Ask before it runs.');
    case 'untrusted_content_can_send':
      return say(
        'approval.reason.untrusted_content_can_send',
        'This chat contains outside content, and this action could send your data out of the chat.',
      );
    case 'always_asks':
      return say(
        'approval.reason.always_asks',
        "Spending money and deletes that can't be recovered always ask first.",
      );
    case 'cloud_computer_action':
      return say(
        'approval.reason.cloud_computer_action',
        'On the cloud computer, submitting, sending, paying and changing an account always ask first.',
      );
    case 'approval_level':
      return agentName
        ? `The approval level of ${agentName} or of your account asks before this action.`
        : 'Your approval level asks before this action.';
  }
}

const CLOUD_COMPUTER_ACTION_WORDS: Readonly<Record<CloudComputerActionClass, string>> = {
  browse: 'Opens a page',
  interact: 'Clicks or types',
  submit: 'Submits a form',
  send: 'Sends or posts',
  purchase: 'Pays or places an order',
  account_change: 'Changes an account or accepts terms',
  credential: 'Enters a password or code',
  payment_details: 'Enters card details',
  captcha: 'Answers a CAPTCHA',
  unreadable: 'Acts on a page that could not be read',
};

/**
 * The card's one-line notice for a cloud-computer step: what it does and
 * where, with the control's label attributed to the page that wrote it.
 */
export function cloudComputerApprovalNotice(
  computer: NonNullable<ToolApprovalRequestContext['cloudComputer']>,
  say: ToolApprovalSay = sayToolApprovalInEnglish,
): string {
  let action = say(
    `approval.computer.${computer.action}`,
    CLOUD_COMPUTER_ACTION_WORDS[computer.action],
  );
  if (computer.origin) {
    action = say('approval.computer.where', '{{action}} on {{site}}', {
      action,
      site: computer.origin,
    });
  }
  if (computer.text) {
    action = say('approval.computer.label', '{{action}}, labeled "{{text}}" by the page', {
      action,
      text: computer.text,
    });
  }
  if (computer.formActionOrigin && computer.formActionOrigin !== computer.origin) {
    action = say('approval.computer.to', '{{action}}, sending to {{site}}', {
      action,
      site: computer.formActionOrigin,
    });
  }
  return `${action}.`;
}

export const TOOL_APPROVAL_EXPIRED = 'This request expired. Ask again to run it.';

export const TOOL_APPROVAL_TASK_SCOPE_LABEL = TOOL_APPROVAL_ACTION_LABELS.allowForTask;

export function toolApprovalTaskScopeConfirmation(
  label: string,
  say: ToolApprovalSay = sayToolApprovalInEnglish,
): ToolApprovalScopeConfirmation {
  return {
    title: say('approval.confirm.taskTitle', 'Allow {{label}} for the rest of this task?', {
      label,
    }),
    message: say(
      'approval.confirm.taskText',
      '{{label}} runs in this task without asking. It can change or delete data for good. This ends with the task.',
      { label },
    ),
    confirmLabel: say('approval.forTask', TOOL_APPROVAL_TASK_SCOPE_LABEL),
  };
}

export interface ToolApprovalRecipient {
  field: string;
  value: string;
}

export interface ToolApprovalContent {
  field: string;
  text: string;
}

export interface ToolApprovalActionView {
  recipients: ToolApprovalRecipient[];
  content: ToolApprovalContent[];
  amounts: ToolApprovalRecipient[];
  otherRows: ToolApprovalParameterRow[];
}

const RECIPIENT_FIELDS = new Set([
  'to',
  'cc',
  'bcc',
  'recipient',
  'recipients',
  'attendees',
  'invitees',
  'participants',
  'email',
  'emails',
  'phone',
  'phone_number',
  'channel',
  'channel_id',
  'destination',
  'url',
  'webhook_url',
  'endpoint',
]);
const CONTENT_FIELDS = new Set([
  'subject',
  'title',
  'body',
  'text',
  'message',
  'content',
  'html',
  'comment',
  'description',
]);
const AMOUNT_FIELDS = new Set([
  'amount',
  'amount_cents',
  'total',
  'total_cents',
  'price',
  'price_cents',
  'cost',
]);
const CURRENCY_FIELD = 'currency';

function fullValue(value: unknown): string {
  return readableValue(value);
}

function firstTextKey(
  record: Record<string, unknown>,
  keys: readonly string[],
): string | undefined {
  return keys.find((key) => typeof record[key] === 'string' && record[key] !== '');
}

function recipientText(value: unknown): string {
  if (isPlainRecord(value)) {
    const addressKey = firstTextKey(value, ['email', 'address', 'emailAddress']);
    const nameKey = firstTextKey(value, ['displayName', 'name']);
    if (addressKey) {
      const address = String(value[addressKey]);
      const recipient = nameKey ? `${String(value[nameKey])} <${address}>` : address;
      const rest = Object.entries(value).filter(([key]) => key !== addressKey && key !== nameKey);
      const details = rest.length > 0 ? ` (${fullValue(Object.fromEntries(rest))})` : '';
      return `${withoutHiddenCharacters(recipient)}${details}`;
    }
  }
  return fullValue(value);
}

function recipientValues(value: unknown): string[] {
  if (Array.isArray(value)) return value.length > 0 ? value.flatMap(recipientValues) : ['[]'];
  if (typeof value === 'string') {
    const parts = value
      .split(/[,;]/)
      .map((part) => withoutHiddenCharacters(part.trim()))
      .filter((part) => part.length > 0);
    return parts.length > 0 ? parts : ['""'];
  }
  return [recipientText(value)];
}

/**
 * The call laid out for a person deciding on it: every recipient or destination,
 * the full content of a send and any amount, then every other parameter. Nothing
 * is shortened, because an approval covers exactly what was shown.
 */
export function toolApprovalActionView(
  parameters: Record<string, unknown> | undefined,
  read: ToolApprovalShowing = {},
): ToolApprovalActionView {
  const view: ToolApprovalActionView = { recipients: [], content: [], amounts: [], otherRows: [] };
  const entries = Object.entries(toolApprovalShownParameters(parameters, read));
  const currency = entries.find(
    ([key, value]) => key.toLowerCase() === CURRENCY_FIELD && typeof value === 'string' && value,
  );
  const hasAmount = entries.some(([key]) => AMOUNT_FIELDS.has(key.toLowerCase()));
  for (const [key, value] of entries) {
    const field = key.toLowerCase();
    if (RECIPIENT_FIELDS.has(field)) {
      for (const recipient of recipientValues(value)) {
        view.recipients.push({ field: key, value: recipient });
      }
    } else if (CONTENT_FIELDS.has(field) && typeof value === 'string') {
      view.content.push({ field: key, text: withoutHiddenCharacters(value) });
    } else if (AMOUNT_FIELDS.has(field)) {
      view.amounts.push({
        field: key,
        value: currency ? `${fullValue(value)} ${fullValue(currency[1])}` : fullValue(value),
      });
    } else if (!(hasAmount && key === currency?.[0])) {
      view.otherRows.push({ key, value: dateTimeText(value, read.locale) ?? fullValue(value) });
    }
  }
  return view;
}
