import { act, render, screen } from '@testing-library/react-native';
import { Keyboard, KeyboardAvoidingView, Platform, StyleSheet, Text } from 'react-native';
import { ModalKeyboardAvoidingView } from '@/src/shared/components/ModalKeyboardAvoidingView';

type KeyboardListener = (event: { endCoordinates: { height: number } }) => void;

const originalOS = Platform.OS;
const listeners = new Map<string, KeyboardListener>();

function setOS(os: typeof Platform.OS) {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
}

beforeEach(() => {
  listeners.clear();
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, cb: KeyboardListener) => {
    listeners.set(event, cb);
    return { remove: () => listeners.delete(event) };
  }) as unknown as typeof Keyboard.addListener);
});

afterEach(() => {
  jest.restoreAllMocks();
  setOS(originalOS);
});

function bottomPadding() {
  return StyleSheet.flatten(screen.getByTestId('body').props.style).paddingBottom;
}

describe('ModalKeyboardAvoidingView on Android', () => {
  it('pads the content by the keyboard height while it is up and drops it when it hides', () => {
    setOS('android');
    render(
      <ModalKeyboardAvoidingView testID="body">
        <Text>Create project</Text>
      </ModalKeyboardAvoidingView>,
    );
    expect(bottomPadding()).toBe(0);

    act(() => listeners.get('keyboardDidShow')?.({ endCoordinates: { height: 312 } }));
    expect(bottomPadding()).toBe(312);

    act(() => listeners.get('keyboardDidHide')?.({ endCoordinates: { height: 0 } }));
    expect(bottomPadding()).toBe(0);
  });

  it('starts padded when the keyboard is already up as the sheet opens', () => {
    setOS('android');
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
    jest
      .spyOn(Keyboard, 'metrics')
      .mockReturnValue({ height: 280, width: 411, screenX: 0, screenY: 600 });
    render(
      <ModalKeyboardAvoidingView testID="body">
        <Text>Create project</Text>
      </ModalKeyboardAvoidingView>,
    );
    expect(bottomPadding()).toBe(280);
  });
});

describe('ModalKeyboardAvoidingView on iOS', () => {
  it('keeps the padding KeyboardAvoidingView with the page sheet offset', () => {
    setOS('ios');
    render(
      <ModalKeyboardAvoidingView testID="body" iosKeyboardVerticalOffset={62}>
        <Text>Create project</Text>
      </ModalKeyboardAvoidingView>,
    );
    const avoiding = screen.UNSAFE_getByType(KeyboardAvoidingView);
    expect(avoiding.props.behavior).toBe('padding');
    expect(avoiding.props.keyboardVerticalOffset).toBe(62);
  });
});
