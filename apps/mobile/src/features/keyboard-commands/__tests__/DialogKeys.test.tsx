import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { DeviceEventEmitter, NativeModules } from 'react-native';
import { TimePickerModal } from '@/src/features/settings/notifications/TimePickerModal';
import { ChangePasswordModal } from '@/src/features/settings/account-security/ChangePasswordModal';
import { useFormSheet } from '@/src/shared/layout/sheetPresentation';
import { KEY_COMMAND_EVENT } from '..';

const native = { update: jest.fn(), addListener: jest.fn(), removeListeners: jest.fn() };

beforeAll(() => {
  NativeModules.AGIKeyCommands = native;
});

afterAll(() => {
  delete NativeModules.AGIKeyCommands;
});

const escape = () => act(() => DeviceEventEmitter.emit(KEY_COMMAND_EVENT, { command: 'escape' }));

describe('hardware keyboard in settings dialogs and form sheets', () => {
  it('sets the time on Return and closes the time picker on Escape', () => {
    const onConfirm = jest.fn();
    const onClose = jest.fn();
    const view = render(
      <TimePickerModal
        visible
        title="Quiet hours start"
        inputLabel="Start time"
        quickTimes={['22:00']}
        currentValue="21:00"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );
    const input = view.getByLabelText('Start time');
    fireEvent.changeText(input, '7:5');
    fireEvent(input, 'submitEditing');
    expect(onConfirm).toHaveBeenCalledWith('07:05');

    onClose.mockClear();
    escape();
    expect(onClose).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('moves through the password fields on Return and submits from the last one when ready', () => {
    const onSubmit = jest.fn();
    const onCancel = jest.fn();
    const view = render(
      <ChangePasswordModal
        visible
        hasPassword
        saving={false}
        onCancel={onCancel}
        onSubmit={onSubmit}
      />,
    );
    const confirm = view.getByLabelText('Confirm new password');
    fireEvent.changeText(
      view.getByLabelText('Current password'),
      'Saving creates a new signing secret and the old one stops working now. Your receiver rejects deliveries until you update it.',
    );
    fireEvent.changeText(view.getByLabelText('New password'), 'a long new secret');
    fireEvent.changeText(confirm, 'a long new secre');
    fireEvent(confirm, 'submitEditing');
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.changeText(confirm, 'a long new secret');
    fireEvent(confirm, 'submitEditing');
    expect(onSubmit).toHaveBeenCalledWith({
      currentPassword:
        'Saving creates a new signing secret and the old one stops working now. Your receiver rejects deliveries until you update it.',
      newPassword: 'a long new secret',
    });

    escape();
    expect(onCancel).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it('keeps the password dialog open on Escape while it saves, as Cancel is disabled then', () => {
    const onCancel = jest.fn();
    const view = render(
      <ChangePasswordModal visible hasPassword saving onCancel={onCancel} onSubmit={jest.fn()} />,
    );
    escape();
    expect(onCancel).not.toHaveBeenCalled();
    view.unmount();
  });

  it('closes an open form sheet on Escape', () => {
    const onClose = jest.fn();
    const { result, unmount } = renderHook(() =>
      useFormSheet({ enabled: true, ref: undefined, onClose }),
    );
    escape();
    expect(onClose).not.toHaveBeenCalled();

    act(() => result.current.open());
    escape();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(result.current.visible).toBe(false);
    unmount();
  });
});
