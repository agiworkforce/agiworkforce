import { describe, expect, it, vi } from 'vitest';

type ReportServiceModule = typeof import('@/lib/services/research-report-service');
type NotificationModule = typeof import('@/lib/services/agent-notification-service');

const mocks = vi.hoisted(() => ({ saveReport: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/services/research-report-service', async (importOriginal) => ({
  ...(await importOriginal<ReportServiceModule>()),
  saveResearchReport: mocks.saveReport,
}));
vi.mock('@/lib/services/agent-notification-service', async (importOriginal) => ({
  ...(await importOriginal<NotificationModule>()),
  notifyResearchReportSettled: vi.fn(async () => undefined),
}));

import {
  connectorToolPermissionsFromEntries,
  LOCKED_DOWN_CONNECTOR_TOOL_PERMISSIONS,
} from '../connector-tool-permissions';
import { buildResearchRunOptions, scopeResearchConnectors } from '../research-run-options';
import type { ProcessedRequest } from '../request-processor';

type ResearchTurn = Parameters<typeof scopeResearchConnectors>[0];

function turn(overrides: {
  picked: string[];
  disabled?: string[];
  temporary?: boolean;
}): ResearchTurn {
  return {
    chatRequest: {
      disabled_connector_ids: overrides.disabled,
    } as ProcessedRequest['chatRequest'],
    conversationIsTemporary: overrides.temporary ?? false,
    researchSources: { connectors: overrides.picked } as ProcessedRequest['researchSources'],
  };
}

describe('scopeResearchConnectors', () => {
  it('does not read a picked connector this chat switched off', () => {
    const scoped = scopeResearchConnectors(
      turn({ picked: ['notion', 'linear'], disabled: ['notion'] }),
      connectorToolPermissionsFromEntries([]),
    );

    expect(scoped.connectorIds).toEqual(['linear']);
    expect(scoped.permissions.isConnectorToolDenied('notion', 'search')).toBe(true);
  });

  it('reads nothing from connectors under lockdown', () => {
    const scoped = scopeResearchConnectors(
      turn({ picked: ['notion'] }),
      LOCKED_DOWN_CONNECTOR_TOOL_PERMISSIONS,
    );

    expect(scoped.connectorIds).toEqual([]);
  });

  it('turns a saved allow into an ask in a temporary chat', () => {
    const scoped = scopeResearchConnectors(
      turn({ picked: ['notion'], temporary: true }),
      connectorToolPermissionsFromEntries([
        { connectorId: 'notion', toolName: 'search', level: 'allow' },
      ]),
    );

    expect(scoped.connectorIds).toEqual(['notion']);
    expect(scoped.permissions.levelForConnectorTool('notion', 'search')).toBe('ask');
  });
});

describe('buildResearchRunOptions', () => {
  it('saves the report under the model that wrote it, not the one that failed', async () => {
    mocks.saveReport.mockImplementation(async (_db: unknown, report: object) => ({
      id: 'report-1',
      ...report,
    }));
    const requestFor = (model: string, provider: string) =>
      ({ requestId: 'req-1', chatRequest: { model }, provider }) as unknown as ProcessedRequest;
    const rescued = requestFor('model-that-answered', 'provider-b');
    const options = buildResearchRunOptions({
      processed: requestFor('model-that-failed', 'provider-a'),
      userId: 'user-1',
      runId: 'run-1',
      db: {} as never,
      connectorIds: [],
      fileSources: [],
      connectorPermissions: connectorToolPermissionsFromEntries([]),
      toolApprovalPolicy: 'auto_safe' as never,
      signal: new AbortController().signal,
      failover: { next: () => ({ processed: rescued }) as never },
      onReportStored: () => undefined,
    });
    const report = { title: 'T', query: 'Q', status: 'completed', sourcesConsulted: 0 } as never;

    await options.persistReport?.(report);
    expect(mocks.saveReport.mock.lastCall?.[1]).toMatchObject({
      model: 'model-that-failed',
      provider: 'provider-a',
    });

    expect(options.failover?.next(new Error('overloaded'), undefined as never)).toBeTruthy();
    await options.persistReport?.(report);
    expect(mocks.saveReport.mock.lastCall?.[1]).toMatchObject({
      model: 'model-that-answered',
      provider: 'provider-b',
    });
  });
});
