import React from 'react';
import { Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import ReminderReviewRoute from '../app/(app)/reminder-review';

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  Redirect: ({ href }: { href: { pathname: string } }) => {
    const { Text } = jest.requireActual('react-native');
    return <Text>{`to ${href.pathname}`}</Text>;
  },
}));
jest.mock('@/src/features/reminders', () => ({
  __esModule: true,
  default: () => {
    const { Text } = jest.requireActual('react-native');
    return <Text>Create an Apple Reminder</Text>;
  },
}));

describe('reminder review route', () => {
  const original = Platform.OS;
  afterEach(() => {
    Platform.OS = original;
  });

  it('offers an Apple Reminder on iOS only', () => {
    Platform.OS = 'ios';
    expect(render(<ReminderReviewRoute />).getByText('Create an Apple Reminder')).toBeTruthy();

    Platform.OS = 'android';
    const android = render(<ReminderReviewRoute />);
    expect(android.queryByText('Create an Apple Reminder')).toBeNull();
    expect(android.getByText('to /(app)/(tabs)/chat')).toBeTruthy();
  });
});
