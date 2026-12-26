import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { z } from 'zod';

import { logger } from '@/lib/logger';
import {
  accountOverviewTool,
  billingSubscriptionTool,
  integrationsStatusTool,
  usageLimitsTool,
} from './read/account';
import { billingPaymentFailuresTool, billingTransactionsTool } from './read/billing';
import { problemsStatusTool } from './read/problems';
import {
  diagnosticsRecentErrorsTool,
  priorConversationsTool,
  serviceStatusTool,
} from './read/service';
import { refundEligibilityTool, refundRequestTool, refundStatusTool } from './propose/refund';
import { resyncSubscriptionTool } from './propose/resync';
import {
  cancelAtPeriodEndTool,
  planChangePreviewTool,
  resumeSubscriptionTool,
} from './propose/subscription';
import { claimToolRun, recordRefusedToolRun, settleToolRun } from './recorder';
import { redactFindings, redactSummary } from './redaction';
import { resolveToolSubject } from './subject';
import {
  SupportToolRefusal,
  type SupportToolContext,
  type SupportToolDefinition,
  type SupportToolDefinitionView,
  type SupportToolInvokeOptions,
  type SupportToolInvoker,
  type SupportToolOutcome,
  type SupportToolResult,
  type SupportToolSubject,
  type SupportToolViewer,
} from './types';

const TOOL_NAME = /^[a-z][a-z0-9_.]{0,63}$/;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{8,120}$/;

type AnyTool = SupportToolDefinition<any>;

const registeredTools: readonly AnyTool[] = [
  accountOverviewTool,
  billingSubscriptionTool,
  billingTransactionsTool,
  billingPaymentFailuresTool,
  usageLimitsTool,
  integrationsStatusTool,
  serviceStatusTool,
  diagnosticsRecentErrorsTool,
  priorConversationsTool,
  problemsStatusTool,
  refundEligibilityTool,
  refundStatusTool,
  refundRequestTool,
  planChangePreviewTool,
  cancelAtPeriodEndTool,
  resumeSubscriptionTool,
  resyncSubscriptionTool,
];

export function supportToolNames(): string[] {
  return registeredTools.map((tool) => tool.name);
}

function findTool(name: string): AnyTool | null {
  return registeredTools.find((tool) => tool.name === name) ?? null;
}

function viewerMayUse(
  tool: AnyTool,
  viewer: SupportToolViewer,
  subject: SupportToolSubject,
): boolean {
  // Specialists investigate; only the customer's own turn may offer a card the customer confirms.
  if (viewer.kind === 'staff' && tool.kind !== 'read') return false;
  if (tool.needsAccount && subject.accountUserId === null) return false;
  return true;
}

function jsonSchemaOf(tool: AnyTool): Readonly<Record<string, unknown>> {
  const schema = z.toJSONSchema(tool.input, { target: 'draft-2020-12' }) as Record<string, unknown>;
  const { $schema: _ignored, ...rest } = schema;
  return rest;
}

function toView(tool: AnyTool): SupportToolDefinitionView {
  return {
    name: tool.name,
    kind: tool.kind,
    description: tool.description,
    inputSchema: jsonSchemaOf(tool),
  };
}

function refusalCodeOf(error: unknown): { code: string; message: string } | null {
  return error instanceof SupportToolRefusal ? { code: error.code, message: error.message } : null;
}

export interface CreateSupportToolInvokerInput {
  /** The service connection: support_tool_runs is not readable by the user-context role. */
  db: DatabaseAdapter;
  conversationId: string;
  viewer: SupportToolViewer;
  now?: () => Date;
}

/**
 * The only way the assistant or the desk runs a tool. Bound to one
 * conversation, whose owner it verifies from the conversation row; every run,
 * refused ones included, lands in support_tool_runs with a redacted finding.
 */
