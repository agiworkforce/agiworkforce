import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  connectorIdsReadGoogleUserData,
  markConversationGoogleUserData,
} from '@/lib/connectors/google-user-data';
import { researchNextRoundMicrousd } from '@/lib/billing/credit-estimates';
import { logger } from '@/lib/logger';
import { spendShortfall } from '@/lib/server/spendable-credits';
import { notifyResearchReportSettled } from '@/lib/services/agent-notification-service';
import {
  isCloudAgentRunCancellationRequested,
  isCloudAgentRunPauseRequested,
  takeCloudAgentRunSteers,
} from '@/lib/services/cloud-agent-run-service';
import { readResearchConnectorSources } from '@/lib/services/research-connector-source-service';
import { fileResearchReport } from '@/lib/services/research-report-library';
import {
  saveResearchReport,
  type PersistedResearchReport,
} from '@/lib/services/research-report-service';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import {
  researchReportFilename,
  researchReportToMarkdown,
} from '@agiworkforce/unified-chat/research-report';

import {
  scopeConnectorPermissionsToTurn,
  withoutStandingApprovals,
  type ConnectorToolPermissions,
} from './connector-tool-permissions';
import type { ProcessedRequest } from './request-processor';
import type { ResearchLoopOptions } from './research-loop';
import type { ResearchFileOutcome, ResearchFileSource } from './research-sources';
import type { ToolLoopFailoverPlan } from './tool-loop';

export interface ResearchRunContext {
  processed: ProcessedRequest;
  userId: string;
  runId: string;
  db: DatabaseAdapter;
  connectorIds: readonly string[];
  fileSources: readonly ResearchFileSource[];
  /** Set when the person chose their files as a source. */
  fileOutcome?: ResearchFileOutcome | undefined;
  connectorPermissions: ConnectorToolPermissions;
  toolApprovalPolicy: ToolApprovalPolicy;
  signal: AbortSignal;
  failover: ToolLoopFailoverPlan;
  onCancellationRequested?: () => void;
  onReportStored: (report: PersistedResearchReport) => void;
  onPlanProposed?: ResearchLoopOptions['onPlanProposed'];
}

/**
 * The verdicts a research turn reads connectors under, and the picked
 * connectors it may read: the same per-chat switches and temporary-chat rules
 * as an ordinary turn, so a connector switched off for the chat is not read
 * because the plan card still lists it.
 */
export function scopeResearchConnectors(
  processed: Pick<ProcessedRequest, 'chatRequest' | 'conversationIsTemporary' | 'researchSources'>,
  saved: ConnectorToolPermissions,
): { permissions: ConnectorToolPermissions; connectorIds: string[] } {
  const permissions = scopeConnectorPermissionsToTurn(saved, {
    temporary: processed.conversationIsTemporary === true,
    disabledConnectorIds: processed.chatRequest.disabled_connector_ids,
  });
  return {
    permissions,
    connectorIds: (processed.researchSources?.connectors ?? []).filter(
      (connectorId) => !permissions.isConnectorDenied(connectorId),
    ),
  };
}

const REPORT_MIME_TYPE = 'text/markdown';

/** The plan card's "Save the finished report to my library". The report itself is already stored. */
async function keepReportInLibrary(
  { processed, userId, db }: ResearchRunContext,
  report: PersistedResearchReport,
): Promise<void> {
  if (report.status !== 'completed' || report.deliverable?.saveToLibrary !== true) return;
  const outcome = await fileResearchReport(db, report.id, {
    userId,
    organizationId: processed.organizationId ?? null,
    data: Buffer.from(researchReportToMarkdown(report), 'utf8'),
    mimeType: REPORT_MIME_TYPE,
    filename: `${researchReportFilename(report)}.md`,
    provider: processed.provider,
    origin: 'research_report',
    ...(processed.conversationId ? { conversationId: processed.conversationId } : {}),
  });
  if (outcome.ok) return;
  logger.error(
    { requestId: processed.requestId, reason: outcome.reason },
    'A research report could not be kept in the library',
  );
}

