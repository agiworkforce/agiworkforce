jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb: () => void) => cb()),
  rehydrateWhenMmkvReady: jest.fn(),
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

jest.mock('@agiworkforce/utils', () => ({
  uuidv7: jest.fn(() => `00000000-0000-7000-8000-${Date.now().toString(16).padStart(12, '0')}`),
  isUuidV7: jest.fn(() => true),
  uuidV7TimestampMs: jest.requireActual('@agiworkforce/utils/uuidv7').uuidV7TimestampMs,
  setUuidV7RandomSource: jest.fn(),
}));

import {
  applyCloudSettings,
  toCloudSettings,
  withoutMemorySwitches,
} from '../services/cloudSettingsMapping';
import { useCloudSettingsStore } from '../stores/settings/cloudSettingsStore';

function projectionOf(speechLanguage: string) {
  const store = useCloudSettingsStore.getState();
  return toCloudSettings({ ...store, speechLanguage });
}

describe('cloudSettingsMapping, language namespace', () => {
  beforeEach(() => {
    useCloudSettingsStore.setState({ speechLanguage: 'en' });
  });

  it('publishes the speech language under its own key, never as locale or the legacy key', () => {
    const projected = projectionOf('fr');

    expect(projected.language?.speechLanguage).toBe('fr');
    expect(projected.language?.speechLocale).toBeUndefined();
    expect(projected.language?.locale).toBeUndefined();
  });

  it('publishes Automatic as Automatic', () => {
    expect(projectionOf('auto').language?.speechLanguage).toBe('auto');
  });

  it('ignores a pulled interface locale so Desktop cannot retune mobile voices', () => {
    applyCloudSettings({ language: { locale: 'de' } });

    expect(useCloudSettingsStore.getState().speechLanguage).toBe('en');
  });

  it('applies a pulled speech language, Automatic included', () => {
    applyCloudSettings({ language: { speechLanguage: 'fr' } });
    expect(useCloudSettingsStore.getState().speechLanguage).toBe('fr');

    applyCloudSettings({ language: { speechLanguage: 'auto' } });
    expect(useCloudSettingsStore.getState().speechLanguage).toBe('auto');
  });

  it('keeps a legacy pick but reads the legacy default "en" as Automatic', () => {
    applyCloudSettings({ language: { speechLocale: 'fr' } });
    expect(useCloudSettingsStore.getState().speechLanguage).toBe('fr');

    applyCloudSettings({ language: { speechLocale: 'en' } });
    expect(useCloudSettingsStore.getState().speechLanguage).toBe('auto');
  });

  it('lets the current key win over the legacy one in the same document', () => {
    applyCloudSettings({ language: { speechLocale: 'en', speechLanguage: 'en' } });

    expect(useCloudSettingsStore.getState().speechLanguage).toBe('en');
  });

  it('leaves the interface locale untouched when both keys arrive together', () => {
    applyCloudSettings({ language: { locale: 'de', speechLocale: 'ja' } });

    const projected = projectionOf(useCloudSettingsStore.getState().speechLanguage);
    expect(useCloudSettingsStore.getState().speechLanguage).toBe('ja');
    expect(projected.language?.locale).toBeUndefined();
  });
});

describe('cloudSettingsMapping, memory switches stay out of settings sync', () => {
  beforeEach(() => {
    useCloudSettingsStore.setState({
      includeSensitiveTopics: false,
      memoryEnabled: true,
      referencePastChats: true,
      generateMemoryFromHistory: true,
      memoryPolicyInitialized: true,
    });
  });

  it('does not apply a pulled memory switch, which may belong to another scope', () => {
    applyCloudSettings({
      capabilities: {
        memory: false,
        searchPastChats: false,
        generateFromHistory: false,
        includeSensitiveTopics: true,
      },
    });

    const state = useCloudSettingsStore.getState();
    expect(state.memoryEnabled).toBe(true);
    expect(state.referencePastChats).toBe(true);
    expect(state.generateMemoryFromHistory).toBe(true);
    expect(state.includeSensitiveTopics).toBe(false);
  });

  it('never sends a memory switch, whatever the store holds', () => {
    useCloudSettingsStore.setState({ includeSensitiveTopics: true, memoryEnabled: false });
    const payload = toCloudSettings(useCloudSettingsStore.getState());

    expect(payload).not.toHaveProperty('capabilities');
  });

  it('takes the five switches out of a snapshot and keeps the rest of capabilities', () => {
    const snapshot = {
      appearance: { theme: 'dark' },
      capabilities: {
        memory: true,
        searchPastChats: true,
        generateFromHistory: true,
        allowToolAssistedGeneration: true,
        includeSensitiveTopics: true,
        cloudCodeExecution: false,
      },
    };

    expect(withoutMemorySwitches(snapshot)).toEqual({
      appearance: { theme: 'dark' },
      capabilities: { cloudCodeExecution: false },
    });
    expect(withoutMemorySwitches({ capabilities: { memory: true } })).toEqual({});
    expect(withoutMemorySwitches({ appearance: { theme: 'dark' } })).toEqual({
      appearance: { theme: 'dark' },
    });
  });
});

