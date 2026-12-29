import { describe, expect, it } from 'vitest';
import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { listRetiredModels } from '@agiworkforce/model-registry';
import {
  DEFAULT_WORKSPACE_CONTROLS,
  getModelMetadataById,
  isModelLive,
  listChatModels,
  resolveRetiredModelSuccessor,
  type ResolvedWorkspaceControls,
} from '@agiworkforce/types';
import {
  applyWorkspaceDefaultModel,
  withoutWorkspaceDisabledDeviceCapabilities,
  workspaceFeaturesForChatRequest,
} from './request-processor';

function controls(overrides: Partial<ResolvedWorkspaceControls> = {}): ResolvedWorkspaceControls {
  return { ...DEFAULT_WORKSPACE_CONTROLS, appliedOverrideIds: [], ...overrides };
}

const DEVICE_HOST = {
  deviceId: 'device-1',
  deviceName: 'Laptop',
  platform: 'darwin',
  appVersion: '1.0.0',
  capabilities: ['filesystem.read', 'computer.use'] as const,
  roots: [],
};

describe('workspaceFeaturesForChatRequest', () => {
  it('names the governed features a chat turn reaches', () => {
    expect(
      workspaceFeaturesForChatRequest(
        { work_mode: 'agiwork', research: true, skill_name: 'release-notes', tools: undefined },
        'web',
      ),
    ).toEqual(['work', 'research', 'skills']);
  });

  it('treats client tools from the Chrome extension as the Browser feature', () => {
    expect(
      workspaceFeaturesForChatRequest(
        { tools: [{ type: 'function', function: { name: 'click' } }] } as never,
        'chrome',
      ),
    ).toEqual(['browser']);
    expect(workspaceFeaturesForChatRequest({ tools: [] } as never, 'chrome')).toEqual([]);
  });

  it('asks for nothing on a plain chat turn', () => {
    expect(workspaceFeaturesForChatRequest({} as never, 'web')).toEqual([]);
  });
});

const answersOnlyByName = (provider: string) => AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS.has(provider);
const WORKSPACE_DEFAULT = listChatModels().find(
  (model) => isModelLive(model) && !answersOnlyByName(model.provider),
)!.id;
const NAMED_ONLY_DEFAULTS = listChatModels()
  .filter((model) => isModelLive(model) && answersOnlyByName(model.provider))
  .map((model) => model.id);
const retiredIds = listRetiredModels().map((model) => model.id);
const RETIRED_WITH_SUCCESSOR = retiredIds.find((id) => resolveRetiredModelSuccessor(id))!;
const RETIRED_FOR_GOOD = retiredIds.find(
  (id) => !getModelMetadataById(id) && !resolveRetiredModelSuccessor(id),
)!;

const noPolicy = async () => ({ readable: true as const, policy: null });