export function buildResearchRunOptions(context: ResearchRunContext): ResearchLoopOptions {
  const { processed, userId, runId, db } = context;
  const resume = processed.researchResume;
  const connectorIds = [...context.connectorIds];
  // The run may move to another model partway; the report names the one that wrote it.
  let serving = processed;
  return {
    persistReport: async (report) => {
      const stored: PersistedResearchReport = {
        ...(await saveResearchReport(db, {
          userId,
          requestId: processed.requestId,
          conversationId: processed.conversationId ?? null,
          model: serving.chatRequest.model,
          provider: serving.provider,
          ...report,
        })),
        deliverable: report.deliverable,
        sourceSelection: report.sourceSelection,
      };
      context.onReportStored(stored);
      await notifyResearchReportSettled(db, {
        userId,
        reportId: stored.id,
        requestId: processed.requestId,
        title: stored.title || stored.query,
        status: stored.status,
        sourcesConsulted: stored.sourcesConsulted,
      });
      await keepReportInLibrary(context, stored).catch((error: unknown) => {
        logger.error(
          { error, requestId: processed.requestId },
          'A research report could not be kept in the library',
        );
      });
      return stored;
    },
    ...(resume
      ? {
          priorSources: resume.sources.map((source) => ({
            url: source.url,
            title: source.title ?? source.url,
            ...(source.snippet ? { snippet: source.snippet } : {}),
            ...(source.retrieved_at ? { retrievedAt: source.retrieved_at } : {}),
          })),
          priorSteps: resume.steps,
          approvedPlan: resume.approvedSteps,
          deliverable: resume.deliverable,
          ...(resume.guidance ? { guidance: resume.guidance } : {}),
        }
      : {}),
    requirePlanApproval: (resume?.approvedSteps.length ?? 0) === 0,
    ...(context.onPlanProposed ? { onPlanProposed: context.onPlanProposed } : {}),
    domainPolicy: processed.webSearchDomainPolicy ?? null,
    sources: {
      files: processed.researchSources?.files ?? false,
      allowDomains: processed.researchSources?.allowDomains ?? [],
      denyDomains: processed.researchSources?.denyDomains ?? [],
      connectors: connectorIds,
    },
    ...(connectorIds.length > 0
      ? {
          readConnectorSources: async (queries: readonly string[]) => {
            if (
              processed.conversationId &&
              (await connectorIdsReadGoogleUserData(
                db,
                userId,
                processed.organizationId ?? null,
                connectorIds,
              ))
            ) {
              await markConversationGoogleUserData(db, userId, processed.conversationId);
            }
            return readResearchConnectorSources({
              userId,
              organizationId: processed.organizationId ?? null,
              planTier: processed.subscriptionTier ?? null,
              allowSelective: !processed.agentTurn,
              connectorIds,
              queries,
              isToolDenied: context.connectorPermissions.isConnectorToolDenied,
              googleUserDataRouted: processed.googleUserData === true,
              signal: context.signal,
            });
          },
        }
      : {}),
    fileSources: context.fileSources,
    ...(context.fileOutcome ? { fileOutcome: context.fileOutcome } : {}),
    toolApprovalPolicy: context.toolApprovalPolicy,
    connectorPermissions: processed.conversationIsTemporary
      ? withoutStandingApprovals(context.connectorPermissions)
      : context.connectorPermissions,
    isCancellationRequested: async () => {
      const cancelled = await isCloudAgentRunCancellationRequested(db, { userId, runId });
      if (cancelled) context.onCancellationRequested?.();
      return cancelled;
    },
    isPauseRequested: () => isCloudAgentRunPauseRequested(db, { userId, runId }),
    nextRoundShortfall: async () => {
      const microusd = researchNextRoundMicrousd(processed.chatRequest.model);
      if (microusd === null) return null;
      return spendShortfall(db, {
        userId,
        planTier: processed.subscriptionTier,
        isFlagship: processed.isFlagshipRequest,
        microusd,
        onCredits:
          processed.creditFunded === true || processed.managedUsage?.fundedByUsageCredits === true,
      });
    },
    takeSteerMessages: () =>
      takeCloudAgentRunSteers(db, {
        userId,
        organizationId: processed.organizationId ?? null,
        runId,
      }),
    signal: context.signal,
    failover: {
      next: (...failure) => {
        const attempt = context.failover.next(...failure);
        if (attempt) serving = attempt.processed;
        return attempt;
      },
    },
  };
}
