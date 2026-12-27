import React from 'react';
import { Text } from 'react-native';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { Slot, router } from 'expo-router';

jest.unmock('expo-router');
jest.mock('@/src/features/settings/notifications/TimeFocusReminder', () => ({
  TimeFocusReminder: () => null,
}));

import TabsLayout from '@/app/(app)/(tabs)/_layout';
import TabsHome from '@/app/(app)/(tabs)/index';

it('has no Back on the chat home, and leads Back from the projects to it', async () => {
  renderRouter(
    {
      _layout: () => <Slot />,
      '(tabs)/_layout': TabsLayout,
      '(tabs)/index': TabsHome,
      '(tabs)/chat': () => <Text>Chat home</Text>,
      '(tabs)/projects': () => <Text>Projects</Text>,
    },
    { initialUrl: '/chat' },
  );
  expect(screen.getByText('Chat home')).toBeOnTheScreen();
  expect(router.canGoBack()).toBe(false);

  await act(async () => router.navigate('/projects' as Parameters<typeof router.navigate>[0]));
  expect(screen.getByText('Projects')).toBeOnTheScreen();
  await act(async () => router.back());
  expect(screen.getByText('Chat home')).toBeOnTheScreen();
  expect(router.canGoBack()).toBe(false);
});
