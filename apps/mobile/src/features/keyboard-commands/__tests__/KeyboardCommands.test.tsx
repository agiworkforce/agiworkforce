import { act, render } from '@testing-library/react-native';
import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';
import i18next from 'i18next';
import { NavigationContext } from 'expo-router/react-navigation';
import { useHardwareBackDismiss } from '@/src/shared/hooks/useHardwareBackDismiss';
import {
  KEY_COMMAND_EVENT,
  currentKeyCommandState,
  useComposerReturnKey,
  useEscapeKey,
  useNewChatKeyCommand,
  type EscapeKind,
} from '..';

const native = {
  update: jest.fn(),
  addListener: jest.fn(),
  removeListeners: jest.fn(),
};

beforeAll(() => {
  NativeModules.AGIKeyCommands = native;
});

afterAll(() => {
  delete NativeModules.AGIKeyCommands;
});

beforeEach(() => {
  native.update.mockClear();
});

const press = (command: string) => DeviceEventEmitter.emit(KEY_COMMAND_EVENT, { command });

function Escape({ active, run, kind }: { active: boolean; run: () => void; kind: EscapeKind }) {
  useEscapeKey(active, run, kind);
  return null;
}

function NewChat({ run }: { run: () => void }) {
  useNewChatKeyCommand(run);
  return null;
}

function Composer({ focused, onReturn }: { focused: boolean; onReturn: () => void }) {
  useComposerReturnKey({ testID: 'chat.composer.input', isFocused: () => focused, onReturn });
  return null;
}

describe('keyboard commands', () => {
  it('closes the drawer before stopping the reply, whichever registered last', () => {
    const stop = jest.fn();
    const closeDrawer = jest.fn();
    const drawer = render(<Escape active run={closeDrawer} kind="close" />);
    const reply = render(<Escape active run={stop} kind="stop" />);

    expect(native.update).toHaveBeenLastCalledWith(expect.objectContaining({ escape: 'close' }));
    press('escape');
    expect(closeDrawer).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();

    drawer.rerender(<Escape active={false} run={closeDrawer} kind="close" />);
    expect(native.update).toHaveBeenLastCalledWith(expect.objectContaining({ escape: 'stop' }));
    press('escape');
    expect(stop).toHaveBeenCalledTimes(1);

    reply.unmount();
    drawer.unmount();
    expect(currentKeyCommandState().escape).toBeNull();
    press('escape');
    expect(stop).toHaveBeenCalledTimes(1);
    expect(closeDrawer).toHaveBeenCalledTimes(1);
  });

  it('closes the sheet opened last first', () => {
    const first = jest.fn();
    const second = jest.fn();
    const a = render(<Escape active run={first} kind="close" />);
    const b = render(<Escape active run={second} kind="close" />);
    press('escape');
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    b.unmount();
    press('escape');
    expect(first).toHaveBeenCalledTimes(1);
    a.unmount();
  });

  it('sends Return to the focused composer only and names it to native code', () => {
    const behind = jest.fn();
    const front = jest.fn();
    const hidden = render(<Composer focused={false} onReturn={behind} />);
    const visible = render(<Composer focused onReturn={front} />);

    expect(native.update).toHaveBeenLastCalledWith(
      expect.objectContaining({ composer: 'chat.composer.input' }),
    );
    press('send');
    expect(front).toHaveBeenCalledTimes(1);
    expect(behind).not.toHaveBeenCalled();

    visible.unmount();
    press('send');
    expect(behind).not.toHaveBeenCalled();
    hidden.unmount();
    expect(currentKeyCommandState().composer).toBeNull();
  });

  it('uses the latest handler without registering again', () => {
    const first = jest.fn();
    const latest = jest.fn();
    const view = render(<NewChat run={first} />);
    const updates = native.update.mock.calls.length;
    view.rerender(<NewChat run={latest} />);
    expect(native.update.mock.calls.length).toBe(updates);

    press('newChat');
    expect(latest).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(currentKeyCommandState().newChat).toBe(true);
    view.unmount();
    expect(native.update).toHaveBeenLastCalledWith(expect.objectContaining({ newChat: false }));
  });

  it('gives native code the titles from the app catalogs and resends them on a language change', async () => {
    const view = render(<NewChat run={jest.fn()} />);
    await i18next.init({
      lng: 'en',
      resources: {
        en: {
          chat: {
            newChat: 'New Chat',
            sendMessage: 'Send Message',
            stopGenerating: 'Stop Generating',
          },
          common: { close: 'Close' },
        },
        de: {
          chat: {
            newChat: 'Neuer Chat',
            sendMessage: 'Nachricht senden',
            stopGenerating: 'Generierung stoppen',
          },
          common: { close: 'Schließen' },
        },
      },
    });
    expect(native.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        titles: {
          newChat: 'New Chat',
          send: 'Send Message',
          stop: 'Stop Generating',
          close: 'Close',
        },
      }),
    );
    await i18next.changeLanguage('de');
    expect(native.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        titles: {
          newChat: 'Neuer Chat',
          send: 'Nachricht senden',
          stop: 'Generierung stoppen',
          close: 'Schließen',
        },
      }),
    );
    view.unmount();
  });

  it('stops answering keys while its screen is covered by another one', () => {
    const listeners: Record<string, Set<() => void>> = { focus: new Set(), blur: new Set() };
    let focused = true;
    const navigation = {
      isFocused: () => focused,
      addListener: (event: string, listener: () => void) => {
        listeners[event]?.add(listener);
        return () => listeners[event]?.delete(listener);
      },
    };
    const emit = (event: 'focus' | 'blur') =>
      act(() => listeners[event]?.forEach((listener) => listener()));
    const stop = jest.fn();
    const newChat = jest.fn();
    const view = render(
      <NavigationContext.Provider value={navigation as never}>
        <Escape active run={stop} kind="stop" />
        <NewChat run={newChat} />
      </NavigationContext.Provider>,
    );
    expect(currentKeyCommandState()).toMatchObject({ escape: 'stop', newChat: true });

    focused = false;
    emit('blur');
    expect(currentKeyCommandState()).toMatchObject({ escape: null, newChat: false });
    press('escape');
    press('newChat');
    expect(stop).not.toHaveBeenCalled();
    expect(newChat).not.toHaveBeenCalled();

    focused = true;
    emit('focus');
    press('escape');
    expect(stop).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('closes an open inline bottom sheet before stopping the reply under it', () => {
    function Sheet({ open, dismiss }: { open: boolean; dismiss: () => void }) {
      useHardwareBackDismiss(open, dismiss);
      return null;
    }
    const stop = jest.fn();
    const dismiss = jest.fn();
    const reply = render(<Escape active run={stop} kind="stop" />);
    const sheet = render(<Sheet open dismiss={dismiss} />);
    press('escape');
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(stop).not.toHaveBeenCalled();
    sheet.rerender(<Sheet open={false} dismiss={dismiss} />);
    press('escape');
    expect(stop).toHaveBeenCalledTimes(1);
    sheet.unmount();
    reply.unmount();
  });

  it('registers nothing on Android, where the module does not exist', () => {
    const restore = jest.replaceProperty(Platform, 'OS', 'android');
    const run = jest.fn();
    const view = render(<NewChat run={run} />);
    expect(native.update).not.toHaveBeenCalled();
    view.unmount();
    restore.restore();
  });
});
