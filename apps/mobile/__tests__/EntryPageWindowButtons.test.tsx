import { NativeModules, StyleSheet } from 'react-native';
import { render, screen, waitFor } from '@testing-library/react-native';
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

it('moves Back out from under the buttons of a resized iPad window', async () => {
  resetWindowControlsInsetForTests();
  NativeModules.AGIWindowControls = {
    getInsets: () => Promise.resolve({ top: 0, leading: WINDOW_BUTTONS_WIDTH, trailing: 0 }),
  };
  render(
    <EntryPage headerTestID="header" back={{ testID: 'back', label: 'Back', onPress: jest.fn() }}>
      {null}
    </EntryPage>,
  );

  await waitFor(() =>
    expect(
      StyleSheet.flatten(screen.getByTestId('header').props.style).paddingStart,
    ).toBeGreaterThanOrEqual(WINDOW_BUTTONS_WIDTH),
  );
});
