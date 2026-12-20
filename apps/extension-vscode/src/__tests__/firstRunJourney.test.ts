import { describe, expect, it } from 'vitest';
import * as vscode from 'vscode';
import {
  buildGroupedQuickPickItems,
  modelKeyProvider,
} from '../features/model-picker/modelConstants';
import { withOnDeviceModels } from '../features/model-picker/reachability';
import {
  presentTurnFailure,
  withOnDeviceAlternative,
} from '../features/sidebar-webview/errorPresentation';
import { describeParticipantBoundary } from '../features/chat-participant/chatParticipant';
import { SYNTHETIC_LOCAL_MODEL_ID, requireCatalogModel } from './catalogModelFixtures';

const LOCAL = [
  { id: 'org/fixture-local-chat', provider: 'lmstudio' as const },
  { id: SYNTHETIC_LOCAL_MODEL_ID, provider: 'ollama' as const },
];

describe('status-bar picker on-device models', () => {
  it('lists the models the CLI found, right after the Auto rows, as the composer does', () => {
    const items = withOnDeviceModels(buildGroupedQuickPickItems('byok'), LOCAL);
    const separator = items.findIndex(
      (item) => item.kind === vscode.QuickPickItemKind.Separator && item.label === 'On this device',
    );
    expect(separator).toBeGreaterThan(0);
    expect(
      items
        .slice(0, separator)
        .every((item) => item.kind !== undefined || item.modelId?.startsWith('auto')),
    ).toBe(true);
    expect(items.slice(separator + 1, separator + 3)).toEqual([
      {
        label: '$(home) org/fixture-local-chat',
        description: 'LM Studio · On device',
        modelId: 'org/fixture-local-chat',
      },
      {
        label: `$(home) ${SYNTHETIC_LOCAL_MODEL_ID}`,
        description: 'Ollama · On device',
        modelId: SYNTHETIC_LOCAL_MODEL_ID,
      },
    ]);
  });

  it('adds nothing when no local model is running', () => {
    const items = buildGroupedQuickPickItems('byok');
    expect(withOnDeviceModels(items, [])).toEqual(items);
  });
});

describe('signed-out failure offers', () => {
  const signedOut = presentTurnFailure({
    code: 'account_signed_out',
    message: 'No AGI session.',
    retryable: false,
    action: 'sign_in_account',
  });

  it('adds the first on-device model to a sign-in failure', () => {
    expect(
      withOnDeviceAlternative(
        signedOut,
        LOCAL.map((model) => model.id),
      ),
    ).toMatchObject({
      action: { kind: 'sign-in-account' },
      alternative: { model: 'org/fixture-local-chat', onDevice: true },
    });
  });

  it("keeps the runtime's own alternative", () => {
    const withRuntimeChoice = { ...signedOut, alternative: { model: 'auto', label: 'Use Auto' } };
    expect(withOnDeviceAlternative(withRuntimeChoice, [SYNTHETIC_LOCAL_MODEL_ID])).toBe(
      withRuntimeChoice,
    );
  });

  it('leaves other failures alone', () => {
    const busy = presentTurnFailure({
      code: 'provider_rate_limited',
      message: 'slow down',
      provider: 'anthropic',
      retryable: true,
      action: 'retry',
    });
    expect(withOnDeviceAlternative(busy, [SYNTHETIC_LOCAL_MODEL_ID])).toBe(busy);
  });
});

describe('@agi participant boundary line', () => {
  const managedModel = requireCatalogModel('anthropic');

  it('names Managed Cloud for a managed session, whatever VS Code calls the session', () => {
    expect(describeParticipantBoundary({ model: managedModel.id, trustMode: 'managed' })).toMatch(
      / · AGI Managed Cloud\. Prompts run on AGI servers under your plan\.$/u,
    );
  });

  it('names the device for a local session', () => {
    expect(
      describeParticipantBoundary({
        model: SYNTHETIC_LOCAL_MODEL_ID,
        provider: 'lmstudio',
        trustMode: 'local',
      }),
    ).toBe(`${SYNTHETIC_LOCAL_MODEL_ID} · On this device. Nothing leaves this machine.`);
  });

  it('names the provider whose key a your-key session uses', () => {
    expect(
      describeParticipantBoundary({
        model: managedModel.id,
        provider: 'anthropic',
        trustMode: 'byok',
      }),
    ).toMatch(/ · Your Anthropic key\. Prompts go straight to Anthropic\.$/u);
  });

  it('maps a catalog model to the key-list provider id', () => {
    expect(modelKeyProvider(managedModel.id)).toBe('anthropic');
  });
});
