/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert } from 'react-native';

const mockReadSupportTicket = jest.fn();
const mockReplyToSupportTicket = jest.fn();
let mockAuth: { isClerkLoaded: boolean; isClerkSignedIn: boolean; clerkUserId: string | null } = {
  isClerkLoaded: true,
  isClerkSignedIn: true,
  clerkUserId: 'user_a',
};
let mockAppMode = 'cloud';
const mockFocusEffects: Array<{ blur: () => void; focus: () => void }> = [];

jest.mock('expo-crypto', () => ({
  ...jest.requireActual('expo-crypto'),
  randomUUID: () => jest.requireActual('node:crypto').randomUUID(),
}));

jest.mock('expo-router', () => ({
  ...jest.requireActual('@/__mocks__/expo-router.mock').expoRouterMock(),
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (callback: () => void | (() => void)) => {
    const { useEffect } = jest.requireActual<typeof import('react')>('react');
    useEffect(() => {
      let cleanup: (() => void) | undefined;
      const blur = () => {
        cleanup?.();
        cleanup = undefined;
      };
      const focus = () => {
        blur();
        const next = callback();
        cleanup = typeof next === 'function' ? next : undefined;
      };
      const entry = { blur, focus };
      mockFocusEffects.push(entry);
      focus();
      return () => {
        blur();
        mockFocusEffects.splice(mockFocusEffects.indexOf(entry), 1);
      };
    }, [callback]);
  },
}));

jest.mock('@/src/ui/theme', () => {
  const tokens = jest.requireActual('@/src/ui/theme/tokens');
  return { useThemeColors: () => tokens.lightColors };
});

jest.mock('@/components/ui/Button', () => {
  const { Pressable, Text } = require('react-native');
  return {
    Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
      <Pressable onPress={onPress}>
        <Text>{title}</Text>
      </Pressable>
    ),
  };
});

jest.mock('@/components/ui/Text', () => ({ Text: require('react-native').Text }));

jest.mock('@/src/features/auth/store', () => ({
  useAuthStore: (selector: (state: typeof mockAuth) => unknown) => selector(mockAuth),
}));

jest.mock('@/src/features/chat/store/appModeStore', () => ({
  useChatAppModeStore: (selector: (state: { appMode: string }) => unknown) =>
    selector({ appMode: mockAppMode }),
}));

jest.mock('@/src/features/settings/Common', () => {
  const { Text, View } = require('react-native');
  return {
    CloudAccountRequired: () => <Text>Sign in required</Text>,
    CloudSyncBlockedBanner: ({ message }: { message: string }) => <Text>{message}</Text>,
    SettingsScreenShell: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  };
});

jest.mock('../src/features/support/service', () => ({
  closeSupportTicket: jest.fn(),
  readSupportTicket: (...args: unknown[]) => mockReadSupportTicket(...args),
  replyToSupportTicket: (...args: unknown[]) => mockReplyToSupportTicket(...args),
}));

import { SupportTicketScreen } from '../src/features/support/SupportTicketScreen';

function thread(id: string, subject: string, message: string) {
  return {
    ticket: {
      id,
      subject,
      message,
      status: 'open' as const,
      createdAt: '2026-09-14T10:00:00.000Z',
      updatedAt: '2026-09-16T10:00:00.000Z',
    },
    replies: [],
  };
}

