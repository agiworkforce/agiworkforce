import {
  describeMcpTool,
  mcpToolQuestion,
  type ToolApprovalSay,
} from '@agiworkforce/cloud-contracts';
import { toolApprovalFieldLabel } from '@agiworkforce/types';
import { toolApprovalLabel } from '@/lib/tool-copy';

const TRANSLATED_TOOLS: ReadonlySet<string> = new Set([
  'web_search',
  'url_fetch',
  'execute_code',
  'run_command',
  'write_file',
  'edit_file',
  'delete_file',
  'save_memory',
  'create_schedule',
  'generate_image',
]);

const TRANSLATED_FIELDS: ReadonlySet<string> = new Set([
  'to',
  'cc',
  'bcc',
  'files',
  'subject',
  'body',
  'title',
  'name',
  'date',
  'path',
  'query',
  'description',
  'starts',
  'ends',
]);

export interface ApprovalWords {
  toolName: string;
  /** The action by name, for the buttons and the confirmations. */
  label: string;
  /** What the person is asked. */
  question: string;
  connectorName?: string;
  toolLabel?: string;
}

export function approvalWords(toolName: string, say: ToolApprovalSay): ApprovalWords {
  const described = describeMcpTool(toolName);
  if (described) {
    return {
      toolName,
      label: described.label,
      question: mcpToolQuestion(described, say),
      connectorName: described.serverLabel,
      toolLabel: described.toolLabel,
    };
  }
  const label = toolApprovalLabel(toolName) ?? toolName;
  const key = TRANSLATED_TOOLS.has(toolName)
    ? `approval.tool.${toolName}`
    : 'approval.question.tool';
  return {
    toolName,
    label,
    question: say(key, '{{question}}', { question: `${label}?`, tool: label }),
  };
}

export function approvalField(field: string, say: ToolApprovalSay): string {
  return TRANSLATED_FIELDS.has(field)
    ? say(`approval.field.${field}`, field)
    : toolApprovalFieldLabel(field);
}