describe('applyWorkspaceDefaultModel', () => {
  it('replaces Auto with the workspace default model', async () => {
    const request = { model: 'auto' };
    await applyWorkspaceDefaultModel(
      request,
      controls({ defaultModelId: WORKSPACE_DEFAULT }),
      noPolicy,
    );
    expect(request.model).toBe(WORKSPACE_DEFAULT);
  });

  it('leaves a model the member chose alone', async () => {
    const request = { model: 'member-choice' };
    await applyWorkspaceDefaultModel(
      request,
      controls({ defaultModelId: WORKSPACE_DEFAULT }),
      noPolicy,
    );
    expect(request.model).toBe('member-choice');
  });

  it('answers on the successor when the workspace default was retired', async () => {
    const request = { model: 'auto' };
    await applyWorkspaceDefaultModel(
      request,
      controls({ defaultModelId: RETIRED_WITH_SUCCESSOR }),
      noPolicy,
    );
    expect(request.model).toBe(resolveRetiredModelSuccessor(RETIRED_WITH_SUCCESSOR));
    expect(getModelMetadataById(request.model)).not.toBeNull();
  });

  it('stays on Auto when the retired default has no successor', async () => {
    const request = { model: 'auto' };
    await applyWorkspaceDefaultModel(
      request,
      controls({ defaultModelId: RETIRED_FOR_GOOD }),
      noPolicy,
    );
    expect(request.model).toBe('auto');
  });

  it('stays on Auto once the default passes its retirement date', async () => {
    const metadata = getModelMetadataById(WORKSPACE_DEFAULT)!;
    const before = metadata.deprecation_date;
    metadata.deprecation_date = '2020-01-01';
    try {
      const request = { model: 'auto' };
      await applyWorkspaceDefaultModel(
        request,
        controls({ defaultModelId: WORKSPACE_DEFAULT }),
        noPolicy,
      );
      expect(request.model).toBe('auto');
    } finally {
      metadata.deprecation_date = before;
    }
  });

  it('stays on Auto when the default is reachable only through routes the policy refuses', async () => {
    const request = { model: 'auto' };
    await applyWorkspaceDefaultModel(
      request,
      controls({ defaultModelId: WORKSPACE_DEFAULT }),
      async () => ({
        readable: true,
        policy: {
          allowedProviders: [],
          blockedProviders: [],
          allowedModels: [WORKSPACE_DEFAULT],
          blockedModels: [],
          inference: {
            allowedDevelopers: null,
            blockedDevelopers: [],
            allowedOperators: [],
            blockedOperators: [],
            allowedGateways: null,
            blockedGateways: [],
            processingLocations: null,
            storageLocations: null,
          },
        },
      }),
    );
    expect(request.model).toBe('auto');
  });

  it('has a model each person turns on by name, or the next test proves nothing', () => {
    expect(NAMED_ONLY_DEFAULTS.length).toBeGreaterThan(0);
  });

  it.each(NAMED_ONLY_DEFAULTS)('stays on Auto when the stored default is %s', async (modelId) => {
    const request = { model: 'auto' };
    await applyWorkspaceDefaultModel(request, controls({ defaultModelId: modelId }), noPolicy);
    expect(request.model).toBe('auto');
  });

  it('does nothing outside a governed workspace', async () => {
    const request = { model: 'auto' };
    await applyWorkspaceDefaultModel(request, null, noPolicy);
    expect(request.model).toBe('auto');
  });
});

describe('withoutWorkspaceDisabledDeviceCapabilities', () => {
  it('withdraws computer use from the desktop declaration when the workspace turned it off', () => {
    const host = withoutWorkspaceDisabledDeviceCapabilities(
      { ...DEVICE_HOST, capabilities: [...DEVICE_HOST.capabilities] },
      controls({
        featureAccess: { ...DEFAULT_WORKSPACE_CONTROLS.featureAccess, computer_use: false },
      }),
    );
    expect(host?.capabilities).toEqual(['filesystem.read']);
  });

  it('withdraws files and commands when the workspace turned them off, and nothing else', () => {
    const off = controls({
      featureAccess: { ...DEFAULT_WORKSPACE_CONTROLS.featureAccess, filesystem: false },
    });
    const files = ['filesystem.read', 'filesystem.write', 'shell.execute'] as const;

    expect(
      withoutWorkspaceDisabledDeviceCapabilities(
        { ...DEVICE_HOST, capabilities: [...files, 'computer.use'] },
        off,
      )?.capabilities,
    ).toEqual(['computer.use']);
    expect(
      withoutWorkspaceDisabledDeviceCapabilities({ ...DEVICE_HOST, capabilities: [...files] }, off),
    ).toBeNull();
  });

  it('keeps the declaration untouched when computer use is allowed', () => {
    const declared = { ...DEVICE_HOST, capabilities: [...DEVICE_HOST.capabilities] };
    expect(withoutWorkspaceDisabledDeviceCapabilities(declared, controls())).toBe(declared);
  });
});