describe('SupportTicketScreen account custody', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth = { isClerkLoaded: true, isClerkSignedIn: true, clerkUserId: 'user_a' };
    mockAppMode = 'cloud';
  });

  it('shows the loaded thread to its signed-in owner', async () => {
    mockReadSupportTicket.mockResolvedValueOnce(thread('t1', 'Billing question', 'Private text'));
    const screen = render(<SupportTicketScreen ticketId="t1" />);

    expect(await screen.findByText('Billing question')).toBeTruthy();
    expect(screen.getByText('Private text')).toBeTruthy();
  });

  it('offers a reply on a closed ticket and says it reopens, as the server does', async () => {
    const closed = thread('t1', 'Billing question', 'Private text');
    mockReadSupportTicket.mockResolvedValueOnce({
      ...closed,
      ticket: { ...closed.ticket, status: 'closed' as const },
    });
    const screen = render(<SupportTicketScreen ticketId="t1" />);

    expect(await screen.findByText('Closed · Finished. Replying here reopens it.')).toBeTruthy();
    expect(screen.getByLabelText('Reply')).toBeTruthy();
    expect(screen.queryByText('Close ticket')).toBeNull();
  });

  it('offers no Close on a resolved ticket, which closing would leave as it is', async () => {
    const answered = thread('t1', 'Billing question', 'Private text');
    mockReadSupportTicket.mockResolvedValueOnce({
      ...answered,
      ticket: { ...answered.ticket, status: 'resolved' as const },
    });
    const screen = render(<SupportTicketScreen ticketId="t1" />);

    expect(await screen.findByText(/^Resolved · Answered\./)).toBeTruthy();
    expect(screen.getByLabelText('Reply')).toBeTruthy();
    expect(screen.queryByText('Close ticket')).toBeNull();
  });

  it('sends a reply again under the same id after a failure, and the next one under a new id', async () => {
    const alerted = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const loaded = thread('t1', 'Billing question', 'Private text');
    mockReadSupportTicket.mockResolvedValueOnce(loaded);
    mockReplyToSupportTicket.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(loaded);
    const screen = render(<SupportTicketScreen ticketId="t1" />);
    const send = async (calls: number) => {
      fireEvent.changeText(await screen.findByLabelText('Reply'), 'Still broken');
      await act(async () => fireEvent.press(screen.getByText('Send reply')));
      expect(mockReplyToSupportTicket).toHaveBeenCalledTimes(calls);
    };
    await send(1);
    await send(2);
    await send(3);

    const ids = mockReplyToSupportTicket.mock.calls.map(
      ([, message]) => (message as { clientMessageId: string }).clientMessageId,
    );
    expect(mockReplyToSupportTicket.mock.calls[0]).toEqual([
      't1',
      { reply: 'Still broken', clientMessageId: expect.stringMatching(/^[A-Za-z0-9_-]{8,64}$/) },
    ]);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
    alerted.mockRestore();
  });

  it('says closing keeps the ticket readable and open to a reply', async () => {
    const asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockReadSupportTicket.mockResolvedValueOnce(thread('t1', 'Billing question', 'Private text'));
    const screen = render(<SupportTicketScreen ticketId="t1" />);

    fireEvent.press(await screen.findByText('Close ticket'));

    expect(asked).toHaveBeenCalledWith(
      'Close this ticket?',
      'You can still read it, and replying reopens it.',
      expect.anything(),
    );
    asked.mockRestore();
  });

  it('removes the loaded thread when the session is retired', async () => {
    mockReadSupportTicket.mockResolvedValueOnce(thread('t1', 'Billing question', 'Private text'));
    const screen = render(<SupportTicketScreen ticketId="t1" />);
    expect(await screen.findByText('Private text')).toBeTruthy();

    mockAuth = { isClerkLoaded: true, isClerkSignedIn: false, clerkUserId: null };
    screen.rerender(<SupportTicketScreen ticketId="t1" />);

    expect(screen.queryByText('Billing question')).toBeNull();
    expect(screen.queryByText('Private text')).toBeNull();
    expect(screen.getByText('Sign in required')).toBeTruthy();
  });

  it('removes the loaded thread when the app leaves Cloud mode', async () => {
    mockReadSupportTicket.mockResolvedValueOnce(thread('t1', 'Billing question', 'Private text'));
    const screen = render(<SupportTicketScreen ticketId="t1" />);
    expect(await screen.findByText('Private text')).toBeTruthy();

    mockAppMode = 'local';
    screen.rerender(<SupportTicketScreen ticketId="t1" />);

    expect(screen.queryByText('Private text')).toBeNull();
    expect(screen.getByText('Support tickets are kept in your Cloud account.')).toBeTruthy();
    expect(screen.queryByText('Sign in required')).toBeNull();
  });

  it('does not show the previous account thread to a replacement account', async () => {
    mockReadSupportTicket
      .mockResolvedValueOnce(thread('t1', 'Billing question', 'Private text'))
      .mockImplementationOnce(() => new Promise(() => undefined));
    const screen = render(<SupportTicketScreen ticketId="t1" />);
    expect(await screen.findByText('Private text')).toBeTruthy();

    mockAuth = { isClerkLoaded: true, isClerkSignedIn: true, clerkUserId: 'user_b' };
    screen.rerender(<SupportTicketScreen ticketId="t1" />);

    expect(screen.queryByText('Private text')).toBeNull();
    expect(screen.getByText('Loading the ticket…')).toBeTruthy();
  });

  it('does not carry a thread and a reply draft over to another ticket', async () => {
    mockReadSupportTicket
      .mockResolvedValueOnce(thread('t1', 'Billing question', 'Private text'))
      .mockImplementationOnce(() => new Promise(() => undefined));
    const screen = render(<SupportTicketScreen ticketId="t1" />);
    expect(await screen.findByText('Private text')).toBeTruthy();

    screen.rerender(<SupportTicketScreen ticketId="t2" />);

    expect(screen.queryByText('Private text')).toBeNull();
    expect(screen.getByText('Loading the ticket…')).toBeTruthy();
  });

  it('drops an unsent reply once the person leaves the ticket and comes back', async () => {
    mockReadSupportTicket.mockResolvedValue(thread('t1', 'Billing question', 'Private text'));
    const screen = render(<SupportTicketScreen ticketId="t1" />);
    expect(await screen.findByText('Private text')).toBeTruthy();

    fireEvent.changeText(screen.getByLabelText('Reply'), 'Half a reply');
    expect(screen.getByDisplayValue('Half a reply')).toBeTruthy();

    act(() => {
      for (const effect of mockFocusEffects) effect.blur();
    });
    act(() => {
      for (const effect of mockFocusEffects) effect.focus();
    });

    expect(screen.queryByDisplayValue('Half a reply')).toBeNull();
  });
});
