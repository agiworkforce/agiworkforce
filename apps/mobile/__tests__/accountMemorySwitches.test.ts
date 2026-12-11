import { applyAccountMemorySwitches } from '../src/features/memory/services/accountMemorySwitches';
import { useCloudSettingsStore } from '../stores/settings/cloudSettingsStore';

function seedFromAnotherScope() {
  const cloud = useCloudSettingsStore.getState();
  cloud.setMemoryEnabled(true);
  cloud.setReferencePastChats(true);
  cloud.setGenerateMemoryFromHistory(false);
  cloud.setIncludeSensitiveTopics(true);
}

describe('the account memory switches reach the store from the account endpoint only', () => {
  beforeEach(() => {
    seedFromAnotherScope();
  });

  it('shows the scope just read, not the values kept from the scope viewed before', () => {
    applyAccountMemorySwitches({});

    expect(useCloudSettingsStore.getState()).toMatchObject({
      memoryEnabled: false,
      referencePastChats: false,
      generateMemoryFromHistory: true,
      includeSensitiveTopics: false,
    });
  });

  it('applies what the server returns', () => {
    applyAccountMemorySwitches({
      memory: true,
      searchPastChats: false,
      generateFromHistory: false,
      includeSensitiveTopics: true,
    });

    expect(useCloudSettingsStore.getState()).toMatchObject({
      memoryEnabled: true,
      referencePastChats: false,
      generateMemoryFromHistory: false,
      includeSensitiveTopics: true,
    });
  });

  it('reads a response that is not an object as every default', () => {
    applyAccountMemorySwitches(null);

    expect(useCloudSettingsStore.getState().memoryEnabled).toBe(false);
  });
});
