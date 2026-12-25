/* eslint-disable @typescript-eslint/no-require-imports */
import { fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('lucide-react-native', () => {
  const { Text } = require('react-native');
  const icon = () => <Text>icon</Text>;
  return { Clock: icon, X: icon };
});
jest.mock('@/src/features/keyboard-commands', () => ({ useEscapeKey: jest.fn() }));

import '@/src/i18n';
import { TimePickerModal } from '@/src/features/settings/notifications/TimePickerModal';

const NOT_A_TIME = 'That is not a time. Type hours and minutes from 00:00 to 23:59.';

function openPicker() {
  const onConfirm = jest.fn();
  const onClose = jest.fn();
  render(
    <TimePickerModal
      visible
      title="Quiet Hours Start"
      inputLabel="Quiet hours start time"
      quickTimes={['21:00']}
      currentValue="22:00"
      onClose={onClose}
      onConfirm={onConfirm}
    />,
  );
  return { onConfirm, onClose };
}

function setTime(value: string) {
  fireEvent.changeText(screen.getByLabelText('Quiet hours start time'), value);
  fireEvent.press(screen.getByRole('button', { name: 'Set Time' }));
}

describe('a time typed into the time picker', () => {
  it.each(['25:99', '24:00', '12:60', '', 'abc', '7', '7x:5y', '1:2:3'])(
    'says "%s" is not a time and keeps the dialog open',
    (value) => {
      const { onConfirm, onClose } = openPicker();

      setTime(value);

      expect(screen.getByRole('alert')).toHaveTextContent(NOT_A_TIME);
      expect(onConfirm).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    },
  );

  it('drops the message as soon as the time is typed again, and saves it', () => {
    const { onConfirm, onClose } = openPicker();
    setTime('25:99');

    fireEvent.changeText(screen.getByLabelText('Quiet hours start time'), '7:5');
    expect(screen.queryByText(NOT_A_TIME)).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Set Time' }));

    expect(onConfirm).toHaveBeenCalledWith('07:05');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('drops the message when one of the offered times is chosen', () => {
    openPicker();
    setTime('25:99');

    fireEvent.press(screen.getByLabelText('Set time to 21:00'));

    expect(screen.queryByText(NOT_A_TIME)).toBeNull();
  });
});
