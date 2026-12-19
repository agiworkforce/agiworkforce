import { Alert } from 'react-native';

const mockStore = new Map<string, string>();
jest.mock('@/lib/mmkv', () => ({
  storage: {
    getString: (key: string) => mockStore.get(key),
    set: (key: string, value: string) => mockStore.set(key, value),
    delete: (key: string) => mockStore.delete(key),
  },
}));

const mockShowToast = jest.fn();
jest.mock('@/src/shared/components/Toast', () => ({
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));

import { surfaceTermsNotice } from '../services/termsNotice';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '@/src/features/auth/services/cloudAccountSession';
import {
  __resetPromptQueueForTests,
  holdPrompts,
} from '@/src/features/onboarding/promptCoordinator';

function headers(values: Record<string, string>) {
  return { get: (name: string) => values[name] ?? null };
}

describe('the Terms notice on a chat turn', () => {
  beforeEach(() => {
    mockStore.clear();
    mockShowToast.mockReset();
    __resetPromptQueueForTests();
    __resetCloudAccountSessionForTests();
    activateCloudAccount('account-a');
  });

  it('tells each account once per published version, as a toast and never as an alert', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

    surfaceTermsNotice(headers({ 'X-AGI-Terms-Notice': '2026-10-01' }));
    surfaceTermsNotice(headers({ 'X-AGI-Terms-Notice': '2026-10-01' }));
    surfaceTermsNotice(headers({}));

    expect(alert).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledTimes(1);
    expect(mockShowToast.mock.calls[0]?.[0]).toContain('Using AGI Workforce means you accept them');
    expect(mockShowToast.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ label: 'Read terms' }),
    );

    activateCloudAccount('account-b');
    surfaceTermsNotice(headers({ 'X-AGI-Terms-Notice': '2026-10-01' }));
    expect(mockShowToast).toHaveBeenCalledTimes(2);
  });

  it('waits until the answer has finished streaming before it shows', () => {
    const releaseStream = holdPrompts('stream');
    surfaceTermsNotice(headers({ 'X-AGI-Terms-Notice': '2026-10-01' }));
    expect(mockShowToast).not.toHaveBeenCalled();

    releaseStream();
    expect(mockShowToast).toHaveBeenCalledTimes(1);
  });

  it('is not marked seen until it is shown, and not shown to the next account', () => {
    const releaseStream = holdPrompts('stream');
    surfaceTermsNotice(headers({ 'X-AGI-Terms-Notice': '2026-10-01' }));
    activateCloudAccount('account-b');
    releaseStream();

    expect(mockShowToast).not.toHaveBeenCalled();
    activateCloudAccount('account-a');
    surfaceTermsNotice(headers({ 'X-AGI-Terms-Notice': '2026-10-01' }));
    expect(mockShowToast).toHaveBeenCalledTimes(1);
  });

  it('names the deadline while a material revision is pending', () => {
    surfaceTermsNotice(
      headers({
        'X-AGI-Terms-Notice': '2026-11-01',
        'X-AGI-Terms-Required-From': '2026-12-01T00:00:00.000Z',
      }),
    );

    expect(mockShowToast.mock.calls.at(-1)?.[0]).toContain('Accept them by');
  });
});