export async function createSupportToolInvoker(
  input: CreateSupportToolInvokerInput,
): Promise<SupportToolInvoker> {
  const subject = await resolveToolSubject(input.db, input.conversationId, input.viewer);
  const clock = input.now ?? (() => new Date());
  const contextOf = (): SupportToolContext => ({
    db: input.db,
    viewer: input.viewer,
    subject,
    now: clock(),
  });

  const refuse = async (
    tool: string,
    kind: AnyTool['kind'],
    code: string,
    summary: string,
  ): Promise<SupportToolResult> => {
    const runId = await recordRefusedToolRun(input.db, {
      conversationId: subject.conversationId,
      ticketId: subject.ticketId,
      viewer: input.viewer,
      tool: TOOL_NAME.test(tool) ? tool : 'unknown',
      kind,
      summary,
      errorCode: code,
    });
    return { runId, tool, status: 'refused', summary, findings: {}, errorCode: code };
  };

  return {
    conversationId: subject.conversationId,

    definitions(): SupportToolDefinitionView[] {
      return registeredTools
        .filter((tool) => viewerMayUse(tool, input.viewer, subject))
        .map(toView);
    },

    async invoke(
      name: string,
      rawInput: unknown,
      options: SupportToolInvokeOptions,
    ): Promise<SupportToolResult> {
      const tool = typeof name === 'string' ? findTool(name) : null;
      if (!tool) {
        return refuse(
          String(name).slice(0, 64),
          'read',
          'unknown_tool',
          'There is no such support tool.',
        );
      }
      if (!IDEMPOTENCY_KEY.test(options?.idempotencyKey ?? '')) {
        return refuse(
          tool.name,
          tool.kind,
          'invalid_idempotency_key',
          'The tool call had no valid key, so nothing ran.',
        );
      }
      if (input.viewer.kind === 'staff' && tool.kind !== 'read') {
        return refuse(
          tool.name,
          tool.kind,
          'not_for_staff',
          'Only the customer can be offered this action.',
        );
      }
      if (tool.needsAccount && subject.accountUserId === null) {
        return refuse(
          tool.name,
          tool.kind,
          'sign_in_required',
          'This needs the customer to be signed in to the account it is about.',
        );
      }
      const parsed = tool.input.safeParse(rawInput ?? {});
      if (!parsed.success) {
        return refuse(
          tool.name,
          tool.kind,
          'invalid_input',
          'The tool call was not valid, so nothing ran.',
        );
      }

      const claim = await claimToolRun(input.db, {
        conversationId: subject.conversationId,
        ticketId: subject.ticketId,
        viewer: input.viewer,
        tool: tool.name,
        kind: tool.kind,
        idempotencyKey: options.idempotencyKey,
      });
      if (claim.kind === 'in_progress') {
        return {
          runId: claim.row.id,
          tool: tool.name,
          status: 'refused',
          summary: 'That check is still running.',
          findings: {},
          errorCode: 'in_progress',
        };
      }
      if (claim.kind === 'replay') {
        const row = claim.row;
        const status = row.status === 'pending' ? 'failed' : row.status;
        const proposal =
          status === 'succeeded' && tool.rebuildProposal
            ? await tool.rebuildProposal(contextOf(), row.findings ?? {})
            : undefined;
        return {
          runId: row.id,
          tool: tool.name,
          status,
          summary: row.summary,
          findings: row.findings ?? {},
          ...(proposal ? { proposal } : {}),
          ...(row.error_code ? { errorCode: row.error_code } : {}),
          replayed: true,
        };
      }

      let outcome: SupportToolOutcome;
      try {
        outcome = await tool.run(contextOf(), parsed.data);
      } catch (error) {
        const refusal = refusalCodeOf(error);
        if (!refusal) {
          logger.error(
            { error, tool: tool.name, conversationId: subject.conversationId },
            'Support tool failed',
          );
        }
        outcome = refusal
          ? { status: 'refused', summary: refusal.message, findings: {}, errorCode: refusal.code }
          : {
              status: 'failed',
              summary: 'This could not be checked right now, so nothing about it is verified.',
              findings: {},
              errorCode: 'tool_failed',
            };
      }

      const findings = redactFindings(outcome.findings);
      const summary = redactSummary(outcome.summary);
      await settleToolRun(input.db, {
        runId: claim.runId,
        conversationId: subject.conversationId,
        status: outcome.status,
        summary,
        findings,
        errorCode: outcome.errorCode ?? null,
      });
      return {
        runId: claim.runId,
        tool: tool.name,
        status: outcome.status,
        summary,
        findings,
        ...(outcome.proposal ? { proposal: outcome.proposal } : {}),
        ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
      };
    },
  };
}
