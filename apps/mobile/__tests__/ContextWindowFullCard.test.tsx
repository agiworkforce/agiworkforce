import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'Light' },
}));

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return new Proxy({}, { get: (_target, name) => (name === '__esModule' ? true : icon) });
});

jest.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ hapticsEnabled: false }),
}));

import {
  ManagedCloudConversationWireSchema,
  normalizeManagedCloudConversation,
} from '@agiworkforce/cloud-contracts';
import { ContextWindowFullCard } from '@/src/features/chat/components/ContextWindowFullCard';
import { ContinuedFromDivider } from '@/src/features/chat/components/ContinuedFromDivider';
import { CONTEXT_FULL_COPY } from '@/src/features/chat/contextWindowFull';
import { normalizeManagedCloudConversationForMobile } from '@/stores/chat/managedCloudConversationSummary';

describe('ContextWindowFullCard', () => {
  it('shows the reason and no New chat for a chat holding own-key or local messages', () => {
    render(
      <ContextWindowFullCard
        state={{ continueWithSummary: false, showUpgrade: true, holdsLocalOrOwnKey: true }}
        pending={false}
        failure={null}
        onNewChat={jest.fn()}
        onUpgrade={jest.fn()}
      />,
    );
    expect(screen.getByText(CONTEXT_FULL_COPY.localOrOwnKey)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'New chat' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Upgrade' })).toBeOnTheScreen();
  });

  it('offers New chat and Upgrade when the server allows Upgrade', () => {
    const onNewChat = jest.fn();
    const onUpgrade = jest.fn();
    render(
      <ContextWindowFullCard
        state={{ continueWithSummary: true, showUpgrade: true }}
        pending={false}
        failure={null}
        onNewChat={onNewChat}
        onUpgrade={onUpgrade}
      />,
    );
    expect(screen.getByText(CONTEXT_FULL_COPY.full)).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'New chat' }));
    fireEvent.press(screen.getByRole('button', { name: 'Upgrade' }));
    expect(onNewChat).toHaveBeenCalledTimes(1);
    expect(onUpgrade).toHaveBeenCalledTimes(1);
  });

  it('shows no Upgrade when it is not offered', () => {
    render(
      <ContextWindowFullCard
        state={{ continueWithSummary: true, showUpgrade: false }}
        pending={false}
        failure={null}
        onNewChat={jest.fn()}
        onUpgrade={jest.fn()}
      />,
    );
    expect(screen.getByText(CONTEXT_FULL_COPY.full)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Upgrade' })).not.toBeOnTheScreen();
  });

  it('blocks a second press while the new chat is being prepared', () => {
    const onNewChat = jest.fn();
    render(
      <ContextWindowFullCard
        state={{ continueWithSummary: true, showUpgrade: true }}
        pending
        failure={null}
        onNewChat={onNewChat}
        onUpgrade={jest.fn()}
      />,
    );
    const button = screen.getByTestId('context-window-full-new-chat');
    expect(button).toBeDisabled();
    fireEvent.press(button);
    expect(onNewChat).not.toHaveBeenCalled();
  });

  it('says why New chat failed and offers Try again', () => {
    const onNewChat = jest.fn();
    render(
      <ContextWindowFullCard
        state={{ continueWithSummary: true, showUpgrade: false }}
        pending={false}
        failure={CONTEXT_FULL_COPY.summaryFailed}
        onNewChat={onNewChat}
        onUpgrade={jest.fn()}
      />,
    );
    expect(screen.getByText(CONTEXT_FULL_COPY.summaryFailed)).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onNewChat).toHaveBeenCalledTimes(1);
  });
});

describe('ContinuedFromDivider', () => {
  it('links back to a readable original and opens the summary on request', () => {
    const onOpenOriginal = jest.fn();
    render(
      <ContinuedFromDivider
        continuedFrom={{ conversationId: 'orig-1', title: 'Trip plan' }}
        summary="We compared three routes."
        onOpenOriginal={onOpenOriginal}
      />,
    );
    fireEvent.press(screen.getByRole('link', { name: 'Continued from Trip plan' }));
    expect(onOpenOriginal).toHaveBeenCalledWith('orig-1');

    expect(screen.queryByTestId('continued-from-summary')).not.toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Summary' }));
    expect(screen.getByText('We compared three routes.')).toBeOnTheScreen();
  });

  it('names an earlier chat with no link once the original is gone', () => {
    render(
      <ContinuedFromDivider
        continuedFrom={{ conversationId: null, title: null }}
        summary={null}
        onOpenOriginal={jest.fn()}
      />,
    );
    expect(screen.getByText('Continued from an earlier chat')).toBeOnTheScreen();
    expect(screen.queryByRole('link')).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Summary' })).not.toBeOnTheScreen();
  });
  it('shows the summary of a chat whose original was purged, as the server now reads it', () => {
    const conversation = normalizeManagedCloudConversationForMobile(
      normalizeManagedCloudConversation(
        ManagedCloudConversationWireSchema.parse({
          id: 'cont-1',
          title: 'Trip plan, continued',
          model: null,
          project_id: null,
          pinned: false,
          starred: false,
          archived: false,
          is_temporary: false,
          continued_from: { conversation_id: null, title: null },
          continuation_summary: 'We compared three routes.',
          created_at: '2026-12-09T10:00:00.000Z',
          updated_at: '2026-12-09T10:00:00.000Z',
        }),
      ),
    );
    // The screen renders the divider whenever the chat carries a link object.
    expect(conversation.continuedFrom).toEqual({ conversationId: null, title: null });

    render(
      <ContinuedFromDivider
        continuedFrom={conversation.continuedFrom!}
        summary={conversation.continuationSummary}
        onOpenOriginal={jest.fn()}
      />,
    );
    expect(screen.getByText('Continued from an earlier chat')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Summary' }));
    expect(screen.getByText('We compared three routes.')).toBeOnTheScreen();
  });
});
