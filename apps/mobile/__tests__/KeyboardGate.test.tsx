import { Keyboard, Platform } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import {
  keyboardAvoidingBehavior,
  useKeyboardSafeComposer,
} from '../src/features/chat/chrome/keyboardSafeComposer';

type KeyboardListener = () => void;

function emit(event: string): void {
  const add = Keyboard.addListener as unknown as jest.Mock;
  for (const call of add.mock.calls) {
    if (call[0] === event) (call[1] as KeyboardListener)();
  }
}

const originalOS = Platform.OS;

function setPlatform(os: 'ios' | 'android'): void {
  Object.defineProperty(Platform, 'OS', { get: () => os, configurable: true });
}

beforeEach(() => {
  jest.restoreAllMocks();
  jest.spyOn(Keyboard, 'addListener').mockImplementation(() => ({ remove: jest.fn() }) as never);
});

afterEach(() => {
  Object.defineProperty(Platform, 'OS', { get: () => originalOS, configurable: true });
});

describe('the composer keyboard contract', () => {
  it('pads on iOS for both a screen and a modal', () => {
    setPlatform('ios');
    expect(keyboardAvoidingBehavior('screen')).toBe('padding');
    expect(keyboardAvoidingBehavior('modal')).toBe('padding');
  });

  it('pads an Android screen, since edge-to-edge stops adjustResize from resizing the window', () => {
    setPlatform('android');
    expect(keyboardAvoidingBehavior('screen')).toBe('padding');
    expect(keyboardAvoidingBehavior('modal')).toBe('height');
  });

  it('keeps every keyboard-avoiding view on the shared contract', () => {
    const fs = jest.requireActual<ImportedModule0>('fs');
    const path = jest.requireActual<ImportedModule1>('path');
    const root = path.join(__dirname, '..');
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (
          entry.name.endsWith('.tsx') &&
          /behavior=\{Platform\.OS === 'ios' \? 'padding' : undefined\}/.test(
            fs.readFileSync(full, 'utf8'),
          )
        ) {
          offenders.push(path.relative(root, full));
        }
      }
    };
    walk(path.join(root, 'app'));
    walk(path.join(root, 'src'));
    expect(offenders).toEqual([]);
  });

  it('offsets the avoiding view only by how far the screen sits below the window top', () => {
    setPlatform('android');
    const { result } = renderHook(() => useKeyboardSafeComposer('screen'));
    expect(result.current.keyboardVerticalOffset).toBe(0);

    const measureAt = (windowTop: number) => ({
      measureInWindow: (callback: (x: number, y: number) => void) => callback(0, windowTop),
    });
    (result.current.screenRef as { current: unknown }).current = measureAt(0);
    act(() => result.current.onScreenLayout());
    expect(result.current.keyboardVerticalOffset).toBe(0);

    (result.current.screenRef as { current: unknown }).current = measureAt(87.6);
    act(() => result.current.onScreenLayout());
    expect(result.current.keyboardVerticalOffset).toBe(88);
  });
});

describe('keyboard open and close', () => {
  it('follows the iOS will-show and will-hide pair, which fire before the animation', () => {
    setPlatform('ios');
    const { result } = renderHook(() => useKeyboardSafeComposer('screen'));

    expect(result.current.keyboardVisible).toBe(false);
    act(() => emit('keyboardWillShow'));
    expect(result.current.keyboardVisible).toBe(true);
    act(() => emit('keyboardWillHide'));
    expect(result.current.keyboardVisible).toBe(false);
  });

  it('follows the Android did-show and did-hide pair, the only ones Android emits', () => {
    setPlatform('android');
    const { result } = renderHook(() => useKeyboardSafeComposer('screen'));

    act(() => emit('keyboardDidShow'));
    expect(result.current.keyboardVisible).toBe(true);
    act(() => emit('keyboardDidHide'));
    expect(result.current.keyboardVisible).toBe(false);
  });

  it('removes both listeners on unmount so a closed composer cannot set state', () => {
    setPlatform('ios');
    const remove = jest.fn();
    (Keyboard.addListener as unknown as jest.Mock).mockImplementation(() => ({ remove }) as never);

    const { unmount } = renderHook(() => useKeyboardSafeComposer('screen'));
    unmount();

    expect(remove).toHaveBeenCalledTimes(2);
  });
});

type ImportedModule0 = typeof import('fs');
type ImportedModule1 = typeof import('path');
