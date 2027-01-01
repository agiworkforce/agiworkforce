import { NativeModules, StyleSheet } from 'react-native';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { EntryPage } from '@/src/ui/entry';
import { resetWindowControlsInsetForTests } from '@/src/platform/windowControls';

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));

const WINDOW_BUTTONS_WIDTH = 64;
const original = NativeModules.AGIWindowControls;

afterEach(() => {
  NativeModules.AGIWindowControls = original;
  resetWindowControlsInsetForTests();
});

async function headerWithInset(leading: number) {
  resetWindowControlsInsetForTests();
  const getInsets = jest.fn(() => Promise.resolve({ top: 0, leading, trailing: 0 }));
  NativeModules.AGIWindowControls = { getInsets };
  render(
    <EntryPage headerTestID="header" back={{ testID: 'back', label: 'Back', onPress: jest.fn() }}>
      {null}
    </EntryPage>,
  );

  await waitFor(() => expect(getInsets).toHaveBeenCalled());
  await act(async () => {});
  return StyleSheet.flatten(screen.getByTestId('header').props.style).paddingStart;
}

it('moves Back out from under the buttons of a resized iPad window', async () => {
  expect(await headerWithInset(WINDOW_BUTTONS_WIDTH)).toBe(WINDOW_BUTTONS_WIDTH);
});

it('leaves the header where it was in a full-screen window', async () => {
  expect(await headerWithInset(9)).toBe(16);
});
