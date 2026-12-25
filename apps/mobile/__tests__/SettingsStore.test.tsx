jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb) => cb()),
  rehydrateWhenMmkvReady: jest.fn((store, _name) => {
    if (store && store.persist && typeof store.persist.rehydrate === 'function')
      store.persist.rehydrate();
  }),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
  storage: {
    getString: jest.fn().mockReturnValue(undefined),
    set: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));

import { DEFAULT_TOOL_APPROVAL_POLICY, TOOL_APPROVAL_POLICIES } from '@agiworkforce/types';
import { useSettingsStore, migratePersistedSettings } from '../stores/settingsStore';
import { useLocalSettingsStore } from '../stores/settings/localSettingsStore';
import { useCloudSettingsStore } from '../stores/settings/cloudSettingsStore';

const defaultPersonalization = {
  fullName: '',
  nickname: '',
  occupation: '',
  instructions: '',
  style: 'default',
  warmth: 50,
  enthusiasm: 50,
  headersLists: 50,
  emoji: 50,
};

function resetDeviceStore() {
  useSettingsStore.setState({
    toolApprovalPolicy: DEFAULT_TOOL_APPROVAL_POLICY,
    hapticsEnabled: true,
    voiceEnabled: true,
    reduceSensitiveContent: false,
    selectedVoiceId: null,
    speechRate: 1.0,
    speechPitch: 1.0,
    selectedPresetId: null,
    isTemporaryChat: false,
  });
}

function resetLocalStore() {
  useLocalSettingsStore.setState({
    themeMode: 'system',
    accentColor: 'neutral',
    fontPreference: 'default',
    notificationsEnabled: true,
    speechLanguage: 'en',
    autoListenEnabled: true,
    referencePastChats: true,
    generateMemoryFromHistory: true,
    personalization: defaultPersonalization,
  });
}

function resetCloudStore() {
  useCloudSettingsStore.setState({
    themeMode: 'system',
    accentColor: 'neutral',
    fontPreference: 'default',
    notificationsEnabled: true,
    speechLanguage: 'en',
    autoListenEnabled: true,
    referencePastChats: false,
    generateMemoryFromHistory: true,
    memoryPolicyInitialized: false,
    personalization: defaultPersonalization,
    settingsUpdatedAt: null,
  });
}

describe('settingsStore (device-global)', () => {
  beforeEach(resetDeviceStore);

  describe('toolApprovalPolicy', () => {
    it('defaults to the policy the server defaults to', () => {
      expect(useSettingsStore.getState().toolApprovalPolicy).toBe(DEFAULT_TOOL_APPROVAL_POLICY);
    });

    it('can be set to every policy the server accepts', () => {
      for (const policy of TOOL_APPROVAL_POLICIES) {
        useSettingsStore.getState().setToolApprovalPolicy(policy);
        expect(useSettingsStore.getState().toolApprovalPolicy).toBe(policy);
      }
    });

    it('migrates the retired approval modes onto a policy the server honours', () => {
      expect(migratePersistedSettings({ autoApproveMode: 'smart' }, 1)).toMatchObject({
        toolApprovalPolicy: 'auto_approve_read_only',
      });
      expect(migratePersistedSettings({ autoApproveMode: 'ask' }, 1)).toMatchObject({
        toolApprovalPolicy: 'ask_every_time',
      });
    });

    it('fails an "approve all actions" default closed, since no server policy backs it', () => {
      const migrated = migratePersistedSettings({ autoApproveMode: 'full' }, 1);
      expect(migrated).toMatchObject({ toolApprovalPolicy: DEFAULT_TOOL_APPROVAL_POLICY });
      expect(migrated).not.toHaveProperty('autoApproveMode');
    });
  });

  describe('other device-global fields', () => {
    it('hapticsEnabled defaults to true', () => {
      expect(useSettingsStore.getState().hapticsEnabled).toBe(true);
    });

    it('setHapticsEnabled toggles the flag', () => {
      useSettingsStore.getState().setHapticsEnabled(false);
      expect(useSettingsStore.getState().hapticsEnabled).toBe(false);
      useSettingsStore.getState().setHapticsEnabled(true);
      expect(useSettingsStore.getState().hapticsEnabled).toBe(true);
    });

    it('reduceSensitiveContent defaults off and can be enabled', () => {
      expect(useSettingsStore.getState().reduceSensitiveContent).toBe(false);
      useSettingsStore.getState().setReduceSensitiveContent(true);
      expect(useSettingsStore.getState().reduceSensitiveContent).toBe(true);
    });

    it('isTemporaryChat defaults to false', () => {
      expect(useSettingsStore.getState().isTemporaryChat).toBe(false);
    });

    it('setTemporaryChat toggles the flag', () => {
      useSettingsStore.getState().setTemporaryChat(true);
      expect(useSettingsStore.getState().isTemporaryChat).toBe(true);
    });

    it('starts each launch in a normal chat even when Temporary was on before', () => {
      const options = useSettingsStore.persist.getOptions();
      const saved = options.partialize!({
        ...useSettingsStore.getState(),
        isTemporaryChat: true,
      }) as Record<string, unknown>;
      expect(saved).not.toHaveProperty('isTemporaryChat');

      const restored = options.merge!(
        { ...saved, isTemporaryChat: true },
        useSettingsStore.getState(),
      ) as { isTemporaryChat: boolean };
      expect(restored.isTemporaryChat).toBe(false);
    });
  });

  describe('migratePersistedSettings, retired fields', () => {
    it('drops the retired ttsProvider and capabilities fields and keeps the rest', () => {
      const migrated = migratePersistedSettings(
        { ttsProvider: 'cloud', capabilities: { webSearch: false }, speechRate: 1.5 },
        2,
      );
      expect(migrated).not.toHaveProperty('ttsProvider');
      expect(migrated).not.toHaveProperty('capabilities');
      expect(migrated.speechRate).toBe(1.5);
    });

    it('drops a background alerts switch an older build turned off, which nothing can turn on', () => {
      expect(migratePersistedSettings({ backgroundFetchEnabled: false }, 3)).not.toHaveProperty(
        'backgroundFetchEnabled',
      );
    });

    it('tolerates null/undefined persisted state', () => {
      expect(migratePersistedSettings(null, 0).toolApprovalPolicy).toBe(
        DEFAULT_TOOL_APPROVAL_POLICY,
      );
      expect(migratePersistedSettings(undefined, 0).toolApprovalPolicy).toBe(
        DEFAULT_TOOL_APPROVAL_POLICY,
      );
    });
  });
});

