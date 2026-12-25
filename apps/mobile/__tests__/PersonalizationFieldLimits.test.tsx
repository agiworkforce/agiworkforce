/* eslint-disable @typescript-eslint/no-require-imports */

import { act, fireEvent, render } from '@testing-library/react-native';

const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockNavigate = jest.fn();
const mockCanGoBack = jest.fn<boolean, []>(() => true);
jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({
    push: jest.fn(),
    replace: mockReplace,
    navigate: mockNavigate,
    canGoBack: mockCanGoBack,
    back: mockBack,
  }),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => {
    const { View } = require('react-native');
    return <View>{children}</View>;
  },
}));

jest.mock('lucide-react-native', () => {
  const { Text } = require('react-native');
  const icon = () => <Text>icon</Text>;
  return {
    ArrowLeft: icon,
    Check: icon,
    ChevronsUpDown: icon,
    Sun: icon,
    Moon: icon,
    Monitor: icon,
  };
});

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

const mockOpenInAppBrowser = jest.fn(async (_url: string) => true);
jest.mock('../lib/safeOpenURL', () => ({
  openInAppBrowser: (url: string) => mockOpenInAppBrowser(url),
}));

const mockPatch = jest.fn();
jest.mock('../services/api', () => ({
  api: { patch: (...args: unknown[]) => mockPatch(...args) },
}));

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => null),
  getAuthHeaders: jest.fn(async () => ({})),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));

import PersonalizationScreen from '../app/(app)/settings/personalization';
import { useLocalSettingsStore } from '../stores/settings/localSettingsStore';
import { useCloudSettingsStore } from '../stores/settings/cloudSettingsStore';
import { useAuthStore } from '../src/features/auth/store';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';

import '../src/i18n';

describe('Personalization field limits', () => {
  beforeEach(() => {
    mockBack.mockClear();
    useLocalSettingsStore.setState({
      personalization: {
        fullName: '',
        nickname: '',
        occupation: '',
        instructions: '',
        style: 'default' as const,
        warmth: 50,
        enthusiasm: 50,
        headersLists: 50,
        emoji: 50,
      },
    });
    useAuthStore.setState({ clerkUserId: null });
    useChatAppModeStore.setState({ appMode: 'local' });
  });

  it('stops the nickname at the 60 characters the server keeps', () => {
    const { getByLabelText } = render(<PersonalizationScreen />);

    expect(getByLabelText('Nickname').props.maxLength).toBe(60);
  });

  it('stops the occupation at the 120 characters the server keeps', () => {
    const { getByLabelText } = render(<PersonalizationScreen />);

    expect(getByLabelText('Occupation').props.maxLength).toBe(120);
  });

  it.each([
    ['Full Name', 120],
    ['More about you', 1500],
    ['Custom Instructions', 2000],
  ])('says when %s is over its limit, keeps every word and does not save', (label, limit) => {
    const { getByLabelText, getByRole, getByText, queryByText } = render(<PersonalizationScreen />);
    const save = () => getByRole('button', { name: 'Save personalization settings' });
    const tooLong = `Too long by 3. This field can hold ${limit} characters. Shorten it to save.`;

    fireEvent.changeText(getByLabelText(label), 'a'.repeat(limit + 3));

    expect(getByText(tooLong)).toBeTruthy();
    expect(getByLabelText(label).props.value).toHaveLength(limit + 3);
    expect(save()).toBeDisabled();
    fireEvent.press(save());
    expect(mockBack).not.toHaveBeenCalled();

    fireEvent.changeText(getByLabelText(label), 'a'.repeat(limit));

    expect(queryByText(tooLong)).toBeNull();
    fireEvent.press(save());
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('lets a longer text kept by an older build stay while something else is saved', () => {
    useLocalSettingsStore.getState().setPersonalization({ instructions: 'a'.repeat(2500) });
    const { getByLabelText, getByRole, queryByText } = render(<PersonalizationScreen />);

    fireEvent.changeText(getByLabelText('Nickname'), 'Sam');

    expect(queryByText(/Too long by/)).toBeNull();
    fireEvent.press(getByRole('button', { name: 'Save personalization settings' }));
    expect(useLocalSettingsStore.getState().personalization.instructions).toHaveLength(2500);
    expect(useLocalSettingsStore.getState().personalization.nickname).toBe('Sam');
  });

  it('counts what is saved, so spaces at the ends do not make a field too long', () => {
    const { getByLabelText, queryByText } = render(<PersonalizationScreen />);

    fireEvent.changeText(getByLabelText('Full Name'), `${'a'.repeat(120)}   `);

    expect(queryByText(/Too long by/)).toBeNull();
  });
});

describe('a name the account did not take', () => {
  beforeEach(() => {
    mockPatch.mockReset();
    useAuthStore.setState({ clerkUserId: 'user-1' });
    useChatAppModeStore.setState({ appMode: 'cloud' });
    useCloudSettingsStore.getState().setPersonalization({ fullName: 'Sam', occupation: '' });
  });

  const saveName = async (outcome: Promise<unknown>) => {
    mockPatch.mockReturnValue(outcome);
    const { getByLabelText, getByRole } = render(<PersonalizationScreen />);
    fireEvent.changeText(getByLabelText('Full Name'), 'Sam Two');
    fireEvent.changeText(getByLabelText('Occupation'), 'Tester');
    await act(async () => {
      fireEvent.press(getByRole('button', { name: 'Save personalization settings' }));
    });
  };

  it('is put back, so the same name can be saved again, and the other fields stay', async () => {
    await saveName(Promise.reject(new Error('Network request failed')));

    const { fullName, occupation } = useCloudSettingsStore.getState().personalization;
    expect({ fullName, occupation }).toEqual({ fullName: 'Sam', occupation: 'Tester' });
  });

  it('is kept when the account took it', async () => {
    await saveName(Promise.resolve({}));

    expect(useCloudSettingsStore.getState().personalization.fullName).toBe('Sam Two');
  });
});
