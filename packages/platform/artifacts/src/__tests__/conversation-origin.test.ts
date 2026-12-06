import { describe, expect, it } from 'vitest';
import { LOCAL_MODEL_ID_PREFIX } from '@agiworkforce/types';
import { conversationHoldsLocalOrByokTurn } from '../conversation-origin';

const localModel = `${LOCAL_MODEL_ID_PREFIX}ollama/fixture-local-model`;

describe('conversationHoldsLocalOrByokTurn', () => {
  it.each([
    ['privacyMode byok', { privacyMode: 'byok' }],
    ['privacyMode local', { privacyMode: 'local' }],
    ['providerMode DirectByok', { providerMode: 'DirectByok' }],
    ['providerMode Local', { providerMode: 'Local' }],
    ['a local model on the row', { model: localModel }],
    ['a local model in the metadata', { metadataModel: localModel }],
    ['a local runtime id on the row', { model: 'ollama/fixture-local-model' }],
    ['a local runtime id in the metadata', { metadataModel: 'lmstudio/fixture-local-model' }],
    ['a BYOK-only provider id', { metadataModel: 'nvidia/fixture-model' }],
  ])('refuses a chat holding %s', (_label, message) => {
    expect(
      conversationHoldsLocalOrByokTurn({ messages: [{ privacyMode: 'managed' }, message] }),
    ).toBe(true);
  });

  it('counts the chat’s own model', () => {
    expect(conversationHoldsLocalOrByokTurn({ conversationModel: localModel, messages: [] })).toBe(
      true,
    );
  });

  it('lets the most restrictive label win over a managed one', () => {
    expect(
      conversationHoldsLocalOrByokTurn({
        messages: [
          { privacyMode: 'managed', providerMode: 'ManagedGateway' },
          { privacyMode: 'byok' },
        ],
      }),
    ).toBe(true);
  });

  it('is false for managed turns, unlabeled turns and an unknown model', () => {
    expect(conversationHoldsLocalOrByokTurn({ messages: [] })).toBe(false);
    expect(
      conversationHoldsLocalOrByokTurn({
        conversationModel: null,
        messages: [
          { privacyMode: 'managed', providerMode: 'ManagedGateway' },
          { model: 'fixture-unknown-model', metadataModel: null },
          {},
        ],
      }),
    ).toBe(false);
  });
});