describe('localSettingsStore (mode-specific, never synced)', () => {
  beforeEach(resetLocalStore);

  describe('personalization defaults', () => {
    it('has empty string defaults for text fields', () => {
      const { personalization } = useLocalSettingsStore.getState();
      expect(personalization.fullName).toBe('');
      expect(personalization.nickname).toBe('');
      expect(personalization.occupation).toBe('');
      expect(personalization.instructions).toBe('');
    });

    it('has default of 50 for all slider values', () => {
      const { personalization } = useLocalSettingsStore.getState();
      expect(personalization.warmth).toBe(50);
      expect(personalization.enthusiasm).toBe(50);
      expect(personalization.headersLists).toBe(50);
      expect(personalization.emoji).toBe(50);
    });
  });

  describe('setPersonalization', () => {
    it('updates only the specified fields (partial update)', () => {
      useLocalSettingsStore
        .getState()
        .setPersonalization({ fullName: 'Alice', occupation: 'Engineer' });
      const { personalization } = useLocalSettingsStore.getState();
      expect(personalization.fullName).toBe('Alice');
      expect(personalization.occupation).toBe('Engineer');
      expect(personalization.nickname).toBe('');
      expect(personalization.warmth).toBe(50);
    });

    it('preserves existing values when updating a single field', () => {
      useLocalSettingsStore.getState().setPersonalization({ fullName: 'Alice', warmth: 80 });
      useLocalSettingsStore.getState().setPersonalization({ nickname: 'Ali' });
      const { personalization } = useLocalSettingsStore.getState();
      expect(personalization.fullName).toBe('Alice');
      expect(personalization.nickname).toBe('Ali');
      expect(personalization.warmth).toBe(80);
    });
  });

  describe('themeMode', () => {
    it('defaults to system', () => {
      expect(useLocalSettingsStore.getState().themeMode).toBe('system');
    });

    it('setThemeMode changes theme', () => {
      useLocalSettingsStore.getState().setThemeMode('light');
      expect(useLocalSettingsStore.getState().themeMode).toBe('light');
      useLocalSettingsStore.getState().setThemeMode('system');
      expect(useLocalSettingsStore.getState().themeMode).toBe('system');
    });

    it('round-trips through all three modes without corruption', () => {
      useLocalSettingsStore.getState().setThemeMode('light');
      expect(useLocalSettingsStore.getState().themeMode).toBe('light');
      useLocalSettingsStore.getState().setThemeMode('system');
      expect(useLocalSettingsStore.getState().themeMode).toBe('system');
      useLocalSettingsStore.getState().setThemeMode('dark');
      expect(useLocalSettingsStore.getState().themeMode).toBe('dark');
    });
  });

  describe('accentColor', () => {
    it('defaults to neutral', () => {
      expect(useLocalSettingsStore.getState().accentColor).toBe('neutral');
    });

    it('setAccentColor changes the accent', () => {
      useLocalSettingsStore.getState().setAccentColor('green');
      expect(useLocalSettingsStore.getState().accentColor).toBe('green');
    });
  });

  describe('memory policy', () => {
    it('keeps Local reference and generation preferences independent', () => {
      useLocalSettingsStore.getState().setReferencePastChats(false);
      expect(useLocalSettingsStore.getState().referencePastChats).toBe(false);
      expect(useLocalSettingsStore.getState().generateMemoryFromHistory).toBe(true);

      useLocalSettingsStore.getState().setGenerateMemoryFromHistory(false);
      expect(useLocalSettingsStore.getState().generateMemoryFromHistory).toBe(false);
    });
  });
});

