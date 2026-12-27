import { PRODUCT_BRAND, PRODUCT_NAMES } from '@agiworkforce/types';
import * as vscode from 'vscode';
import { z } from 'zod';
import { noticeText } from '../../platform/noticeText';
import { getAccountToken, getCloudWebOrigin } from '../../utils/api';
import { platformRequestHeaders } from '../../platform/platformHeaders';
import { connectionFailureMessage, readAccountRefusal } from '../../utils/accountRefusal';
import { resolveConfiguredCli } from '../../platform/config';
import {
  readableApprovalTarget,
  readCliApprovalHistory,
  type CliApprovalEntry,
} from './cliApprovalHistory';

export const SHOW_APPROVAL_HISTORY_COMMAND = 'agi-workforce.showApprovalHistory';

const APPROVAL_HISTORY_PATH = '/api/settings/approvals';

const ApprovalHistorySchema = z.object({
  approvals: z.array(
    z.object({
      id: z.string(),
      toolName: z.string(),
      decision: z.enum(['approved', 'rejected']),
      conversationId: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
});

interface HistoryItem extends vscode.QuickPickItem {
  conversationId?: string;
  at: number;
}

const CLI_HISTORY_LIMIT = 50;

function when(iso: string): string {
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? iso : new Date(parsed).toLocaleString();
}

function instant(iso: string): number {
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? 0 : parsed;
}

const CLI_DECISION_LABEL: Readonly<Record<CliApprovalEntry['decision'], [string, string]>> = {
  approved: ['check', 'Approved'],
  denied: ['x', 'Denied'],
  'blocked by rule': ['shield', 'Blocked by a rule'],
};

function cliItem(entry: CliApprovalEntry): HistoryItem {
  const [icon, word] = CLI_DECISION_LABEL[entry.decision];
  return {
    label: `$(${icon}) ${entry.toolName}`,
    description: `${word}, ${when(entry.timestamp)}`,
    detail:
      entry.reason === undefined
        ? readableApprovalTarget(entry.target)
        : `${readableApprovalTarget(entry.target)} (${entry.reason})`,
    at: instant(entry.timestamp),
  };
}

export interface ApprovalHistorySources {
  /** The decisions the AGI CLI recorded on this computer; undefined when it cannot be read. */
  readCli?: () => Promise<readonly CliApprovalEntry[] | undefined>;
}

export async function showApprovalHistory(
  secrets: vscode.SecretStorage,
  sources: ApprovalHistorySources = {},
): Promise<void> {
  const readCli =
    sources.readCli ?? (() => readCliApprovalHistory(resolveConfiguredCli(), CLI_HISTORY_LIMIT));
  const origin = getCloudWebOrigin();
  const [local, account] = await Promise.all([
    readCli().catch(() => undefined),
    loadAccountHistory(secrets, origin),
  ]);

  if (local === undefined && account.kind === 'failed') {
    void vscode.window.showErrorMessage(
      noticeText(
        `${PRODUCT_NAMES.code}: approval history could not be loaded, ${account.message}.`,
      ),
    );
    return;
  }
  if (local === undefined && account.kind === 'signed-out') {
    void vscode.window.showInformationMessage(
      `${PRODUCT_NAMES.code}: the AGI CLI could not be read, so there is no approval history to show here. Install it or set agiWorkforce.cliPath, or sign in to AGI Cloud to see the approvals you decided on your other devices.`,
    );
    return;
  }

  const rows: HistoryItem[] = [
    ...(local ?? []).map(cliItem),
    ...(account.kind === 'ok'
      ? account.approvals.map<HistoryItem>((entry) => ({
          label: `$(${entry.decision === 'approved' ? 'check' : 'x'}) ${entry.toolName}`,
          description: `${entry.decision === 'approved' ? 'Approved' : 'Denied'}, ${when(entry.createdAt)}, your account`,
          at: instant(entry.createdAt),
          ...(entry.conversationId === null
            ? {}
            : { detail: 'Open the conversation', conversationId: entry.conversationId }),
        }))
      : []),
  ].sort((left, right) => right.at - left.at);
  const notes: vscode.QuickPickItem[] = [];
  if (account.kind === 'failed') {
    notes.push({
      label: `$(warning) Your account's history could not be loaded, ${account.message}`,
    });
  }
  const items: vscode.QuickPickItem[] =
    rows.length === 0
      ? [{ label: '$(circle-slash) No approvals decided yet' }, ...notes]
      : [...rows, ...notes];
  const picked = (await vscode.window.showQuickPick(items, {
    title: `${PRODUCT_NAMES.code}, Approval history`,
    placeHolder: 'Approvals you decided on this computer and in your account, newest first',
    matchOnDescription: true,
    matchOnDetail: true,
  })) as HistoryItem | undefined;
  if (picked?.conversationId !== undefined) {
    await vscode.env.openExternal(
      vscode.Uri.parse(
        `${origin}/chat/${encodeURIComponent(picked.conversationId)}?from=vscode-extension`,
      ),
    );
  }
}

type AccountHistory =
  | { kind: 'signed-out' }
  | { kind: 'failed'; message: string }
  | { kind: 'ok'; approvals: z.infer<typeof ApprovalHistorySchema>['approvals'] };

async function loadAccountHistory(
  secrets: vscode.SecretStorage,
  origin: string,
): Promise<AccountHistory> {
  const token = await getAccountToken(secrets);
  if (token === undefined || token === '') return { kind: 'signed-out' };
  try {
    const response = await fetch(`${origin}${APPROVAL_HISTORY_PATH}`, {
      headers: { Authorization: `Bearer ${token}`, ...platformRequestHeaders() },
    });
    if (!response.ok) {
      const refusal = await readAccountRefusal(response);
      throw new Error(refusal?.message ?? `${PRODUCT_BRAND} answered HTTP ${response.status}`);
    }
    return { kind: 'ok', approvals: ApprovalHistorySchema.parse(await response.json()).approvals };
  } catch (error) {
    return {
      kind: 'failed',
      message:
        connectionFailureMessage(error) ?? (error instanceof Error ? error.message : String(error)),
    };
  }
}
