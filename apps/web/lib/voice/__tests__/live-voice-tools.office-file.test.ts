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

const { liveVoiceTextFilesOnly, resolveLiveVoiceFunctionTools } =
  await import('../live-voice-tools');
const { TEXT_FILE_FORMATS } = await import('@/lib/services/managed-office-file-service');

const BACKEND_MODEL = getModelMetadataById(getRoutingSlotModel('voice_live_backend'))!;

async function offeredFormats(planTier: string | null): Promise<unknown> {
  const offered = await resolveLiveVoiceFunctionTools({
    db: {} as DatabaseAdapter,
    userId: 'user-1',
    organizationId: null,
    planTier,
    backendModel: BACKEND_MODEL,
    connectorsAllowed: false,
    clientHandoffs: [],
  });
  const tool = offered.tools.find((entry) => entry['name'] === MANAGED_OFFICE_FILE_TOOL_NAME) as
    { parameters: { properties: { format: { enum: unknown } } } } | undefined;
  return tool?.parameters.properties.format.enum;
}

describe('the file tool a live voice session is offered', () => {
  it('offers the Free plan only text files, as chat does', async () => {
    await expect(offeredFormats('free')).resolves.toEqual([...TEXT_FILE_FORMATS]);
  });

  it('offers a paid plan Office and PDF files', async () => {
    const formats = (await offeredFormats('premium')) as string[];
    expect(formats).toEqual(expect.arrayContaining(['docx', 'pdf']));
  });

  it('holds an unknown or missing plan to text files', () => {
    expect(liveVoiceTextFilesOnly(null)).toBe(true);
    expect(liveVoiceTextFilesOnly('not-a-plan')).toBe(true);
    expect(liveVoiceTextFilesOnly('free')).toBe(true);
    expect(liveVoiceTextFilesOnly('premium')).toBe(false);
  });
});
