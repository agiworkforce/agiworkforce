import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';

jest.mock('@/lib/mmkv', () => ({
  storage: { getString: () => undefined, set: () => undefined, delete: () => undefined },
}));
jest.mock('@/services/api', () => ({ api: { get: jest.fn(), post: jest.fn() } }));

let mockAuth = { isClerkSignedIn: false, clerkUserId: null as string | null };
const mockAuthListeners = new Set<() => void>();
jest.mock('@/src/features/auth/store', () => {
  const { useSyncExternalStore } = jest.requireActual<typeof import('react')>('react');
  return {
    useAuthStore: Object.assign(
      (selector: (state: typeof mockAuth) => unknown) =>
        useSyncExternalStore(
          (listener: () => void) => {
            mockAuthListeners.add(listener);
            return () => mockAuthListeners.delete(listener);
          },
          () => selector(mockAuth),
        ),
      { getState: () => mockAuth },
    ),
  };
});

import {
  isCloudSessionAnswerPending,
  useCloudSessionAnswerPending,
} from '@/src/features/auth/hooks/useCloudSessionAnswerPending';
import { useTermsAcceptanceStore } from '@/src/features/auth/store/termsAcceptanceStore';
import { useAdultEligibilityStore } from '@/src/features/auth/store/adultEligibilityStore';

function setAuth(next: typeof mockAuth) {
  mockAuth = next;
  mockAuthListeners.forEach((listener) => listener());
}

function Probe() {
  return <Text testID="pending">{String(useCloudSessionAnswerPending())}</Text>;
}

const answered = { userId: 'user-a', status: 'accepted' as const };
const confirmed = { userId: 'user-a', status: 'confirmed' as const };

describe('isCloudSessionAnswerPending', () => {
  it('is pending for a signed-in Clerk user whose Terms answer has not arrived', () => {
    for (const terms of [
      { userId: null, status: 'idle' as const },
      { userId: 'user-a', status: 'checking' as const },
      { userId: 'user-b', status: 'accepted' as const },
    ]) {
      expect(
        isCloudSessionAnswerPending({
          isClerkSignedIn: false,
          clerkUserId: 'user-a',
          terms,
          eligibility: confirmed,
        }),
      ).toBe(true);
    }
  });

  it('is pending while the age answer is checking or being submitted', () => {
    for (const status of ['idle', 'checking', 'submitting'] as const) {
      expect(
        isCloudSessionAnswerPending({
          isClerkSignedIn: false,
          clerkUserId: 'user-a',
          terms: answered,
          eligibility: { userId: 'user-a', status },
        }),
      ).toBe(true);
    }
  });

  it('is not pending once an answer arrived, even one that keeps Cloud closed', () => {
    for (const [terms, eligibility] of [
      [{ userId: 'user-a', status: 'required' }, confirmed],
      [{ userId: 'user-a', status: 'error' }, confirmed],
      [answered, { userId: 'user-a', status: 'age_required' }],
      [answered, { userId: 'user-a', status: 'ineligible' }],
      [answered, { userId: 'user-a', status: 'error' }],
    ] as const) {
      expect(
        isCloudSessionAnswerPending({
          isClerkSignedIn: false,
          clerkUserId: 'user-a',
          terms,
          eligibility,
        }),
      ).toBe(false);
    }
  });

  it('is not pending when Clerk has no user or the session is already signed in', () => {
    const pendingTerms = { userId: null, status: 'idle' as const };
    expect(
      isCloudSessionAnswerPending({
        isClerkSignedIn: false,
        clerkUserId: null,
        terms: pendingTerms,
        eligibility: confirmed,
      }),
    ).toBe(false);
    expect(
      isCloudSessionAnswerPending({
        isClerkSignedIn: true,
        clerkUserId: 'user-a',
        terms: pendingTerms,
        eligibility: confirmed,
      }),
    ).toBe(false);
  });
});

describe('useCloudSessionAnswerPending', () => {
  beforeEach(() => {
    setAuth({ isClerkSignedIn: false, clerkUserId: null });
    useTermsAcceptanceStore.setState({ userId: null, status: 'idle' });
    useAdultEligibilityStore.setState({ userId: null, status: 'idle' });
  });

  it('follows a first sign-in from pending to answered', () => {
    const screen = render(<Probe />);
    expect(screen.getByTestId('pending').props.children).toBe('false');

    act(() => {
      setAuth({ isClerkSignedIn: false, clerkUserId: 'user-a' });
      useTermsAcceptanceStore.setState({ userId: 'user-a', status: 'checking' });
    });
    expect(screen.getByTestId('pending').props.children).toBe('true');

    act(() => {
      useTermsAcceptanceStore.setState({ userId: 'user-a', status: 'accepted' });
      useAdultEligibilityStore.setState({ userId: 'user-a', status: 'confirmed' });
    });
    expect(screen.getByTestId('pending').props.children).toBe('false');

    act(() => setAuth({ isClerkSignedIn: true, clerkUserId: 'user-a' }));
    expect(screen.getByTestId('pending').props.children).toBe('false');
  });

  it('stops being pending when the Terms check fails, so the retry screen can show', () => {
    const screen = render(<Probe />);
    act(() => {
      setAuth({ isClerkSignedIn: false, clerkUserId: 'user-a' });
      useTermsAcceptanceStore.setState({ userId: 'user-a', status: 'checking' });
      useAdultEligibilityStore.setState({ userId: 'user-a', status: 'confirmed' });
    });
    expect(screen.getByTestId('pending').props.children).toBe('true');

    act(() => useTermsAcceptanceStore.setState({ userId: 'user-a', status: 'error' }));
    expect(screen.getByTestId('pending').props.children).toBe('false');
  });
});
