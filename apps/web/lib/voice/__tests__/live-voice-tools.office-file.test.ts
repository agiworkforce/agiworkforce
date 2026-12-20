// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MANAGED_OFFICE_FILE_TOOL_NAME } from '@agiworkforce/cloud-contracts';
import { getModelMetadataById, getRoutingSlotModel } from '@agiworkforce/types';

type PermissionsModule =
  typeof import('@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions');

type E2BGateModule = typeof import('@/lib/e2b/gate');

vi.mock('server-only', () => ({}));
vi.mock(
  '@/app/api/llm/v1/chat/completions/lib/connector-tool-permissions',
  async (importOriginal) => ({
    ...(await importOriginal<PermissionsModule>()),
    loadConnectorToolPermissions: async () => ({
      isDenied: () => false,
      isConnectorToolDenied: () => false,
    }),
  }),
);
vi.mock('@/lib/e2b/gate', async (importOriginal) => ({
  ...(await importOriginal<E2BGateModule>()),
  e2bProvisioningReady: () => false,
}));

const { resolveLiveVoiceFunctionTools } = await import('../live-voice-tools');
const { createManagedOfficeFileToolDefinition } =
  await import('@/lib/services/managed-office-file-service');

const CHAT_FILE_TOOL = createManagedOfficeFileToolDefinition().function;

const BACKEND_MODEL = getModelMetadataById(getRoutingSlotModel('voice_live_backend'))!;

async function offeredFileTool(planTier: string): Promise<Record<string, unknown> | undefined> {
  const offered = await resolveLiveVoiceFunctionTools({
    db: {} as DatabaseAdapter,
    userId: 'user-1',
    organizationId: null,
    planTier,
    backendModel: BACKEND_MODEL,
    connectorsAllowed: false,
    clientHandoffs: [],
  });
  return offered.tools.find((entry) => entry['name'] === MANAGED_OFFICE_FILE_TOOL_NAME);
}

describe('the file tool a live voice session is offered', () => {
  it.each(['free', 'premium'])('offers the %s plan the file tool chat offers', async (plan) => {
    const tool = await offeredFileTool(plan);

    expect(tool).toMatchObject({
      description: CHAT_FILE_TOOL.description,
      parameters: CHAT_FILE_TOOL.parameters,
    });
    expect(
      (tool?.['parameters'] as { properties: { format: { enum: string[] } } }).properties.format
        .enum,
    ).toEqual(expect.arrayContaining(['docx', 'pptx', 'xlsx', 'pdf']));
  });
});