describe('cloudSettingsMapping, identity namespace the server actually reads', () => {
  const SERVER_IDENTITY_NAMESPACE = 'general';
  const SERVER_IDENTITY_KEYS = ['aboutYou', 'instructions', 'preferredName', 'workDescription'];

  beforeEach(() => {
    useCloudSettingsStore.setState({
      personalization: {
        fullName: 'Siddhartha Nagula',
        nickname: 'Sid',
        occupation: 'Software engineering',
        instructions: 'Answer in bullet points.',
        style: 'concise',
        warmth: 50,
        enthusiasm: 50,
        headersLists: 50,
        emoji: 50,
      },
    });
  });

  it('publishes nickname, occupation and instructions under the keys apps/web/lib/server/user-identity.ts reads', () => {
    const payload = toCloudSettings(useCloudSettingsStore.getState()) as Record<string, unknown>;
    const identity = payload[SERVER_IDENTITY_NAMESPACE] as Record<string, unknown> | undefined;

    expect(identity).toBeDefined();
    expect(Object.keys(identity ?? {}).sort()).toEqual(SERVER_IDENTITY_KEYS);
    expect(identity?.['preferredName']).toBe('Sid');
    expect(identity?.['workDescription']).toBe('Software engineering');
    expect(identity?.['instructions']).toBe('Answer in bullet points.');
  });

  it('hydrates personalization from the identity namespace a web edit writes', () => {
    applyCloudSettings({
      general: {
        preferredName: 'Sidd',
        workDescription: 'Product management',
        instructions: 'Skip the preamble.',
      },
    });

    const { personalization } = useCloudSettingsStore.getState();
    expect(personalization.nickname).toBe('Sidd');
    expect(personalization.occupation).toBe('Product management');
    expect(personalization.instructions).toBe('Skip the preamble.');
  });

  it('lets the identity namespace win over a stale personalization copy in the same document', () => {
    applyCloudSettings({
      personalization: { nickname: 'Stale', occupation: 'Stale', customInstructions: 'Stale' },
      general: {
        preferredName: 'Sid',
        workDescription: 'Design / UX',
        instructions: 'Cite sources.',
      },
    });

    const { personalization } = useCloudSettingsStore.getState();
    expect(personalization.nickname).toBe('Sid');
    expect(personalization.occupation).toBe('Design / UX');
    expect(personalization.instructions).toBe('Cite sources.');
  });
});

describe('cloudSettingsMapping, accents the app no longer offers', () => {
  beforeEach(() => {
    useCloudSettingsStore.setState({ accentColor: 'blue' });
  });

  it('falls back to the default accent when another device syncs a retired accent', () => {
    applyCloudSettings({ appearance: { accentColor: 'amber' as never } });

    expect(useCloudSettingsStore.getState().accentColor).toBe('neutral');
  });

  it('keeps an accent the app still offers', () => {
    applyCloudSettings({ appearance: { accentColor: 'rose' } });

    expect(useCloudSettingsStore.getState().accentColor).toBe('rose');
  });

  it('falls back to the default accent when a saved retired accent is restored', () => {
    const merge = useCloudSettingsStore.persist.getOptions().merge!;
    const restored = merge({ accentColor: 'amber' }, useCloudSettingsStore.getState());

    expect(restored.accentColor).toBe('neutral');
  });
});
