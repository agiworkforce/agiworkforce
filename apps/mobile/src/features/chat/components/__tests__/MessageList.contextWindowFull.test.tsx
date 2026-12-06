/* eslint-disable @typescript-eslint/no-require-imports */
import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

jest.mock('@shopify/flash-list', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    useFlashListContext: () => undefined,
    FlashList: ({
      data,
      renderItem,
      keyExtractor,
      ListHeaderComponent,
    }: {
      data: unknown[];
      renderItem: (info: { item: unknown; index: number }) => React.ReactNode;
      keyExtractor: (item: unknown) => string;
      ListHeaderComponent?: React.ReactNode;
    }) => (
      <View testID="chat.message-list.scroller">
        {ListHeaderComponent}
        {data.map((item, index) => (
          <React.Fragment key={keyExtractor(item)}>{renderItem({ item, index })}</React.Fragment>
        ))}
      </View>
    ),
  };
});

jest.mock('react-native-gesture-handler', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    Swipeable: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    ScrollView: require('react-native').ScrollView,
  };
});

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: 'Medium' },
}));

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return new Proxy({}, { get: (_target, name) => (name === '__esModule' ? true : icon) });
});

jest.mock('../MessageBubble', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    MessageBubble: ({ message }: { message: { id: string } }) => (
      <View testID={`bubble-${message.id}`} />
    ),
  };
});

jest.mock('../ChatEmptyState', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { ChatEmptyState: () => <View testID="chat.empty-state" /> };
});

jest.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ hapticsEnabled: false }),
}));

import { CONTEXT_WINDOW_FULL_CODE } from '@agiworkforce/types';
import { MessageList } from '../MessageList';
import type { ChatMessage } from '@/types/chat';

function message(id: string, fields: Partial<ChatMessage>): ChatMessage {
  return {
    id,
    conversationId: 'c1',
    role: 'assistant',
    content: `message ${id}`,
    createdAt: '2026-12-05T10:00:00.000Z',
    ...fields,
  } as ChatMessage;
}

const refused = message('refused', {
  content: '',
  metadata: { streamError: { message: 'This chat is full.', code: CONTEXT_WINDOW_FULL_CODE } },
});

describe('MessageList and a full chat', () => {
  it('leaves the refused turn to the card and keeps the question', () => {
    render(<MessageList messages={[message('ask', { role: 'user' }), refused]} />);
    expect(screen.getByTestId('bubble-ask')).toBeOnTheScreen();
    expect(screen.queryByTestId('bubble-refused')).not.toBeOnTheScreen();
  });

  it('keeps an earlier refusal that a later turn followed', () => {
    render(<MessageList messages={[refused, message('later', {})]} />);
    expect(screen.getByTestId('bubble-refused')).toBeOnTheScreen();
  });

  it('heads the thread with the header, even before the first turn', () => {
    const header = <Text>Continued from Trip plan</Text>;
    const { rerender } = render(<MessageList messages={[]} header={header} />);
    expect(screen.getByText('Continued from Trip plan')).toBeOnTheScreen();
    expect(screen.getByTestId('chat.empty-state')).toBeOnTheScreen();

    rerender(<MessageList messages={[message('first', { role: 'user' })]} header={header} />);
    expect(screen.getByText('Continued from Trip plan')).toBeOnTheScreen();
  });
});