describe('cloudSettingsStore (mode-specific, synced to cloud)', () => {
  beforeEach(resetCloudStore);

  it('starts with settingsUpdatedAt = null (never edited)', () => {
    expect(useCloudSettingsStore.getState().settingsUpdatedAt).toBeNull();
  });

  it('stamps settingsUpdatedAt when setThemeMode is called', () => {
    useCloudSettingsStore.getState().setThemeMode('dark');
    expect(useCloudSettingsStore.getState().settingsUpdatedAt).not.toBeNull();
    expect(useCloudSettingsStore.getState().themeMode).toBe('dark');
  });

  it('stamps settingsUpdatedAt when setPersonalization is called', () => {
    useCloudSettingsStore.getState().setPersonalization({ nickname: 'CloudUser' });
    expect(useCloudSettingsStore.getState().settingsUpdatedAt).not.toBeNull();
    expect(useCloudSettingsStore.getState().personalization.nickname).toBe('CloudUser');
  });

  it('stamps settingsUpdatedAt for both account memory preferences', () => {
    useCloudSettingsStore.getState().setReferencePastChats(true);
    expect(useCloudSettingsStore.getState().referencePastChats).toBe(true);
    expect(useCloudSettingsStore.getState().memoryPolicyInitialized).toBe(true);
    expect(useCloudSettingsStore.getState().settingsUpdatedAt).not.toBeNull();

    useCloudSettingsStore.setState({ settingsUpdatedAt: null, memoryPolicyInitialized: false });
    useCloudSettingsStore.getState().setGenerateMemoryFromHistory(false);
    expect(useCloudSettingsStore.getState().generateMemoryFromHistory).toBe(false);
    expect(useCloudSettingsStore.getState().memoryPolicyInitialized).toBe(true);
    expect(useCloudSettingsStore.getState().settingsUpdatedAt).not.toBeNull();
  });
});

describe('settings mode isolation', () => {
  beforeEach(() => {
    resetLocalStore();
    resetCloudStore();
  });

  it('a local-mode personalization change does NOT appear in cloud store', () => {
    useLocalSettingsStore.getState().setPersonalization({ fullName: 'LocalUser' });
    expect(useLocalSettingsStore.getState().personalization.fullName).toBe('LocalUser');
    expect(useCloudSettingsStore.getState().personalization.fullName).toBe('');
  });

  it('a cloud-mode personalization change does NOT appear in local store', () => {
    useCloudSettingsStore.getState().setPersonalization({ fullName: 'CloudUser' });
    expect(useCloudSettingsStore.getState().personalization.fullName).toBe('CloudUser');
    expect(useLocalSettingsStore.getState().personalization.fullName).toBe('');
  });

  it('local themeMode and cloud themeMode are independent', () => {
    useLocalSettingsStore.getState().setThemeMode('light');
    useCloudSettingsStore.getState().setThemeMode('dark');
    expect(useLocalSettingsStore.getState().themeMode).toBe('light');
    expect(useCloudSettingsStore.getState().themeMode).toBe('dark');
  });

  it('cloud-mode change stamps settingsUpdatedAt; local change does not', () => {
    useLocalSettingsStore.getState().setThemeMode('dark');
    useCloudSettingsStore.getState().setThemeMode('dark');
    expect('settingsUpdatedAt' in useLocalSettingsStore.getState()).toBe(false);
    expect(useCloudSettingsStore.getState().settingsUpdatedAt).not.toBeNull();
  });
});
