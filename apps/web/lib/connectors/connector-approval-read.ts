import 'server-only';

import type { ToolApprovalMail } from '@agiworkforce/cloud-contracts';

import {
  GMAIL_CONNECTOR_ID,
  GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION,
  draftFileNames,
} from '@/lib/connectors/gmail-actions';
import { readGmailApprovalMail, unreadGmailMail } from '@/lib/connectors/gmail-approval-mail';
import { gmailMailById, sendsMailById } from '@/lib/connectors/gmail-mail-by-id';
import { connectorAccountAddresses } from '@/lib/connectors/oauth-store';
import { logger } from '@/lib/logger';
import { callConnectorServerTool, type ConnectorServerToolCall } from '@/lib/user-connector-tools';

/** The person is waiting for the question, so it is asked without what takes longer. */
const READ_TIMEOUT_MS = 8_000;
const MAX_FILE_NAME_CHARS = 255;

export interface ConnectorApprovalRead {
  mail?: ToolApprovalMail;
  fileNames?: Record<string, string>;
  /** Names exactly what was shown; the call runs only while the service still holds it. */
  contentHash?: string;
}

function withinTime(call: ConnectorServerToolCall): ConnectorServerToolCall {
  const deadline = Date.now() + READ_TIMEOUT_MS;
  return async (toolName, args) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('The connector did not answer in time.')),
        Math.max(0, deadline - Date.now()),
      );
    });
    try {
      return await Promise.race([call(toolName, args), late]);
    } finally {
      clearTimeout(timer);
    }
  };
}

/**
 * What stands behind the ids of a connector call, read at the moment its question is asked. It is
 * shown to the person only and never reaches the model.
 */
export async function readConnectorApproval(input: {
  userId: string;
  organizationId: string | null;
  serverId: string;
  toolName: string;
  args: Record<string, unknown>;
}): Promise<ConnectorApprovalRead> {
  const { userId, organizationId, serverId, toolName, args } = input;
  if (serverId !== GMAIL_CONNECTOR_ID) return {};
  try {
    if (toolName === GMAIL_CREATE_DRAFT_WITH_ATTACHMENTS_ACTION) {
      const names = Object.entries(await draftFileNames(userId, organizationId, args));
      if (names.length === 0) return {};
      return {
        fileNames: Object.fromEntries(
          names.map(([reference, name]) => [reference, name.slice(0, MAX_FILE_NAME_CHARS)]),
        ),
      };
    }
    if (!sendsMailById(serverId, toolName, args)) return {};
    const call = withinTime((name, input) =>
      callConnectorServerTool(userId, serverId, name, input),
    );
    const replies = gmailMailById(toolName, args) === 'reply';
    const own = replies ? await connectorAccountAddresses(userId, serverId) : [];
    return await readGmailApprovalMail(toolName, args, call, own);
  } catch (error) {
    logger.warn({ error, serverId, toolName }, '[connector-approval] the call was not read');
    return sendsMailById(serverId, toolName, args) ? { mail: unreadGmailMail(toolName, args) } : {};
  }
}
